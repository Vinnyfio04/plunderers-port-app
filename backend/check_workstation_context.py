"""Grounding against actual isolated bot decisions, including post-reset history."""
from contextlib import closing
import json
import unittest
from uuid import uuid4
from backend import check_bot_api as fixtures
from backend.workstation_context import decision_summary, workstation_context


class ContextChecks(fixtures.BotApiChecks):
    def counts(self):
        with closing(self.main.decision_store.strategy_accounts.connect()) as c:
            return {r[0]:c.execute('SELECT COUNT(*) FROM '+r[0]).fetchone()[0] for r in c.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}

    def test_context_fill_close_reset_and_read_only(self):
        token = self.start()
        bought,_,_=self.cycle(token)
        summary=decision_summary(self.main.DATABASE_PATH,bought['decision_id'])
        self.assertEqual(summary['paper_outcome']['status'],'filled')
        self.assertEqual(summary['paper_outcome']['order_quantity'],4)
        self.assertEqual(summary['paper_outcome']['shares_after_fill'],4)
        self.assertEqual(summary['snapshot']['paper_position_at_decision']['shares'],0)
        self.prices([14,13,11,13,10])
        closed,_,_=self.cycle(token,action='close',signal='downward')
        self.assertEqual(decision_summary(self.main.DATABASE_PATH,closed['decision_id'])['paper_outcome']['shares_after_fill'],0)
        account=self.client.get('/api/strategy-account').json()
        self.client.post('/api/strategy-account/reset',json=dict(request_id=str(uuid4()),expected_version=account['version']))
        before=self.counts()
        context=workstation_context(self.main.DATABASE_PATH,dict(decision_id=bought['decision_id']))
        self.assertEqual(context['strategy_account']['shares'],0)
        self.assertEqual({item['settings']['window'] for item in context['indicators']},{1,2})
        self.assertEqual(context['selected_decision']['paper_outcome']['shares_after_fill'],4)
        self.assertEqual(context['recent_bot_cycles'][0]['status'],'filled')
        self.assertEqual(self.counts(),before)
        replay=workstation_context(self.main.DATABASE_PATH,dict(data_mode='replay'))
        self.assertIsNone(replay['strategy_account'])
        self.assertEqual(replay['recent_bot_cycles'],[])
        with self.assertRaises(KeyError): workstation_context(self.main.DATABASE_PATH,dict(decision_id='dec_missing'))
        with self.assertRaises(ValueError): workstation_context(self.main.DATABASE_PATH,dict(symbol='OTHER'))

    def test_context_advisory_legacy_and_missing_account(self):
        result=self.client.post('/api/decisions',json=self.payload())
        # This intentionally uses the ordinary advisory path, not a bot.
        self.assertEqual(result.status_code,201,result.text)
        summary=decision_summary(self.main.DATABASE_PATH,result.json()['decision_id'])
        self.assertEqual(summary['paper_outcome']['status'],'not_submitted')
        self.assertIsNone(summary['paper_outcome']['fill_id'])
        with closing(self.main.decision_store.strategy_accounts.connect()) as c,c:
            c.execute('DELETE FROM strategy_positions')
            c.execute('DELETE FROM strategy_account_events')
            c.execute('DELETE FROM strategy_performance')
            c.execute('DELETE FROM strategy_accounts')
        before=self.counts()
        self.assertIsNone(workstation_context(self.main.DATABASE_PATH)['strategy_account'])
        self.assertEqual(self.counts(),before)

    def test_context_wait_skip_and_backtest_lookup(self):
        token=self.start()
        self.prices([14,13,11,11])
        waited,_,_=self.cycle(token,action='wait',signal='none')
        self.assertEqual(decision_summary(self.main.DATABASE_PATH,waited['decision_id'])['paper_outcome']['status'],'no_order')
        self.prices([14,13,11,11,13])
        skipped,_,_=self.cycle(token,verdict='reject')
        self.assertEqual(decision_summary(self.main.DATABASE_PATH,skipped['decision_id'])['paper_outcome']['status'],'skipped')
        with self.assertRaises(KeyError): workstation_context(self.main.DATABASE_PATH,dict(backtest_id='missing'))

    def test_context_chat_without_chart_and_zero_model_orders(self):
        before=self.counts()
        with self.assertRaises(ValueError): workstation_context(self.main.DATABASE_PATH,dict(data_mode='invalid'))
        response=self.client.post('/api/chat',json=dict(message='What is the source age and bot activity?',conversation_id=str(uuid4()),selection=dict(symbol='AAPL',timeframe='1m',data_mode='live')))
        self.assertEqual(response.status_code,200,response.text)
        result=response.json()
        self.assertEqual(result['tools'][0]['name'],'inspect_workstation')
        self.assertIn('source age:',result['response'])
        self.assertEqual(self.counts(),before)

    def test_context_rejected_fill_and_selected_backtest(self):
        token=self.start()
        original=self.context
        def change_price():
            def expensive(timeframe):
                context=original(timeframe)
                context['bot_quote']['price']=100000
                return context
            self.main.bot_market_context.side_effect=expensive
        rejected,_,_=self.cycle(token,on_analyst=change_price)
        summary=decision_summary(self.main.DATABASE_PATH,rejected['decision_id'])
        self.assertEqual(summary['paper_outcome']['status'],'rejected')
        self.assertEqual(summary['paper_outcome']['cash_after_fill'],100000)
        self.assertEqual(summary['paper_outcome']['shares_after_fill'],0)
        from backend.check_backtests import fixture
        from backend.backtesting import run_backtest, digest
        from backend.backtest_store import BacktestStore
        config,dataset=fixture()
        result=run_backtest(config,dataset)
        store=BacktestStore(self.main.DATABASE_PATH)
        try: store.save(str(uuid4()),digest(config),dataset,result)
        finally: store.close()
        before=self.counts()
        selected=workstation_context(self.main.DATABASE_PATH,dict(backtest_id=result['run_id']))['selected_backtest']
        self.assertEqual(selected['run_id'],result['run_id'])
        self.assertEqual(selected['summary'],result['summary'])
        from backend.chat_agent import workstation_answer
        answer=workstation_answer(workstation_context(self.main.DATABASE_PATH,dict(backtest_id=result['run_id'])))
        self.assertIn(result['run_id'],answer)
        self.assertIn(config['start'],answer)
        self.assertIn('historical simulation',answer)
        self.assertEqual(self.counts(),before)
        rule=self.client.post('/api/chat',json=dict(message='Explain the wait rule.',conversation_id=str(uuid4())))
        self.assertEqual(rule.status_code,200,rule.text)
        self.assertEqual(rule.json()['tools'][0]['name'],'explain_decision_rules')
        assess=self.client.post('/api/chat',json=dict(message='Assess the chart.',conversation_id=str(uuid4())))
        self.assertEqual(assess.status_code,200,assess.text)
        self.assertEqual(assess.json()['assessment']['status'],'error')
        self.assertEqual(self.counts(),before)


def load_tests(loader, tests, pattern):
    return unittest.TestSuite(ContextChecks(name) for name in loader.getTestCaseNames(ContextChecks) if name.startswith('test_context_'))


if __name__=='__main__': unittest.main(verbosity=2)
