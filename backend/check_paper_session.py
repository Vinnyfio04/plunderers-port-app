"""Known manual-session examples and read-only API behavior; no production data."""
from copy import deepcopy
from pathlib import Path
from datetime import datetime, timezone
import os
import tempfile
import unittest
from unittest.mock import patch

from backend.paper_session import execute_trade, STARTING_CASH_CENTS
from backend.market_store import MarketRecorder
from backend.yahoo_history import save_bars


class SessionChecks(unittest.TestCase):
    def test_accounting_guards_and_no_input_mutation(self):
        state = dict(cash_cents=STARTING_CASH_CENTS, positions={})
        def trade(side, qty, price, symbol='AAPL'):
            nonlocal state
            before = deepcopy(state)
            result = execute_trade(state, symbol, side, qty, dict(symbol=symbol, price=price,
                timestamp='2026-11-09T14:30:00Z', source='TEST DATA', status='Cached / stale'))
            self.assertEqual(state, before)
            state = result['state']
            return result['fill']
        trade('buy', 4, 100)
        self.assertEqual(state['cash_cents'], 9960000)
        trade('buy', 2, 130)
        self.assertEqual(state['positions']['AAPL']['cost_basis_cents'], 66000)
        trade('sell', 1, 120)
        self.assertEqual(state['positions']['AAPL'], dict(quantity=5, cost_basis_cents=55000, realized_pnl_cents=1000))
        trade('buy', 1, 10, 'MSFT')
        self.assertEqual(state['positions']['AAPL']['quantity'], 5)
        before = deepcopy(state)
        for side, qty, price in [('sell',6,120),('buy',1000000,100),('buy',0,1),('buy',1.5,1),('buy',True,1),('hold',1,1)]:
            with self.assertRaises(ValueError): trade(side, qty, price)
            self.assertEqual(state, before)
        trade('sell',5,105)
        self.assertEqual(state['positions']['AAPL'], dict(quantity=0, cost_basis_cents=0, realized_pnl_cents=-1500))
        self.assertEqual(state['cash_cents'], 9997500)  # includes $10 MSFT holding

    def test_api_uses_latest_quote_without_writing_account(self):
        from fastapi.testclient import TestClient
        with tempfile.TemporaryDirectory(prefix='paper-session-') as directory:
            path = Path(directory) / 'fixture.db'
            with MarketRecorder(path): pass
            save_bars(path, 'AAPL', [dict(timestamp='2026-11-09T14:30:00Z', open=100,high=102,low=99,close=101,volume=1)], datetime(2026,11,10,tzinfo=timezone.utc))
            with patch.dict(os.environ, MARKET_DATABASE=str(path), MARKET_LIVE_FEED='0', MARKET_CANDLE_FILE='', DECISION_CAPTURE_DIR=str(Path(directory)/'captures')):
                from backend import main
                with TestClient(main.app) as client:
                    def ledger():
                        return [main.paper_account.connection.execute(f'SELECT COUNT(*) FROM {table}').fetchone()[0]
                            for table in ('paper_accounts','paper_positions','paper_orders','paper_fills','paper_pnl_history','paper_automation_events')]
                    self.assertEqual(ledger(), [0]*6)
                    quote = client.get('/api/paper-session/quote?symbol=AAPL').json()['quote']
                    self.assertEqual(quote['price'], 101)
                    self.assertIn('stale', quote['status'])
                    payload = dict(symbol='AAPL',side='buy',quantity=2,data_mode='live',
                                   state=dict(cash_cents=10000000,positions={}), price=1)
                    result = client.post('/api/paper-session/trade',json=payload)
                    self.assertEqual(result.status_code,200,result.text)
                    self.assertEqual(result.json()['state']['cash_cents'],9979800)
                    self.assertEqual(result.json()['fill']['price'],101)  # client price ignored
                    self.assertEqual(client.post('/api/paper-session/trade',json=dict(payload,data_mode='replay')).status_code,422)
                    self.assertEqual(client.post('/api/paper-session/trade',json=dict(payload,symbol='MISSING')).status_code,422)
                    self.assertIsNone(client.get('/api/paper-session/quote?symbol=MISSING').json()['quote'])
                    self.assertEqual(client.post('/api/paper-orders',json={}).status_code,410)
                    self.assertEqual(client.post('/api/paper-automation',json={}).status_code,410)
                    self.assertEqual(ledger(),[0]*6)


if __name__ == '__main__': unittest.main(verbosity=2)
