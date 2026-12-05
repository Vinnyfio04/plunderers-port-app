"""Single-process paper bot. Provider work stays outside short serialized writes."""
from contextlib import closing
from datetime import datetime, timezone
import json
import time
from uuid import uuid4

from backend.accounting import Position, apply_fill, dollars_to_cents, value_position
from backend.decision_state import DecisionConflict, now_text

SCHEMA = '''
CREATE TABLE IF NOT EXISTS strategy_performance (
 account_id TEXT PRIMARY KEY REFERENCES strategy_accounts(account_id), realized_cents INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS strategy_bot_cycles (
 cycle_id TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES strategy_accounts(account_id),
 symbol TEXT NOT NULL, timeframe TEXT NOT NULL, cutoff TEXT NOT NULL,
 session_id TEXT NOT NULL, request_id TEXT NOT NULL UNIQUE, snapshot_id TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('processing','complete','interrupted')),
 response_json TEXT, created_at TEXT NOT NULL,
 UNIQUE(account_id,symbol,timeframe,cutoff)
);
CREATE INDEX IF NOT EXISTS bot_recent ON strategy_bot_cycles(created_at DESC,cycle_id);
'''


def stamp(value):
    return datetime.fromisoformat(value.replace('Z', '+00:00'))


def market_blockers(context, now=None):
    """Actual receipt/quote provenance, not the browser socket or bar-start age."""
    now = now or context.get('_bot_now') or datetime.now(timezone.utc)
    reasons = []
    if context.get('market', {}).get('status') != 'open':
        reasons.append('market_not_open')
    if context.get('feed_status') not in ('live', 'connected'):
        reasons.append('upstream_not_live')
    quote = context.get('bot_quote')
    if not quote:
        return reasons + ['verified_quote_unavailable']
    for key in ('source_time', 'receipt_time'):
        try:
            age = (now - stamp(quote[key])).total_seconds()
            if not 0 <= age <= 60:
                reasons.append(key + '_stale_or_future')
        except (ValueError, TypeError, KeyError):
            reasons.append(key + '_unknown')
    if quote.get('source_time', '')[:10] != now.date().isoformat():
        reasons.append('quote_session_mismatch')
    # Fixture permission is supplied internally by main only for an isolated test DB.
    if context.get('data_kind') == 'test' and not context.get('bot_fixture'):
        reasons.append('constructed_feed')
    return reasons


class PaperBot:
    LEASE_SECONDS = 30

    def __init__(self, accounts):
        self.accounts = accounts
        self.session = None

    def active(self):
        if self.session and time.monotonic() >= self.session['deadline']:
            self.session = None
        return self.session

    def status(self):
        session = self.active()
        # The owner token is returned only to Start, never to observers.
        return dict(running=bool(session), settings=session['settings'] if session else None)

    def start(self, settings, baseline):
        if self.active():
            raise DecisionConflict('A paper bot is already running in another session. Stop it first.')
        self.session = dict(token=uuid4().hex, settings=settings, baseline=baseline,
                            deadline=time.monotonic() + self.LEASE_SECONDS)
        return dict(**self.status(), session_id=self.session['token'])

    def require(self, token):
        session = self.active()
        if not session or token != session['token']:
            raise DecisionConflict('Paper bot stopped or session expired. Start explicitly again.')
        return session

    def heartbeat(self, token):
        session = self.require(token)
        session['deadline'] = time.monotonic() + self.LEASE_SECONDS
        return self.status()

    def stop(self):
        self.session = None
        return self.status()

    def recover(self):
        with closing(self.accounts.connect()) as c, c:
            c.execute("UPDATE strategy_bot_cycles SET state='interrupted' WHERE state='processing'")

    def recent(self, limit=20):
        with closing(self.accounts.connect()) as c:
            rows = c.execute('SELECT * FROM strategy_bot_cycles ORDER BY created_at DESC,cycle_id DESC LIMIT ?', (limit,)).fetchall()
            return [dict(cycle_id=r['cycle_id'], cutoff=r['cutoff'], state=r['state'], request_id=r['request_id'],
                         result=json.loads(r['response_json']) if r['response_json'] else None) for r in rows]

    def reserve(self, token, snapshot):
        session = self.require(token)
        expected = session['settings']
        actual = dict(symbol=snapshot['symbol'], timeframe=snapshot['interval'],
                      fast_id=snapshot['sma_pair']['fast_id'], slow_id=snapshot['sma_pair']['slow_id'],
                      quantity=snapshot['quantity'])
        if snapshot['data_mode'] != 'live' or actual != expected:
            raise DecisionConflict('Bot evidence does not match its fixed Live settings.')
        if stamp(snapshot['cutoff']) <= stamp(session['baseline']):
            raise DecisionConflict('Wait for a new completed candle after starting the bot.')
        account = snapshot['strategy_account']['account_id']
        with closing(self.accounts.connect()) as c, c:
            c.execute('BEGIN IMMEDIATE')
            row = c.execute('SELECT * FROM strategy_bot_cycles WHERE account_id=? AND symbol=? AND timeframe=? AND cutoff=?',
                            (account, snapshot['symbol'], snapshot['interval'], snapshot['cutoff'])).fetchone()
            if row:
                return dict(row), False
            if c.execute("SELECT 1 FROM strategy_bot_cycles WHERE state='processing' LIMIT 1").fetchone():
                raise DecisionConflict('A bot cycle is already processing; wait for its outcome.')
            cycle = dict(cycle_id='bot_' + uuid4().hex, request_id='bot_' + uuid4().hex)
            c.execute('INSERT INTO strategy_bot_cycles VALUES (?,?,?,?,?,?,?,?,?,?,?)',
                      (cycle['cycle_id'], account, snapshot['symbol'], snapshot['interval'], snapshot['cutoff'],
                       token, cycle['request_id'], snapshot['snapshot_id'], 'processing', None, now_text()))
            return cycle, True

    def interrupt(self, cycle_id):
        with closing(self.accounts.connect()) as c, c:
            c.execute("UPDATE strategy_bot_cycles SET state='interrupted' WHERE cycle_id=? AND state='processing'", (cycle_id,))

    def finalize(self, c, cycle, token, snapshot, assessment, final_check, context, blockers):
        """Called inside the decision store's transaction; raises roll back all effects."""
        row = c.execute('SELECT state FROM strategy_bot_cycles WHERE cycle_id=?',(cycle['cycle_id'],)).fetchone()
        if row is None or row['state'] != 'processing':
            raise DecisionConflict('This bot cycle is already finalized or interrupted.')
        before = self.accounts._snapshot(c, snapshot['symbol'])
        reasons = list(blockers) + market_blockers(context)
        try:
            session = self.require(token)
            if session['settings'] != dict(symbol=snapshot['symbol'],timeframe=snapshot['interval'],
                    fast_id=snapshot['sma_pair']['fast_id'],slow_id=snapshot['sma_pair']['slow_id'],quantity=snapshot['quantity']):
                reasons.append('bot_settings_changed')
        except DecisionConflict:
            reasons.append('bot_stopped_or_expired')
        action = final_check['action']
        outcome = dict(status='skipped', action=action, blocking_reasons=list(dict.fromkeys(reasons)),
                       account_before=before, account_after=before, fill=None, cycle_id=cycle['cycle_id'],
                       source=context.get('source'), source_time=context.get('latest_source_time'),
                       explanation=assessment['explanation'], assessment_status=assessment['assessment_status'],
                       analyst_status=assessment['analyst_status'], reviewer_status=assessment['reviewer_status'],
                       cutoff=snapshot['cutoff'], data_kind=context.get('data_kind'))
        if not assessment['assessment_passed']:
            outcome['blocking_reasons'].append('assessment_not_approved')
        if not outcome['blocking_reasons']:
            if action in ('hold', 'wait'):
                outcome['status'] = 'no_order'
            else:
                try:
                    quote = context['bot_quote']
                    quantity = snapshot['quantity'] if action == 'buy' else before['shares']
                    if action == 'buy' and (before['shares'] or quantity > before['max_order_shares'] or quantity > before['max_position_shares']):
                        raise ValueError('Strategy entry limits or flat-position rule failed at fill.')
                    position = Position(before['shares'], before['cost_basis_cents'], before['realized_pnl_cents'])
                    filled = apply_fill(before['cash_cents'], position, 'buy' if action == 'buy' else 'sell', quantity, dollars_to_cents(quote['price']))
                    c.execute('UPDATE strategy_accounts SET cash_cents=?,version=version+1,updated_at=? WHERE account_id=?',
                              (filled.cash_cents, now_text(), before['account_id']))
                    c.execute('INSERT OR REPLACE INTO strategy_positions VALUES (?,?,?,?)',
                              (before['account_id'], snapshot['symbol'], filled.position.quantity, filled.position.cost_basis_cents))
                    c.execute('INSERT OR REPLACE INTO strategy_performance VALUES (?,?)',
                              (before['account_id'], filled.position.realized_pnl_cents))
                    outcome.update(status='filled', fill={**quote, 'quantity':quantity, 'side':'buy' if action == 'buy' else 'sell',
                                   'price':dollars_to_cents(quote['price']) / 100, 'execution_time':now_text()},
                                   account_after=self.accounts._snapshot(c,snapshot['symbol']))
                except ValueError as error:
                    outcome.update(status='rejected', blocking_reasons=[str(error)])
        mark = (context.get('bot_quote') or {}).get('price')
        after = outcome['account_after']
        valuation = value_position(Position(after['shares'],after['cost_basis_cents'],after['realized_pnl_cents']),
                                   dollars_to_cents(mark) if mark is not None and not market_blockers(context) else None)
        outcome['valuation'] = dict(**valuation, equity_cents=after['cash_cents'] + valuation['market_value_cents']
                                    if valuation['market_value_cents'] is not None else None)
        c.execute("UPDATE strategy_bot_cycles SET state='complete',response_json=? WHERE cycle_id=? AND state='processing'",
                  (json.dumps(outcome),cycle['cycle_id']))
        assessment['execution'] = outcome
        assessment['bot_cycle'] = cycle['cycle_id']
        return outcome
