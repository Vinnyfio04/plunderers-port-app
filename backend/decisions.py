from __future__ import annotations

import base64
import binascii
from dataclasses import dataclass
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import struct
import math
import zlib
from threading import RLock
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from uuid import uuid4

from backend.indicators import IndicatorStore, instance_with_values
from backend.sma_engine import calculate_crossover
from backend.paper_trading import PaperAccount
from backend.timeframe_history import CANDLE_FIELDS, SUPPORTED_TIMEFRAMES
from backend.decision_state import StrategyAccounts, DecisionConflict, request_key
from backend.decision_policy import STRATEGY_VERSION, account_fingerprint, digest, evidence_digest, expiry, sma_setup, DecisionSetupRequired


DECISION_SCHEMA = """
CREATE TABLE IF NOT EXISTS decision_snapshots (
    snapshot_id TEXT PRIMARY KEY,
    symbol TEXT NOT NULL,
    timeframe TEXT NOT NULL,
    cutoff_utc TEXT NOT NULL,
    chart_start_utc TEXT NOT NULL,
    chart_end_utc TEXT NOT NULL,
    snapshot_json TEXT NOT NULL,
    created_at_utc TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS decision_records (
    decision_id TEXT PRIMARY KEY,
    snapshot_id TEXT NOT NULL REFERENCES decision_snapshots(snapshot_id),
    provider TEXT NOT NULL,
    model TEXT NOT NULL,
    image_path TEXT NOT NULL,
    image_sha256 TEXT NOT NULL,
    questions_json TEXT NOT NULL,
    answers_json TEXT NOT NULL,
    request_summary_json TEXT NOT NULL,
    eligible_for_automation INTEGER NOT NULL CHECK (eligible_for_automation IN (0, 1)),
    eligibility_reasons_json TEXT NOT NULL,
    reviewer_model TEXT,
    reviewer_answers_json TEXT,
    review_questions_json TEXT,
    final_check_json TEXT,
    analyst_error TEXT,
    reviewer_error TEXT,
    created_at_utc TEXT NOT NULL
);
"""

QUESTIONS = [
    {
        "type": "choice",
        "name": "action",
        "instructions": (
            "Which action fits this paper position and the strategy rules? "
            "Buy adds shares, sell reduces the position, hold keeps an open "
            "position, wait stays flat, and close exits the entire position."
        ),
        "choices": [
            {"value": "buy", "description": "Add whole shares."},
            {"value": "sell", "description": "Reduce an open long position."},
            {"value": "hold", "description": "Keep an open position unchanged."},
            {"value": "wait", "description": "Stay flat with no position."},
            {"value": "close", "description": "Exit the entire open position."},
        ],
    },
    {
        "type": "choice",
        "name": "crossover",
        "instructions": (
            "At the selected candle, is an upward crossover, a downward "
            "crossover, or no crossover visible? Choose unreadable if the image "
            "cannot be assessed."
        ),
        "choices": [
            {"value": "upward", "description": "Fast SMA crossed above slow SMA."},
            {"value": "downward", "description": "Fast SMA crossed below slow SMA."},
            {"value": "none", "description": "No crossover is visible at the cutoff."},
            {"value": "unreadable", "description": "The chart cannot be read reliably."},
        ],
    },
    {
        "type": "choice",
        "name": "evidence",
        "instructions": "Is the visible chart sufficient to assess the signal at the cutoff?",
        "choices": [
            {"value": "sufficient", "description": "The visible chart is sufficient."},
            {"value": "insufficient", "description": "More visible history or detail is needed."},
            {"value": "unreadable", "description": "The image cannot be read."},
        ],
    },
]

MAX_ANALYSIS_CANDLES = 200


def validate_provider_input(request_body: dict[str, Any]) -> None:
    """Reject oversized JSON evidence locally, before spending a provider call."""
    def count_values(value, depth=0):
        if depth > 32:
            raise ValueError('Analysis settings are too deeply nested; simplify the chart and recapture.')
        children = value.values() if isinstance(value, dict) else value if isinstance(value, list) else ()
        return 1 + sum(count_values(child, depth + 1) for child in children)

    for message in request_body.get('input', []):
        for part in message.get('content', []):
            if part.get('type') != 'input_json':
                continue
            data = part['data']
            encoded = json.dumps(data, separators=(',', ':'), ensure_ascii=False, allow_nan=False).encode('utf-8')
            if count_values(data) > 10000 or len(encoded) > 256 * 1024:
                raise ValueError('Chart analysis exceeds the provider evidence limit. Use fewer indicators and recapture up to 200 completed candles.')

REVIEW_QUESTIONS = [{
    "type": "choice",
    "name": "verdict",
    "instructions": (
        "Review the analyst's actual action and chart answers against the frozen "
        "snapshot and backend facts. Accept only when the image supports the "
        "signal, the action follows the simple SMA strategy, and the paper "
        "account can support the full configured quantity when buying. Use the supplied risk limits."
    ),
    "choices": [
        {"value": "accept", "description": "Proposal is supported."},
        {"value": "reject_insufficient_cash", "description": "Cannot afford the configured entry."},
        {"value": "reject_unsupported_signal", "description": "Signal or action is unsupported."},
        {"value": "reject_insufficient_evidence", "description": "Chart evidence is inadequate."},
        {"value": "reject_other", "description": "Another issue prevents acceptance."},
    ],
}]


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _canonical(value: Any) -> str:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def _validate_candles(candles: Any, cutoff: str) -> list[dict[str, Any]]:
    if not isinstance(candles, list) or not candles:
        raise ValueError("The chart snapshot has no candles; recapture a completed chart.")
    normalized = []
    previous = ""
    for candle in candles:
        if not isinstance(candle, dict) or set(candle) != set(CANDLE_FIELDS):
            raise ValueError("Each captured candle must have exactly the six candle fields.")
        timestamp = str(candle["timestamp"])
        if timestamp <= previous:
            raise ValueError("Captured candles must be strictly ordered by timestamp.")
        if timestamp > cutoff:
            raise ValueError("The captured chart includes data after its cutoff; recapture it.")
        for field in ("open", "high", "low", "close"):
            if isinstance(candle[field], bool) or not isinstance(candle[field], (int, float)) or not math.isfinite(candle[field]) or candle[field] <= 0:
                raise ValueError(f"Captured candle {field} must be numeric.")
        if candle["volume"] is not None and (
            isinstance(candle["volume"], bool)
            or not isinstance(candle["volume"], (int, float)) or not math.isfinite(candle['volume']) or candle['volume'] < 0
        ):
            raise ValueError("Captured candle volume must be numeric or unknown.")
        if not candle['low'] <= min(candle['open'], candle['close']) <= max(candle['open'], candle['close']) <= candle['high']:
            raise ValueError('Captured OHLC values are inconsistent.')
        normalized.append({field: candle[field] for field in CANDLE_FIELDS})
        previous = timestamp
    if normalized[-1]["timestamp"] != cutoff:
        raise ValueError("The chart cutoff does not match its last candle; recapture it.")
    return normalized


@dataclass(frozen=True)
class PngImage:
    content: bytes
    width: int
    height: int
    sha256: str


def decode_png(data_url: Any) -> PngImage:
    if not isinstance(data_url, str) or not data_url.startswith("data:image/png;base64,"):
        raise ValueError("The chart image is not a PNG data URL; recapture the chart.")
    if len(data_url) > 16 * 1024 * 1024:
        raise ValueError('Chart image exceeds the 12 MiB PNG limit.')
    try:
        content = base64.b64decode(data_url.split(",", 1)[1], validate=True)
    except (binascii.Error, ValueError) as error:
        raise ValueError("The chart PNG cannot be decoded; recapture the chart.") from error
    if len(content) < 24 or content[:8] != b"\x89PNG\r\n\x1a\n" or content[12:16] != b"IHDR":
        raise ValueError("The chart image is not a readable PNG; recapture the chart.")
    width, height = struct.unpack(">II", content[16:24])
    if width < 320 or height < 200 or width > 4096 or height > 4096:
        raise ValueError("The chart PNG is too small to read; recapture it at normal size.")
    try:
        offset, idat, ended, channels = 8, bytearray(), False, None
        while offset + 12 <= len(content):
            size = struct.unpack('>I', content[offset:offset+4])[0]
            kind = content[offset+4:offset+8]
            chunk = content[offset+8:offset+8+size]
            if offset+12+size > len(content) or zlib.crc32(kind+chunk) != struct.unpack('>I', content[offset+8+size:offset+12+size])[0]:
                raise ValueError('Invalid PNG checksum or chunk length.')
            if kind == b'IHDR':
                if offset != 8 or size != 13 or chunk[8] != 8 or chunk[9] not in (2, 6) or chunk[10:] != b'\0\0\0':
                    raise ValueError('Unsupported PNG format.')
                channels = 3 if chunk[9] == 2 else 4
            elif kind == b'IDAT':
                idat.extend(chunk)
            elif kind == b'IEND':
                ended = size == 0 and offset+12 == len(content)
                break
            offset += size+12
        if not ended or channels is None:
            raise ValueError('Incomplete PNG.')
        expected = height*(1+width*channels)
        decoder = zlib.decompressobj()
        pixels = decoder.decompress(idat, expected+1)
        if len(pixels) != expected or not decoder.eof or decoder.unused_data or any(pixels[i] > 4 for i in range(0, expected, 1+width*channels)):
            raise ValueError('Invalid PNG pixel rows.')
    except (ValueError, struct.error, zlib.error) as error:
        raise ValueError('The chart PNG cannot be decoded; recapture it.') from error
    return PngImage(content, width, height, hashlib.sha256(content).hexdigest())


class DecisionStore:
    def __init__(
        self,
        database_path: str | Path,
        indicator_store: IndicatorStore,
        paper_account: PaperAccount,
        capture_directory: str | Path,
    ):
        self.path = Path(database_path).expanduser().resolve()
        self.indicator_store = indicator_store
        self.paper_account = paper_account
        self.capture_directory = Path(capture_directory).expanduser().resolve()
        self.capture_directory.mkdir(parents=True, exist_ok=True)
        self.connection = sqlite3.connect(self.path, check_same_thread=False)
        self.connection.row_factory = sqlite3.Row
        self.connection.execute("PRAGMA foreign_keys = ON")
        self.connection.executescript(DECISION_SCHEMA)
        existing = {row[1] for row in self.connection.execute("PRAGMA table_info(decision_records)")}
        for column in ("reviewer_model", "reviewer_answers_json", "review_questions_json", "final_check_json", "analyst_error", "reviewer_error"):
            if column not in existing:
                self.connection.execute(f"ALTER TABLE decision_records ADD COLUMN {column} TEXT")
        self._lock = RLock()
        self.strategy_accounts = StrategyAccounts(self.path)

    def recover_requests(self):
        with self._lock, self.connection:
            self.connection.execute("UPDATE decision_requests SET state='interrupted',updated_at=? WHERE state='processing'", (utc_now(),))

    def claim_request(self, request_id, request_hash, snapshot_id):
        request_key(request_id)
        with self._lock, self.connection:
            row = self.connection.execute('SELECT * FROM decision_requests WHERE request_id=?', (request_id,)).fetchone()
            if row:
                if row['request_hash'] != request_hash:
                    raise DecisionConflict('request_id was already used for different evidence.')
                if row['state'] != 'complete':
                    raise DecisionConflict(f"Assessment is {row['state']}; inspect request status. Interrupted work requires a new snapshot/request.")
                return json.loads(row['response_json'])
            self.connection.execute('INSERT INTO decision_requests VALUES (?,?,?,?,?,?,?)',
                                    (request_id, request_hash, snapshot_id, 'processing', None, utc_now(), utc_now()))
            return None

    def request_status(self, request_id):
        with self._lock:
            row = self.connection.execute('SELECT * FROM decision_requests WHERE request_id=?', (request_id,)).fetchone()
        if row is None:
            raise KeyError(request_id)
        return dict(request_id=request_id, state=row['state'], response=json.loads(row['response_json']) if row['response_json'] else None)

    def interrupt_request(self, request_id):
        with self._lock, self.connection:
            self.connection.execute("UPDATE decision_requests SET state='interrupted',updated_at=? WHERE request_id=? AND state='processing'", (utc_now(), request_id))

    def close(self) -> None:
        with self._lock:
            self.connection.close()

    def bind_capture(self, snapshot_id, image):
        image_path = self.capture_directory / f'{snapshot_id}.png'
        try:
            with image_path.open('xb') as output:
                output.write(image.content)
        except FileExistsError:
            if hashlib.sha256(image_path.read_bytes()).hexdigest() != image.sha256:
                raise DecisionConflict('This snapshot already has a different PNG; recapture it.')
        return image_path

    def create_snapshot(
        self,
        symbol: str,
        timeframe: str,
        cutoff: str,
        candles: Any,
        context: dict | None = None,
        fast_id=None,
        slow_id=None,
        quantity=1,
        data_mode='live',
        purpose='decision',
    ) -> dict[str, Any]:
        normalized_symbol = str(symbol).strip().upper()
        if not normalized_symbol:
            raise ValueError("Snapshot symbol is required.")
        if timeframe not in SUPPORTED_TIMEFRAMES:
            raise ValueError("Snapshot timeframe is unsupported.")
        if type(quantity) is not int or not 1 <= quantity <= 1_000_000:
            raise ValueError('Decision quantity must be a whole number from 1 to 1,000,000.')
        if data_mode not in ('live', 'replay'):
            raise ValueError('Decision mode must be live or replay.')
        if purpose not in ('decision','chat_context'):
            raise ValueError('Unsupported chart snapshot purpose.')
        normalized_candles = _validate_candles(candles, cutoff)
        if len(normalized_candles) > MAX_ANALYSIS_CANDLES:
            raise ValueError('Select at most 200 completed candles for chart analysis; reload and recapture.')
        if context is not None:
            matching = {c['timestamp']: c for c in context['candles']}
            if any(matching.get(c['timestamp']) != c for c in normalized_candles):
                raise ValueError('Chart candles changed or are unavailable in stored history; reload and recapture the chart.')
            completed = {s['timestamp'] for s in context['status'] if s['interval_ended'] and s.get('coverage_complete', False)}
            if any(c['timestamp'] not in completed for c in normalized_candles):
                raise ValueError('Select a completed candle, then recapture the chart.')
        status = [
            {"timestamp": candle["timestamp"], "interval_ended": True}
            for candle in normalized_candles
        ]
        calculation_candles = [c for c in context['candles'] if c['timestamp']<=cutoff] if context else normalized_candles
        calculation_status = context['status'] if context else status
        indicators = [
            instance_with_values(instance, calculation_candles, calculation_status)
            for instance in self.indicator_store.list(normalized_symbol, timeframe)
        ]
        try:
            pair,crossover = sma_setup(indicators,cutoff,fast_id,slow_id)
            readiness = dict(ready=True,code='ready',message='SMA evidence is ready for assessment.')
        except DecisionSetupRequired as error:
            if purpose != 'chat_context':
                raise
            pair = []
            crossover = calculate_crossover([],cutoff)
            readiness = dict(ready=False,**error.detail)
        paper = self.strategy_accounts.ensure(normalized_symbol)
        created_at = utc_now()
        snapshot_id = f"snap_{uuid4().hex}"
        snapshot = {
            "snapshot_id": snapshot_id,
            "symbol": normalized_symbol,
            "interval": timeframe,
            "cutoff": cutoff,
            "chart_range": {
                "start": normalized_candles[0]["timestamp"],
                "end": normalized_candles[-1]["timestamp"],
                "candles": len(normalized_candles),
            },
            "candles": normalized_candles,
            "indicators": indicators,
            "schema_version": 2,
            "evidence_hash_version": 2,
            "purpose": purpose,
            "readiness": readiness,
            "strategy_version": STRATEGY_VERSION,
            "data_mode": data_mode,
            "created_at": created_at,
            "expires_at": expiry(created_at),
            "quantity": quantity,
            "strategy_account": paper,
            "account_fingerprint": account_fingerprint(paper),
            "account_context": "Actual backend-owned Strategy paper account at assessment time; private page account excluded. Advisory only.",
            "paper_position": {
                "account_id": paper["account_id"],
                "shares": paper["shares"],
                "average_cost": paper["average_cost"],
                "cash": paper["cash"],
                "order_count": paper['order_count'],
            },
        }
        snapshot["python_crossover"] = crossover
        selected_pair = sorted((item for item in pair if item['type'] == 'sma'), key=lambda item:(item['settings']['window'],item['indicator_id']))
        if len(selected_pair) >= 2:
            snapshot['sma_pair'] = dict(fast_id=selected_pair[0]['indicator_id'],slow_id=selected_pair[-1]['indicator_id'])
        context = context or {}
        visible = {c['timestamp'] for c in normalized_candles}
        snapshot['market_context'] = {key: context.get(key) for key in (
            'source','data_kind','latest_source_time','latest_receipt_time','market','feed_status','watermark','interval_watermark','daily_watermark')}
        snapshot['completion'] = [s for s in context.get('status', []) if s['timestamp'] in visible]
        visible = {c['timestamp'] for c in normalized_candles}
        for item in indicators:
            item['values'] = [point for point in item['values'] if point['timestamp'] in visible]
        snapshot['evidence_hash'] = evidence_digest(dict(candles=snapshot['candles'], indicators=snapshot['indicators'],
                                                crossover=snapshot['python_crossover'], completion=snapshot['completion']))
        with self._lock, self.connection:
            self.connection.execute(
                """
                INSERT INTO decision_snapshots (
                    snapshot_id, symbol, timeframe, cutoff_utc, chart_start_utc,
                    chart_end_utc, snapshot_json, created_at_utc
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    snapshot_id,
                    normalized_symbol,
                    timeframe,
                    cutoff,
                    snapshot["chart_range"]["start"],
                    snapshot["chart_range"]["end"],
                    _canonical(snapshot),
                    created_at,
                ),
            )
        return snapshot

    def evidence_matches(self, snapshot, context):
        visible = {c['timestamp'] for c in snapshot['candles']}
        candles = [c for c in context['candles'] if c['timestamp'] in visible]
        completion = [s for s in context['status'] if s['timestamp'] in visible]
        indicators = [instance_with_values(item, context['candles'], context['status'])
                      for item in self.indicator_store.list(snapshot['symbol'], snapshot['interval'])]
        pair_ids = set(snapshot.get('sma_pair', {}).values())
        pair = [item for item in indicators if item['indicator_id'] in pair_ids] if pair_ids else indicators
        crossover = calculate_crossover(pair, snapshot['cutoff'])
        for item in indicators:
            item['values'] = [point for point in item['values'] if point['timestamp'] in visible]
        actual = dict(candles=candles, indicators=indicators, crossover=crossover, completion=completion)
        if snapshot.get('evidence_hash_version',1) == 1:
            frozen = dict(candles=snapshot['candles'],indicators=snapshot['indicators'],
                          crossover=snapshot['python_crossover'],completion=snapshot.get('completion',[]))
            # Verify the original stored hash before semantic comparison. Never rewrite archives.
            return digest(frozen) == snapshot['evidence_hash'] and evidence_digest(frozen) == evidence_digest(actual)
        return snapshot['evidence_hash_version'] == 2 and evidence_digest(actual) == snapshot['evidence_hash']

    def get_snapshot(self, snapshot_id: str) -> dict[str, Any]:
        with self._lock:
            row = self.connection.execute(
                "SELECT snapshot_json FROM decision_snapshots WHERE snapshot_id = ?",
                (snapshot_id,),
            ).fetchone()
        if row is None:
            raise ValueError("The decision snapshot was not found; recapture the chart.")
        return json.loads(row["snapshot_json"])

    def save_decision(
        self,
        *,
        snapshot: dict[str, Any],
        image: PngImage,
        provider: str,
        model: str,
        answers: list[dict[str, Any]],
        eligible: bool,
        reasons: list[str],
        paper_orders_unchanged: bool,
        reviewer_model: str | None = None,
        reviewer_answers: list[dict[str, Any]] | None = None,
        final_check: dict[str, Any] | None = None,
        analyst_error: str | None = None,
        reviewer_error: str | None = None,
        request_id: str | None = None,
        assessment: dict | None = None,
        finalize=None,
    ) -> dict[str, Any]:
        decision_id = f"dec_{uuid4().hex}"
        image_path = self.bind_capture(snapshot['snapshot_id'],image)
        summary = {
            "snapshot_id": snapshot["snapshot_id"],
            "image": {
                "mime_type": "image/png",
                "width": image.width,
                "height": image.height,
                "sha256": image.sha256,
            },
            "input_parts": ["input_text", "input_image", "input_json"],
        }
        created_at = utc_now()
        with self._lock, self.connection:
            if finalize:
                self.connection.execute('BEGIN IMMEDIATE')
                finalize(self.connection)
            self.connection.execute(
                """
                INSERT INTO decision_records (
                    decision_id, snapshot_id, provider, model, image_path,
                    image_sha256, questions_json, answers_json,
                    request_summary_json, eligible_for_automation,
                    eligibility_reasons_json, reviewer_model, reviewer_answers_json,
                    review_questions_json, final_check_json, analyst_error,
                    reviewer_error, created_at_utc
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    decision_id,
                    snapshot["snapshot_id"],
                    provider,
                    model,
                    str(image_path),
                    image.sha256,
                    _canonical(QUESTIONS),
                    _canonical(answers),
                    _canonical(summary),
                    int(eligible),
                    _canonical(reasons),
                    reviewer_model,
                    _canonical(reviewer_answers or []),
                    _canonical(REVIEW_QUESTIONS),
                    _canonical(final_check or {}),
                    analyst_error,
                    reviewer_error,
                    created_at,
                ),
            )
            result = {
            "decision_id": decision_id,
            "snapshot": snapshot,
            "questions": QUESTIONS,
            "answers": answers,
            "provider": provider,
            "model": model,
            "image": summary["image"],
            "capture_url": f"/api/decisions/{decision_id}/capture",
            "eligible_for_automation": eligible,
            "eligibility_reasons": reasons,
            "paper_orders_unchanged": paper_orders_unchanged,
            "reviewer_model": reviewer_model,
            "review_questions": REVIEW_QUESTIONS,
            "reviewer_answers": reviewer_answers or [],
            "final_check": final_check or {},
            "analyst_error": analyst_error,
            "reviewer_error": reviewer_error,
            }
            result.update(assessment or {})
            if request_id:
                result['request_id'] = request_id
                self.connection.execute("UPDATE decision_requests SET state='complete',response_json=?,updated_at=? WHERE request_id=?",
                                        (_canonical(result), utc_now(), request_id))
        return result

    def decision_capture(self, decision_id: str) -> Path:
        with self._lock:
            row = self.connection.execute(
                "SELECT image_path FROM decision_records WHERE decision_id = ?",
                (decision_id,),
            ).fetchone()
        if row is None:
            raise KeyError(decision_id)
        return Path(row["image_path"])


def decision_request(snapshot: dict[str, Any], image_data_url: str) -> dict[str, Any]:
    return {
        "model": "gpt-6-luna",
        "input": [
            {
                "role": "user",
                "content": [
                    {
                        "type": "input_text",
                        "text": (
                            "Assess this frozen paper-trading chart only as decision "
                            "support. You are the analyst. Propose an action using "
                            "the chart image and matching snapshot. An upward SMA "
                            "crossover supports buying the configured quantity only while flat, "
                            "if buying power and risk limits cover the entire entry; "
                            "a downward crossover supports selling or closing an "
                            "open position. Do not add to an existing position. Otherwise hold an open position or wait "
                            "flat. Do not place an order."
                        ),
                    },
                    {"type": "input_image", "image_url": image_data_url, "detail": "high"},
                    {"type": "input_json", "data": snapshot},
                ],
            }
        ],
        "questions": QUESTIONS,
    }


def supporting_facts(snapshot: dict[str, Any]) -> dict[str, Any]:
    position = snapshot["paper_position"]
    price = snapshot["candles"][-1]["close"]
    from backend.accounting import quote_entry
    quantity = snapshot.get('quantity', 1)
    account = snapshot.get('strategy_account', {})
    cost = quote_entry(price, quantity)['estimated_cost_cents']
    buying_power = account.get('buying_power_cents', round(position['cash']*100))
    return {
        "symbol": snapshot["symbol"], "cutoff": snapshot["cutoff"],
        "price": price, "cash": position["cash"], "shares": position["shares"],
        "one_share_affordable": position["cash"] >= price,
        "quantity": quantity, "estimated_cost_cents": cost, "buying_power_cents": buying_power,
        "full_quantity_affordable": cost <= buying_power,
        "max_order_shares": account.get('max_order_shares', 100),
        "max_position_shares": account.get('max_position_shares', 1000),
        "pending_orders": account.get('pending_orders', []),
        "python_crossover": snapshot["python_crossover"],
    }


def review_request(snapshot: dict[str, Any], image_data_url: str,
                   analyst_answers: list[dict[str, Any]]) -> dict[str, Any]:
    return {
        "model": "gpt-6-luna",
        "input": [{"role": "user", "content": [
            {"type": "input_text", "text": (
                "You are the independent reviewer. Check the analyst's actual "
                "named answers against the frozen image, snapshot, and backend "
                "facts. Return one named verdict. Do not place an order.")},
            {"type": "input_image", "image_url": image_data_url, "detail": "high"},
            {"type": "input_json", "data": {
                "snapshot": snapshot, "analyst_answers": analyst_answers,
                "backend_facts": supporting_facts(snapshot),
            }},
        ]}],
        "questions": REVIEW_QUESTIONS,
    }


def validate_review(response: dict[str, Any]) -> tuple[list[dict[str, Any]], str | None]:
    answers = response.get("answers")
    if not isinstance(answers, list):
        return [], "Reviewer omitted its named verdict."
    named = [a for a in answers if isinstance(a, dict) and a.get("name") == "verdict"]
    if len(named) != 1:
        return named, "Reviewer must return exactly one named verdict."
    allowed = {choice["value"] for choice in REVIEW_QUESTIONS[0]["choices"]}
    if named[0].get('type','choice') != 'choice':
        return named, 'Reviewer refused or returned an invalid answer type.'
    if named[0].get("choice") not in allowed:
        return named, "Reviewer returned an invalid verdict."
    return named, None


def final_rule_check(snapshot: dict[str, Any], analyst_answers: list[dict[str, Any]],
                     reviewer_answers: list[dict[str, Any]]) -> tuple[dict[str, Any], list[str]]:
    facts = supporting_facts(snapshot)
    choices = {answer["name"]: answer.get("choice") for answer in analyst_answers}
    verdict = reviewer_answers[0].get("choice") if reviewer_answers else None
    action = choices.get("action")
    signal = facts["python_crossover"]["signal"]
    shares = facts["shares"]
    reasons = []
    if not facts["python_crossover"]["available"]:
        reasons.append("Python has no comparable SMA crossover at the cutoff.")
    if action == "buy":
        if signal != "upward":
            reasons.append(f"Buy requires an upward crossover; observed {signal}.")
        if shares != 0:
            reasons.append('Buy requires a flat Strategy account; adding to an existing holding is disabled.')
        if not facts['full_quantity_affordable']:
            reasons.append(f"Configured {facts['quantity']} shares cost ${facts['estimated_cost_cents']/100:.2f}; available buying power is ${facts['buying_power_cents']/100:.2f}.")
        if facts['quantity'] > facts['max_order_shares'] or facts['quantity']+shares > facts['max_position_shares']:
            reasons.append('Configured entry exceeds the Strategy account share limits.')
    elif action in ("sell", "close"):
        if signal != "downward" or shares < 1:
            reasons.append(f"{action} requires a downward crossover and shares; observed {signal}, {shares} shares.")
    elif action == "hold":
        if shares < 1 or signal == "downward":
            reasons.append(f"Hold requires shares without a downward exit crossover; observed {shares} shares, {signal}.")
    elif action == "wait":
        if shares != 0 or signal == "upward":
            reasons.append(f"Wait requires a flat position without an upward crossover; observed {shares} shares, {signal}.")
    else:
        reasons.append("Analyst action is missing or invalid.")
    if action in ('buy', 'sell', 'close') and facts['pending_orders']:
        reasons.append('A pending Strategy order prevents another submission.')
    rules_passed = not reasons
    if verdict != "accept":
        reasons.append(f"Reviewer verdict: {verdict or 'missing'}; Python observed {shares} shares, cash {facts['cash']}, price {facts['price']}, and {signal} crossover.")
    action_quantity = shares if action in ('sell','close') else facts['quantity'] if action == 'buy' else 0
    cash_cents = snapshot.get('strategy_account', {}).get('cash_cents', round(facts['cash']*100))
    from backend.accounting import quote_entry
    price_cents = quote_entry(facts['price'],1)['price_cents']
    effect = dict(applied=False, quantity=action_quantity, cash_before_cents=cash_cents, shares_before=shares,
                  cash_after_cents=cash_cents + (action_quantity*price_cents if action in ('sell','close') else -action_quantity*price_cents),
                  shares_after=0 if action in ('sell','close') else shares+action_quantity)
    return {"action": action, "reviewer_verdict": verdict, "facts": facts, "estimated_effect": effect,
            "rules_passed": rules_passed, "passed": not reasons}, reasons


def call_decision_provider(
    request_body: dict[str, Any],
    *,
    url: str,
    api_key: str | None,
    timeout: float = 30,
) -> dict[str, Any]:
    validate_provider_input(request_body)
    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    request = Request(
        f"{url.rstrip('/')}/decisions",
        data=_canonical(request_body).encode("utf-8"),
        headers=headers,
        method="POST",
    )
    try:
        with urlopen(request, timeout=timeout) as response:
            raw = response.read(1024*1024+1)
            if len(raw) > 1024*1024:
                raise ValueError('Decision provider response exceeds the evidence limit.')
            return json.loads(raw.decode("utf-8"))
    except HTTPError as error:
        # Provider messages may echo part of a credential. Expose only recognized
        # machine codes and our own fixed guidance, never the raw message/body.
        guidance = {
            'expired_secret_key': 'The backend API key has expired. Replace it privately and restart the backend.',
            'invalid_api_key': 'The backend API key was not accepted. Check the private key and restart the backend.',
            'ip_not_authorized': 'This network is not on the provider project or organization IP allowlist.',
            'insufficient_permissions': 'The backend API key lacks permission for the Decisions endpoint.',
        }
        code = None
        try:
            body = json.loads(error.read(65536).decode('utf-8'))
            detail = body.get('error', {}) if isinstance(body, dict) else {}
            code = detail.get('code') if isinstance(detail, dict) else None
        except (ValueError, OSError):
            pass
        finally:
            error.close()
        suffix = f" ({code}). {guidance[code]}" if isinstance(code,str) and code in guidance else '.'
        raise ValueError(f"Decision provider returned HTTP {error.code}{suffix}") from error
    except (URLError, OSError, json.JSONDecodeError) as error:
        raise ValueError('Decision provider request failed: transport, timeout or invalid JSON response.') from error


def validate_answers(response: dict[str, Any], snapshot: dict[str, Any]) -> tuple[list[dict[str, Any]], bool, list[str]]:
    answers = response.get("answers")
    if not isinstance(answers, list):
        answers = []
    by_name: dict[str, dict[str, Any]] = {}
    duplicate_names: set[str] = set()
    for answer in answers:
        if not isinstance(answer, dict) or not isinstance(answer.get("name"), str):
            continue
        if answer["name"] in by_name:
            duplicate_names.add(answer["name"])
        by_name[answer["name"]] = answer

    reasons: list[str] = []
    expected_names = {question["name"] for question in QUESTIONS}
    missing = sorted(expected_names - set(by_name))
    if missing:
        reasons.append(f"Missing named answers: {', '.join(missing)}.")
    if duplicate_names:
        reasons.append(f"Duplicate named answers: {', '.join(sorted(duplicate_names))}.")

    normalized = []
    for question in QUESTIONS:
        answer = by_name.get(question["name"])
        if answer is None:
            normalized.append({"name": question["name"], "choice": None})
            continue
        choice = answer.get("choice")
        if answer.get('type', 'choice') not in ('choice', 'refusal'):
            reasons.append(f"Invalid {question['name']} answer type.")
        if answer.get('type') == 'refusal':
            reasons.append(f"Provider refused {question['name']}.")
        allowed = {item["value"] for item in question["choices"]}
        if choice not in allowed:
            reasons.append(f"Invalid {question['name']} answer: {choice!r}.")
        normalized_answer = {"name": question["name"], "choice": choice, "type": answer.get('type','choice')}
        probability = answer.get('probability')  # Compatibility with retained offline fixtures.
        probabilities = answer.get('probabilities', [])
        if not isinstance(probabilities, list):
            probabilities = []
            reasons.append(f"Invalid {question['name']} probabilities.")
        if probability is None:
            probability = next((item.get('probability') for item in probabilities
                                if isinstance(item, dict) and item.get('value') == choice), None)
        for field, value in (('probability', probability), ('confidence', answer.get('confidence'))):
            if value is not None:
                if isinstance(value, bool) or not isinstance(value, (int,float)) or not math.isfinite(value) or not 0 <= value <= 1:
                    reasons.append(f'Invalid {question["name"]} {field}.')
                else:
                    normalized_answer[field] = value
        normalized.append(normalized_answer)

    choices = {item["name"]: item.get("choice") for item in normalized}
    if choices.get("crossover") == "unreadable" or choices.get("evidence") == "unreadable":
        reasons.append("The provider marked the chart image unreadable.")
    if choices.get("evidence") != "sufficient":
        reasons.append("The visible chart was not judged sufficient evidence.")
    python_signal = snapshot["python_crossover"]["signal"]
    if choices.get("crossover") not in {None, "unreadable", python_signal}:
        reasons.append(
            f"Visual crossover {choices.get('crossover')} conflicts with Python {python_signal}."
        )
    return normalized, not reasons, reasons


def provider_settings() -> tuple[str, str, str | None]:
    provider = os.getenv("DECISION_PROVIDER", "openai").strip().lower()
    base_url = os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1")
    api_key = os.getenv("OPENAI_API_KEY")
    if provider == "openai" and not api_key:
        raise ValueError(
            "OPENAI_API_KEY is not set. Add it to the backend environment, then retry the live image request."
        )
    return provider, base_url, api_key
