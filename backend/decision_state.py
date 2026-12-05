"""Persistent Strategy account and assessment/reset audit."""
from contextlib import closing
from datetime import datetime, timezone
import json
import sqlite3
from uuid import uuid4

SCHEMA = '''
CREATE TABLE IF NOT EXISTS strategy_accounts (
 account_id TEXT PRIMARY KEY, version INTEGER NOT NULL CHECK(version>0),
 cash_cents INTEGER NOT NULL CHECK(cash_cents>=0),
 max_order_shares INTEGER NOT NULL, max_position_shares INTEGER NOT NULL,
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS strategy_positions (
 account_id TEXT NOT NULL REFERENCES strategy_accounts(account_id), symbol TEXT NOT NULL,
 quantity INTEGER NOT NULL CHECK(quantity>=0), cost_basis_cents INTEGER NOT NULL CHECK(cost_basis_cents>=0),
 PRIMARY KEY(account_id,symbol)
);
CREATE TABLE IF NOT EXISTS strategy_account_events (
 request_id TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES strategy_accounts(account_id),
 kind TEXT NOT NULL, expected_version INTEGER, response_json TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS decision_requests (
 request_id TEXT PRIMARY KEY, request_hash TEXT NOT NULL, snapshot_id TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('processing','complete','interrupted')),
 response_json TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS decision_request_state ON decision_requests(state);
'''


class DecisionConflict(ValueError):
    pass


def now_text():
    return datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z')


def request_key(value):
    if not isinstance(value, str) or not 1 <= len(value) <= 128 or not value.strip():
        raise ValueError('A request_id of 1–128 characters is required.')
    return value


class StrategyAccounts:
    def __init__(self, database):
        self.database = database

    def connect(self):
        connection = sqlite3.connect(self.database, timeout=5)
        connection.row_factory = sqlite3.Row
        connection.execute('PRAGMA foreign_keys=ON')
        return connection

    def _snapshot(self, connection, symbol='AAPL'):
        row = connection.execute('SELECT * FROM strategy_accounts ORDER BY created_at,account_id LIMIT 1').fetchone()
        if row is None:
            return None
        position = connection.execute('SELECT * FROM strategy_positions WHERE account_id=? AND symbol=?',
                                      (row['account_id'], symbol)).fetchone()
        shares = position['quantity'] if position else 0
        basis = position['cost_basis_cents'] if position else 0
        performance = connection.execute('SELECT realized_cents FROM strategy_performance WHERE account_id=?', (row['account_id'],)).fetchone()
        return dict(account_id=row['account_id'], version=row['version'], name='Strategy paper account',
                    symbol=symbol, cash_cents=row['cash_cents'], cash=row['cash_cents']/100,
                    buying_power_cents=row['cash_cents'], reserved_cash_cents=0,
                    shares=shares, cost_basis_cents=basis, average_cost=basis/(shares*100) if shares else None,
                    realized_pnl_cents=performance['realized_cents'] if performance else 0,
                    order_count=0, pending_orders=[], max_order_shares=row['max_order_shares'],
                    max_position_shares=row['max_position_shares'], observed_at=now_text(),
                    state_updated_at=row['updated_at'], execution_enabled=False)

    def get(self, symbol='AAPL'):
        with closing(self.connect()) as connection:
            return self._snapshot(connection, symbol)

    def ensure(self, symbol='AAPL'):
        # Creation follows an explicit assessment/create request, never a read or startup.
        with closing(self.connect()) as connection, connection:
            connection.execute('BEGIN IMMEDIATE')
            if self._snapshot(connection, symbol) is None:
                at = now_text()
                connection.execute('INSERT INTO strategy_accounts VALUES (?,?,?,?,?,?,?)',
                                   ('strategy_'+uuid4().hex, 1, 10_000_000, 100, 1000, at, at))
            return self._snapshot(connection, symbol)

    def reset(self, request_id, expected_version):
        request_key(request_id)
        if type(expected_version) is not int:
            raise ValueError('The current integer account version is required to reset.')
        with closing(self.connect()) as connection, connection:
            connection.execute('BEGIN IMMEDIATE')
            previous = connection.execute('SELECT * FROM strategy_account_events WHERE request_id=?', (request_id,)).fetchone()
            if previous:
                if previous['expected_version'] != expected_version:
                    raise DecisionConflict('Reset request_id was already used with another account version.')
                return json.loads(previous['response_json'])
            current = self._snapshot(connection)
            if current is None or current['version'] != expected_version:
                raise DecisionConflict('Strategy account changed; reload before resetting.')
            connection.execute('UPDATE strategy_accounts SET cash_cents=10000000, version=version+1, updated_at=? WHERE account_id=?',
                               (now_text(), current['account_id']))
            connection.execute('DELETE FROM strategy_positions WHERE account_id=?', (current['account_id'],))
            connection.execute('DELETE FROM strategy_performance WHERE account_id=?', (current['account_id'],))
            result = self._snapshot(connection)
            connection.execute('INSERT INTO strategy_account_events VALUES (?,?,?,?,?,?)',
                               (request_id, current['account_id'], 'reset', expected_version, json.dumps(result), now_text()))
            return result
