"""Read-only SQLite evidence for the Part 4.1 live-source acceptance capture."""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import sqlite3

import exchange_calendars as xc
import pandas as pd


def connect_read_only(database: Path) -> sqlite3.Connection:
    resolved = database.expanduser().resolve()
    connection = sqlite3.connect(f"file:{resolved.as_posix()}?mode=ro", uri=True)
    connection.row_factory = sqlite3.Row
    return connection


def row_dict(row: sqlite3.Row | None) -> dict | None:
    return dict(row) if row is not None else None


def iso_from_seconds(value: int) -> str:
    return datetime.fromtimestamp(value, timezone.utc).isoformat(timespec="seconds").replace(
        "+00:00", "Z"
    )


def latest_summary(connection: sqlite3.Connection) -> dict:
    receipt = connection.execute(
        """SELECT r.receipt_id,r.observation_id,r.backend_receipt_time_utc,r.receipt_ms,
                  o.ticker,o.source_time_utc,o.source_time_epoch_ms,o.price,o.day_volume,o.last_size
           FROM receipts r JOIN observations o USING(observation_id)
           ORDER BY r.receipt_id DESC LIMIT 1"""
    ).fetchone()
    candle = connection.execute(
        """SELECT i.symbol,c.*,p.source_kind,p.source_reference
           FROM candles_1m c JOIN instruments i USING(instrument_id)
           LEFT JOIN candle_provenance p USING(revision_id)
           WHERE i.symbol='AAPL' ORDER BY c.minute_start DESC LIMIT 1"""
    ).fetchone()
    return {
        "database": str(Path(connection.execute("PRAGMA database_list").fetchone()[2]).resolve()),
        "counts": {
            table: connection.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
            for table in ("observations", "receipts", "candles_1m", "candle_revisions")
        },
        "latest_receipt": row_dict(receipt),
        "latest_candle": row_dict(candle),
    }


def trace(connection: sqlite3.Connection, receipt_id: int, revision_id: int) -> dict:
    stored = connection.execute(
        """SELECT r.receipt_id,r.observation_id,r.backend_receipt_time_utc,r.receipt_ms,
                  r.is_exact_repeat,o.ticker,o.source_time_raw,o.source_time_epoch_ms,
                  o.source_time_utc,o.source_time_units,o.price,o.day_volume,o.last_size,
                  o.raw_payload_json,o.payload_hash,o.relationship,o.supersedes_observation_id
           FROM receipts r JOIN observations o USING(observation_id)
           WHERE r.receipt_id=?""",
        (receipt_id,),
    ).fetchone()
    if stored is None:
        raise ValueError(f"receipt {receipt_id} does not exist")

    revision = connection.execute(
        """SELECT i.symbol,r.*,p.source_kind,p.source_reference
           FROM candle_revisions r JOIN instruments i USING(instrument_id)
           LEFT JOIN candle_provenance p USING(revision_id)
           WHERE r.revision_id=?""",
        (revision_id,),
    ).fetchone()
    if revision is None:
        raise ValueError(f"candle revision {revision_id} does not exist")

    current = connection.execute(
        """SELECT i.symbol,c.* FROM candles_1m c JOIN instruments i USING(instrument_id)
           WHERE c.instrument_id=? AND c.minute_start=?""",
        (revision["instrument_id"], revision["minute_start"]),
    ).fetchone()
    source_payload = json.loads(stored["raw_payload_json"])
    source_time = datetime.fromisoformat(stored["source_time_utc"].replace("Z", "+00:00"))
    receipt_time = datetime.fromisoformat(
        stored["backend_receipt_time_utc"].replace("Z", "+00:00")
    )
    source_age_seconds = (receipt_time - source_time).total_seconds()
    calendar = xc.get_calendar("XNYS")
    source_is_regular = bool(calendar.is_open_on_minute(pd.Timestamp(source_time)))
    receipt_is_regular = bool(calendar.is_open_on_minute(pd.Timestamp(receipt_time)))
    reference_ids: list[int] = []
    reference = revision["source_reference"] or ""
    if reference.startswith("observations:"):
        reference_ids = [int(value) for value in reference.removeprefix("observations:").split(",") if value]

    exact_revision = row_dict(revision)
    exact_revision["timestamp"] = iso_from_seconds(revision["minute_start"])
    current_candle = row_dict(current)
    current_candle["timestamp"] = iso_from_seconds(current["minute_start"])
    checks = {
        "ticker_is_aapl": stored["ticker"] == "AAPL" and source_payload.get("id") == "AAPL",
        "payload_reports_regular_market_hours": source_payload.get("market_hours") == 1,
        "source_timestamp_is_regular_session": source_is_regular,
        "receipt_timestamp_is_regular_session": receipt_is_regular,
        "source_age_is_bounded": 0 <= source_age_seconds <= 60,
        "revision_is_same_ticker": revision["symbol"] == stored["ticker"],
        "revision_is_same_minute": revision["minute_start"] == stored["source_time_epoch_ms"] // 1000 // 60 * 60,
        "revision_provenance_contains_observation": stored["observation_id"] in reference_ids,
        "revision_is_observation_derived": (revision["source_kind"] or "").startswith("Yahoo")
        and reference.startswith("observations:"),
    }
    if not all(checks.values()):
        failed = [name for name, passed in checks.items() if not passed]
        raise ValueError(f"trace failed: {', '.join(failed)}")

    stored_result = row_dict(stored)
    stored_result["raw_payload"] = source_payload
    del stored_result["raw_payload_json"]
    return {
        "database": str(Path(connection.execute("PRAGMA database_list").fetchone()[2]).resolve()),
        "stored_message": stored_result,
        "source_age_seconds": source_age_seconds,
        "exact_revision": exact_revision,
        "current_candle_when_queried": current_candle,
        "provenance_observation_ids": reference_ids,
        "checks": checks,
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--database", type=Path, required=True)
    subparsers = parser.add_subparsers(dest="command", required=True)
    subparsers.add_parser("summary")
    trace_parser = subparsers.add_parser("trace")
    trace_parser.add_argument("--receipt-id", type=int, required=True)
    trace_parser.add_argument("--revision-id", type=int, required=True)
    arguments = parser.parse_args()

    with connect_read_only(arguments.database) as connection:
        result = (
            latest_summary(connection)
            if arguments.command == "summary"
            else trace(connection, arguments.receipt_id, arguments.revision_id)
        )
    print(json.dumps(result, indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
