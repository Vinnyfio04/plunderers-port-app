"""Bounded read-only workstation facts shared by chat and voice."""

from __future__ import annotations

from contextlib import closing
import json
from pathlib import Path
import sqlite3
from typing import Any
from datetime import datetime, timezone
from backend.decision_state import StrategyAccounts


def selection_context(selection=None):
    selection = selection or {}
    if not isinstance(selection, dict):
        raise ValueError('Workstation selection must be an object.')
    result = {key: selection.get(key, default) for key, default in
              (('symbol', 'AAPL'), ('timeframe', '1m'), ('data_mode', 'live'))}
    if result['symbol'] != 'AAPL' or result['timeframe'] not in ('1m','5m','15m','1h','1d') or result['data_mode'] not in ('live','replay'):
        raise ValueError('Unsupported workstation symbol, interval or mode.')
    for key in ('decision_id', 'backtest_id'):
        value = selection.get(key)
        if value is not None:
            if not isinstance(value, str) or not 1 <= len(value) <= 128:
                raise ValueError('Invalid saved record ID.')
            result[key] = value
    return result


def workstation_context(database_path, selection=None, market=None):
    """Only bounded factual reads; never ensure/create an account or assess/trade."""
    selection = selection_context(selection)
    database_path = Path(database_path).resolve()
    result = dict(selection=selection, as_of=datetime.now(timezone.utc).isoformat(), advisory_only=True,
                  manual_account='Private page-only account is not shared with the assistant.',
                  market=market, strategy_account=None, recent_bot_cycles=[], indicators=[], selected_decision=None, selected_backtest=None)
    with closing(_connect(database_path)) as connection:
        connection.execute('BEGIN')
        configured = connection.execute('SELECT indicator_id,name,indicator_type,settings_json FROM indicator_instances WHERE symbol=? AND timeframe=? ORDER BY indicator_id LIMIT 20',
                                        (selection['symbol'],selection['timeframe'])).fetchall()
        result['indicators']=[dict(indicator_id=row['indicator_id'],name=row['name'],type=row['indicator_type'],settings=json.loads(row['settings_json'])) for row in configured]
        # A current account is not a reconstruction of the Replay account.
        if selection['data_mode'] == 'live':
            result['strategy_account'] = StrategyAccounts(database_path)._snapshot(connection, selection['symbol'])
            rows = connection.execute('SELECT symbol,timeframe,cutoff,state,response_json FROM strategy_bot_cycles ORDER BY created_at DESC,cycle_id DESC LIMIT 20').fetchall()
            for row in rows:
                if row['symbol'] != selection['symbol'] or row['timeframe'] != selection['timeframe']:
                    continue
                outcome = json.loads(row['response_json']) if row['response_json'] else {}
                result['recent_bot_cycles'].append(dict(cutoff=row['cutoff'], state=row['state'],
                    **{key:outcome.get(key) for key in ('status','action','blocking_reasons','explanation','fill','account_after','valuation')}))
                if len(result['recent_bot_cycles']) == 5:
                    break
        else:
            result['account_note'] = 'Replay is read only. Current Live account and cycles are excluded; no historical balance is inferred.'
        if selection.get('backtest_id'):
            row = connection.execute('SELECT settings_json,summary_json,created_at FROM backtest_runs WHERE run_id=?',(selection['backtest_id'],)).fetchone()
            if row is None:
                raise KeyError('Selected backtest was not found.')
            settings = json.loads(row['settings_json'])
            if settings['symbol'] != selection['symbol']:
                raise ValueError('Selected backtest belongs to another symbol.')
            result['selected_backtest'] = dict(run_id=selection['backtest_id'], settings=settings, summary=json.loads(row['summary_json']), created_at=row['created_at'])
    if selection.get('decision_id'):
        decision = decision_summary(database_path, selection['decision_id'])
        if decision['symbol'] != selection['symbol']:
            raise ValueError('Selected decision belongs to another symbol.')
        result['selected_decision'] = decision
    return result


def _connect(database_path: Path) -> sqlite3.Connection:
    connection = sqlite3.connect(database_path.as_uri() + "?mode=ro", uri=True)
    connection.row_factory = sqlite3.Row
    return connection


def _choice(answers: str | None, name: str) -> str | None:
    return next((item.get("choice") for item in json.loads(answers or "[]")
                 if item.get("name") == name), None)


def decision_summary(database_path: Path, decision_id: str) -> dict[str, Any]:
    """Return only recorded facts for one decision, without changing SQLite."""
    with closing(_connect(database_path)) as connection:
        row = connection.execute(
            """SELECT d.*, s.symbol, s.timeframe, s.cutoff_utc, s.snapshot_json
               FROM decision_records AS d JOIN decision_snapshots AS s USING (snapshot_id)
               WHERE d.decision_id = ?""", (decision_id,)
        ).fetchone()
        if row is None:
            raise KeyError(decision_id)
        snapshot = json.loads(row["snapshot_json"])
        event = connection.execute(
            "SELECT * FROM paper_automation_events WHERE decision_id = ? ORDER BY created_at_utc DESC LIMIT 1",
            (decision_id,),
        ).fetchone()
        order = connection.execute(
            "SELECT * FROM paper_orders WHERE decision_id = ? ORDER BY order_id DESC LIMIT 1",
            (decision_id,),
        ).fetchone()
        fill = connection.execute(
            "SELECT * FROM paper_fills WHERE decision_id = ? ORDER BY fill_id DESC LIMIT 1",
            (decision_id,),
        ).fetchone()
        pnl = connection.execute(
            "SELECT * FROM paper_pnl_history WHERE decision_id = ? ORDER BY pnl_id DESC LIMIT 1",
            (decision_id,),
        ).fetchone()

    result = {
        "decision_id": decision_id,
        "snapshot_id": row["snapshot_id"],
        "symbol": row["symbol"],
        "data_mode": snapshot.get('data_mode','live'),
        "interval": row["timeframe"],
        "cutoff_utc": row["cutoff_utc"],
        "decision_time_utc": row["created_at_utc"],
        "snapshot": {
            "selected_candle": snapshot.get("candles", [])[-1] if snapshot.get("candles") else None,
            "python_crossover": snapshot.get("python_crossover"),
            "paper_position_at_decision": snapshot.get("strategy_account", snapshot.get("paper_position")),
            "indicators": [
                {"name": item.get("name"), "type": item.get("type"),
                 "window": item.get("settings", {}).get("window"),
                 "last_value": (item.get("values") or [{}])[-1].get("value")}
                for item in snapshot.get("indicators", [])
            ],
        },
        "analyst": {
            "model": row["model"], "provider": row["provider"],
            "action": _choice(row["answers_json"], "action"),
            "crossover": _choice(row["answers_json"], "crossover"),
            "evidence": _choice(row["answers_json"], "evidence"),
            "error": row["analyst_error"],
        },
        "reviewer": {
            "model": row["reviewer_model"],
            "verdict": _choice(row["reviewer_answers_json"], "verdict"),
            "error": row["reviewer_error"],
        },
        "final_check": json.loads(row["final_check_json"] or "{}"),
        "eligible_for_automation": bool(row["eligible_for_automation"]),
        "eligibility_reasons": json.loads(row["eligibility_reasons_json"]),
        "paper_outcome": {
            "status": event["status"] if event else "no recorded automation event",
            "reason": event["reason"] if event else None,
            "order_id": order["order_id"] if order else None,
            "order_status": order["status"] if order else None,
            "order_quantity": order["quantity"] if order else None,
            "order_side": order["side"] if order else None,
            "rejection_reason": order["rejection_reason"] if order else None,
            "fill_id": fill["fill_id"] if fill else None,
            "fill_price": fill["price_cents"] / 100 if fill else None,
            "fill_time_utc": fill["execution_time_utc"] if fill else None,
            "market_observation_id": fill["observation_id"] if fill else None,
            "valuation_source": pnl["valuation_source"] if pnl else None,
            "cash_after_fill": pnl["cash_cents"] / 100 if pnl else None,
            "shares_after_fill": pnl["quantity"] if pnl else None,
        },
    }

    assessment = result['final_check'].get('assessment', {})
    execution = assessment.get('execution')
    if execution:
        fill = execution.get('fill') or {}
        after = execution.get('account_after') or {}
        result['paper_outcome'] = dict(status=execution['status'], reason=', '.join(execution.get('blocking_reasons', [])),
            cycle_id=execution.get('cycle_id'), action=execution.get('action'), fill_id=execution.get('cycle_id') if fill else None,
            order_quantity=fill.get('quantity'), order_side=fill.get('side'), fill_price=fill.get('price'),
            fill_time_utc=fill.get('execution_time'), cash_after_fill=after.get('cash'), shares_after_fill=after.get('shares'),
            realized_pnl_cents=after.get('realized_pnl_cents'), valuation=execution.get('valuation'),
            account_at_cycle=after, historical=True)
    return result



def list_decision_summaries(database_path: Path, symbol: str | None = None) -> list[dict[str, Any]]:
    with closing(_connect(database_path)) as connection:
        rows = connection.execute(
            """SELECT d.decision_id FROM decision_records AS d
               JOIN decision_snapshots AS s USING (snapshot_id)
               WHERE (? IS NULL OR s.symbol = ?)
               ORDER BY d.created_at_utc DESC LIMIT 50""",
            (symbol, symbol),
        ).fetchall()
    return [decision_summary(database_path, row["decision_id"]) for row in rows]
