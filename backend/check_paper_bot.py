"""Constructed Strategy fills, transactions and session checks; isolated SQLite only."""
from contextlib import closing
from datetime import datetime, timedelta, timezone
from pathlib import Path
import tempfile
import unittest

from backend.database import prepare_database
from backend.decision_state import StrategyAccounts, DecisionConflict
from backend.paper_bot import PaperBot, market_blockers


class PaperBotChecks(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory(prefix='paper-bot-')
        self.path = Path(self.folder.name)/'fixture.db'
        prepare_database(self.path, legacy=Path(self.folder.name)/'absent.db')
        self.accounts = StrategyAccounts(self.path)
        self.accounts.ensure()
        self.bot = PaperBot(self.accounts)
        self.now = datetime.now(timezone.utc)
        self.settings = dict(symbol='AAPL',timeframe='1m',fast_id=1,slow_id=2,quantity=10)
        self.token = self.bot.start(self.settings,(self.now-timedelta(minutes=5)).isoformat())['session_id']

    def tearDown(self):
        self.folder.cleanup()

    def snapshot(self, minute=0):
        return dict(symbol='AAPL',interval='1m',quantity=10,data_mode='live',snapshot_id='fixture',
                    sma_pair=dict(fast_id=1,slow_id=2),cutoff=(self.now+timedelta(minutes=minute)).isoformat(),
                    strategy_account=self.accounts.get())

    def context(self, price=200):
        return dict(market=dict(status='open'),feed_status='live',data_kind='test',bot_fixture=True,
                    bot_quote=dict(price=price,source_time=self.now.isoformat(),receipt_time=self.now.isoformat(),
                                   receipt_id=1,observation_id=1,source='TEST DATA'))

    def finish(self, snapshot, action='buy', context=None, blockers=(), passed=True):
        cycle, fresh = self.bot.reserve(self.token,snapshot)
        self.assertTrue(fresh)
        assessment=dict(assessment_passed=passed,explanation=dict(summary='TEST DATA'),assessment_status='passed' if passed else 'blocked',
                        analyst_status='completed',reviewer_status='completed')
        with closing(self.accounts.connect()) as c, c:
            c.execute('BEGIN IMMEDIATE')
            return self.bot.finalize(c,cycle,self.token,snapshot,assessment,dict(action=action),context or self.context(),blockers)

    def test_buy_close_cents_and_persistence(self):
        buy = self.finish(self.snapshot())
        self.assertEqual(buy['status'],'filled')
        self.assertEqual((buy['account_after']['cash_cents'],buy['account_after']['shares']),(9_800_000,10))
        sell = self.finish(self.snapshot(1),'close',self.context(210))
        self.assertEqual((sell['account_after']['cash_cents'],sell['account_after']['shares']),(10_010_000,0))
        self.assertEqual(sell['account_after']['realized_pnl_cents'],10_000)
        self.assertEqual(sell['valuation']['equity_cents'],10_010_000)
        self.assertEqual(len(PaperBot(self.accounts).recent()),2)
        self.assertFalse(PaperBot(self.accounts).status()['running'])

    def test_no_order_blocked_stale_and_cash_rejection(self):
        baseline=self.accounts.get()['version']
        self.assertEqual(self.finish(self.snapshot(),'wait')['status'],'no_order')
        self.assertEqual(self.finish(self.snapshot(1),passed=False)['status'],'skipped')
        stale=self.context()
        stale['bot_quote']['source_time']=(self.now-timedelta(seconds=61)).isoformat()
        self.assertIn('source_time_stale_or_future',self.finish(self.snapshot(2),context=stale)['blocking_reasons'])
        rejected=self.finish(self.snapshot(3),context=self.context(20_000))
        self.assertEqual(rejected['status'],'rejected')
        self.assertEqual(self.accounts.get()['version'],baseline)

    def test_duplicate_session_stop_and_rollback(self):
        snapshot=self.snapshot()
        cycle,fresh=self.bot.reserve(self.token,snapshot)
        self.assertTrue(fresh)
        again,fresh=self.bot.reserve(self.token,snapshot)
        self.assertFalse(fresh)
        self.assertEqual(again['cycle_id'],cycle['cycle_id'])
        with self.assertRaises(DecisionConflict):self.bot.start(self.settings,snapshot['cutoff'])
        before=self.accounts.get()['cash_cents']
        assessment=dict(assessment_passed=True,explanation={},assessment_status='passed',analyst_status='completed',reviewer_status='completed')
        with self.assertRaisesRegex(RuntimeError,'rollback'):
            with closing(self.accounts.connect()) as c, c:
                self.bot.finalize(c,cycle,self.token,snapshot,assessment,dict(action='buy'),self.context(),[])
                raise RuntimeError('rollback')
        self.assertEqual(self.accounts.get()['cash_cents'],before)
        self.bot.stop()
        with closing(self.accounts.connect()) as c,c:
            outcome=self.bot.finalize(c,cycle,self.token,snapshot,assessment,dict(action='buy'),self.context(),[])
        self.assertIn('bot_stopped_or_expired',outcome['blocking_reasons'])
        self.assertEqual(self.accounts.get()['cash_cents'],before)

    def test_schema_recovery_expiry_and_provenance(self):
        account=self.accounts.get()['account_id']
        prepare_database(self.path)
        self.assertEqual(self.accounts.get()['account_id'],account)
        with closing(self.accounts.connect()) as c:
            self.assertEqual(c.execute('SELECT MAX(version) FROM schema_migrations').fetchone()[0],7)
            self.assertFalse(c.execute('PRAGMA foreign_key_check').fetchall())
        self.bot.reserve(self.token,self.snapshot())
        self.bot.recover()
        self.assertEqual(self.bot.recent()[0]['state'],'interrupted')
        self.bot.session['deadline']=0
        with self.assertRaises(DecisionConflict):self.bot.heartbeat(self.token)
        context=self.context()
        context['bot_fixture']=False
        self.assertIn('constructed_feed',market_blockers(context))
        context['market']['status']='closed'
        self.assertIn('market_not_open',market_blockers(context))


if __name__ == '__main__':unittest.main()
