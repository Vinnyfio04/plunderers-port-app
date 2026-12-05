"""Bot/assessment integration on isolated constructed fixtures; no paid provider calls."""
from contextlib import closing
from datetime import datetime, timezone
import json
import sqlite3
import unittest
from unittest.mock import patch

from backend import check_decision_api as fixtures


class BotApiChecks(fixtures.DecisionApiChecks):
    def setUp(self):
        self.main.paper_bot.stop()
        with closing(self.main.decision_store.strategy_accounts.connect()) as c,c:
            c.execute('DELETE FROM strategy_bot_cycles')
        super().setUp()
        def context(timeframe):
            history=self.main.history_result(timeframe,limit=2)
            now=datetime.now(timezone.utc).isoformat()
            return dict(latest_completed=history['candles'][-1]['timestamp'],market=dict(status='open'),
                        feed_status='live',data_kind='test',bot_fixture=True,source='TEST DATA API fixture',
                        latest_source_time=now,bot_quote=dict(price=history['candles'][-1]['close'],
                        source_time=now,receipt_time=now,source='TEST DATA',receipt_id=1,observation_id=1))
        self.context=context
        mocked=patch.object(self.main,'bot_market_context',side_effect=context)
        mocked.start()
        self.addCleanup(mocked.stop)

    def start(self):
        self.prices([14,13,11])
        payload=self.payload()
        result=self.client.post('/api/strategy-bot/start',json={'snapshot_id':payload['snapshot_id']})
        self.assertEqual(result.status_code,200,result.text)
        self.prices([14,13,11,13])
        return result.json()['session_id']

    def cycle(self,token,**kwargs):
        payload=dict(self.payload(),session_id=token)
        with patch.object(self.main,'call_decision_provider',side_effect=self.provider(**kwargs)) as provider:
            response=self.client.post('/api/strategy-bot/cycles',json=payload)
        self.assertEqual(response.status_code,201,response.text)
        return response.json(),provider.call_count,payload

    def test_bot_buy_duplicate_close_and_saved_transaction(self):
        token=self.start()
        result,calls,payload=self.cycle(token)
        self.assertEqual(calls,2)
        self.assertEqual(result['execution']['status'],'filled',result['execution'])
        self.assertEqual(result['execution']['account_after']['shares'],4)
        with patch.object(self.main,'call_decision_provider') as provider:
            repeat=self.client.post('/api/strategy-bot/cycles',json=payload)
        self.assertEqual(repeat.json()['decision_id'],result['decision_id'])
        provider.assert_not_called()
        saved=self.client.get('/api/decision-requests/'+result['request_id']).json()['response']
        self.assertEqual(saved['execution'],result['execution'])
        self.assertFalse(saved['current_validity']['valid'],'own fill invalidates future use, not its historical outcome')
        self.prices([14,13,11,13,10])
        closed,_,_=self.cycle(token,action='close',signal='downward')
        self.assertEqual(closed['execution']['status'],'filled')
        self.assertEqual(closed['execution']['account_after']['shares'],0)
        self.assertEqual(closed['execution']['account_after']['realized_pnl_cents'],-1200)
        self.assertEqual(self.main.paper_account.connection.execute('SELECT COUNT(*) FROM paper_fills').fetchone()[0],0)

    def test_bot_stop_reset_reviewer_and_quote_checks(self):
        token=self.start()
        result,_,_=self.cycle(token,on_analyst=lambda:self.client.post('/api/strategy-bot/stop'))
        self.assertEqual(result['execution']['status'],'skipped')
        self.assertIn('bot_stopped_or_expired',result['execution']['blocking_reasons'])
        self.assertEqual(self.main.decision_store.strategy_accounts.get()['shares'],0)
        with closing(self.main.decision_store.strategy_accounts.connect()) as c,c:c.execute('DELETE FROM strategy_bot_cycles')
        token=self.start()
        result,_,_=self.cycle(token,verdict='reject_unsupported_signal')
        self.assertEqual(result['execution']['status'],'skipped')
        self.assertIn('assessment_not_approved',result['execution']['blocking_reasons'])
        self.assertEqual(self.client.post('/api/strategy-bot/start',json={'snapshot_id':self.payload()['snapshot_id']}).status_code,409)
        status=self.client.get('/api/strategy-bot').json()
        self.assertNotIn('session_id',status)
        account=self.client.get('/api/strategy-account').json()
        self.assertEqual(self.client.post('/api/strategy-account/reset',json={'request_id':'bot-reset','expected_version':account['version']}).status_code,200)
        self.assertFalse(self.client.get('/api/strategy-bot').json()['running'])

    def test_bot_rejects_stale_start_without_models_and_foreign_session(self):
        payload=self.payload()
        context=self.context('1m');context['feed_status']='stale'
        with patch.object(self.main,'bot_market_context',return_value=context),patch.object(self.main,'call_decision_provider') as provider:
            response=self.client.post('/api/strategy-bot/start',json={'snapshot_id':payload['snapshot_id']})
        self.assertEqual(response.status_code,422)
        provider.assert_not_called()
        token=self.start()
        self.assertEqual(self.client.post('/api/strategy-bot/heartbeat',json={'session_id':'other-tab'}).status_code,409)
        self.assertEqual(self.client.post('/api/strategy-bot/heartbeat',json={'session_id':token}).status_code,200)

    def test_bot_transaction_rolls_back_if_decision_insert_fails(self):
        token=self.start()
        before=self.main.decision_store.strategy_accounts.get()
        self.main.decision_store.connection.execute("CREATE TEMP TRIGGER bot_test_rollback BEFORE INSERT ON decision_records BEGIN SELECT RAISE(ABORT,'TEST DATA injected persistence failure'); END")
        try:
            with self.assertRaisesRegex(sqlite3.IntegrityError,'injected persistence failure'):self.cycle(token)
        finally:
            self.main.decision_store.connection.execute('DROP TRIGGER bot_test_rollback')
        after=self.main.decision_store.strategy_accounts.get()
        self.assertEqual((before['cash_cents'],before['version']),(after['cash_cents'],after['version']))
        self.assertEqual(self.main.paper_bot.recent()[0]['state'],'interrupted')

    def test_bot_duplicate_while_processing_does_not_interrupt_owner(self):
        token=self.start()
        payload=dict(self.payload(),session_id=token)
        def duplicate():
            duplicate=self.client.post('/api/strategy-bot/cycles',json=payload)
            self.assertEqual(duplicate.status_code,409)
            self.assertEqual(self.main.paper_bot.recent()[0]['state'],'processing')
        with patch.object(self.main,'call_decision_provider',side_effect=self.provider(on_analyst=duplicate)) as provider:
            response=self.client.post('/api/strategy-bot/cycles',json=payload)
        self.assertEqual(response.status_code,201,response.text)
        result=response.json()
        self.assertEqual(result['execution']['status'],'filled')
        self.assertEqual(provider.call_count,2)
        row=self.main.decision_store.connection.execute('SELECT final_check_json FROM decision_records WHERE decision_id=?',(result['decision_id'],)).fetchone()
        self.assertEqual(json.loads(row[0])['assessment']['execution'],result['execution'])

    def test_bot_preflight_stale_is_saved_without_paid_calls(self):
        token=self.start()
        original=self.context
        def stale(tf):
            context=original(tf);context['feed_status']='stale';context['bot_quote']=None;return context
        with patch.object(self.main,'bot_market_context',side_effect=stale):
            result,calls,payload=self.cycle(token)
            self.assertEqual(calls,0)
            self.assertEqual(result['analyst_status'],'not_run')
            self.assertEqual(result['execution']['status'],'skipped')
            self.assertIn('verified_quote_unavailable',result['execution']['blocking_reasons'])
            repeat=self.client.post('/api/strategy-bot/cycles',json=payload)
            self.assertEqual(repeat.json()['execution'],result['execution'])
        self.assertEqual(self.main.paper_bot.recent()[0]['state'],'complete')

    def test_bot_selected_indicator_changes_stop_backend_session(self):
        token=self.start()
        response=self.client.put(f'/api/indicators/{self.fast}',json={'settings':{'window':1}})
        self.assertEqual(response.status_code,200,response.text)
        self.assertFalse(self.main.paper_bot.status()['running'])
        token=self.start()
        try:
            response=self.client.delete(f'/api/indicators/{self.fast}')
            self.assertEqual(response.status_code,200,response.text)
            self.assertFalse(self.main.paper_bot.status()['running'])
        finally:
            type(self).fast=self.main.indicator_store.create('AAPL','1m','Fast','sma',{'window':1}).indicator_id

    def test_bot_freshness_reset_revision_and_fill_price_rechecks(self):
        for problem in ('stale','reset','revision','cost'):
            with self.subTest(problem=problem):
                self.main.paper_bot.stop()
                with closing(self.main.decision_store.strategy_accounts.connect()) as c,c:
                    c.execute('DELETE FROM strategy_bot_cycles')
                super().setUp()
                token=self.start()
                original_context=self.context
                def change():
                    if problem=='stale':
                        def stale_context(tf):
                            context=original_context(tf);context['feed_status']='stale';return context
                        self.main.bot_market_context.side_effect=stale_context
                    elif problem=='reset':
                        account=self.client.get('/api/strategy-account').json()
                        self.assertEqual(self.client.post('/api/strategy-account/reset',json={'request_id':'inflight-reset','expected_version':account['version']}).status_code,200)
                    elif problem=='revision':self.prices([14,13,11,14])
                    else:
                        def expensive_context(tf):
                            context=original_context(tf);context['bot_quote']['price']=40000;return context
                        self.main.bot_market_context.side_effect=expensive_context
                result,_,_=self.cycle(token,on_analyst=change)
                self.assertEqual(result['execution']['status'],'rejected' if problem=='cost' else 'skipped',result['execution'])
                self.assertEqual(self.main.decision_store.strategy_accounts.get()['shares'],0)
                self.main.bot_market_context.side_effect=original_context


if __name__=='__main__':unittest.main(verbosity=2)
