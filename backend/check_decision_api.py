"""Decision API contract/race tests. Constructed evidence, isolated SQLite, no provider calls."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing, contextmanager
from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import tempfile
from threading import Event
import unittest
from unittest.mock import patch
from uuid import uuid4

from fastapi.testclient import TestClient
from backend.check_decision_review import png_url
from backend.decision_policy import current_validity, digest, evidence_digest


class DecisionApiChecks(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        root = Path(__file__).resolve().parent/'data'/'check-runs'
        root.mkdir(parents=True, exist_ok=True)
        cls.folder = tempfile.TemporaryDirectory(prefix='decision-api-', dir=root)
        cls.path = Path(cls.folder.name)
        cls.csv = cls.path/'test.csv'
        cls.csv.write_text('timestamp,open,high,low,close,volume\n2026-11-09T14:30:00Z,14,15,13,14,100\n2026-11-09T14:31:00Z,11,12,10,11,100\n2026-11-09T14:32:00Z,13,14,12,13,100\n')
        cls.env = patch.dict(os.environ, MARKET_DATABASE=str(cls.path/'market.sqlite3'), MARKET_LIVE_FEED='0',
                             MARKET_CANDLE_FILE=str(cls.csv), DECISION_CAPTURE_DIR=str(cls.path/'captures'),
                             DECISION_PROVIDER='test', OPENAI_API_KEY='', CHAT_PROVIDER='test')
        cls.env.start()
        from backend import main
        cls.main = main
        cls.client = TestClient(main.app)
        cls.client.__enter__()
        cls.fast = main.indicator_store.create('AAPL','1m','Fast','sma',{'window':1}).indicator_id
        cls.slow = main.indicator_store.create('AAPL','1m','Slow','sma',{'window':2}).indicator_id

    @classmethod
    def tearDownClass(cls):
        cls.client.__exit__(None,None,None)
        cls.env.stop()
        cls.folder.cleanup()

    def setUp(self):
        self.prices([14,11,13])
        account = self.client.post('/api/strategy-account').json()
        result = self.client.post('/api/strategy-account/reset',json={'request_id':str(uuid4()),'expected_version':account['version']})
        self.assertEqual(result.status_code,200,result.text)

    def prices(self, prices):
        rows = ['timestamp,open,high,low,close,volume']
        rows += [f'2026-11-09T14:{30+i:02d}:00Z,{p},{p+1},{p-1},{p},100' for i,p in enumerate(prices)]
        self.csv.write_text('\n'.join(rows)+'\n')

    def seed(self,cash=100000,shares=0):
        # Explicit fixture-only account state. No production/fixture mutation API is exposed.
        with closing(self.main.decision_store.strategy_accounts.connect()) as connection, connection:
            account = self.main.decision_store.strategy_accounts.get()
            connection.execute('UPDATE strategy_accounts SET cash_cents=?,version=version+1 WHERE account_id=?',(round(cash*100),account['account_id']))
            connection.execute('INSERT OR REPLACE INTO strategy_positions VALUES (?,?,?,?)',(account['account_id'],'AAPL',shares,shares*1000))

    def snapshot_body(self,quantity=4):
        history = self.client.get('/api/history?symbol=AAPL&timeframe=1m').json()
        return dict(symbol='AAPL',timeframe='1m',cutoff=history['candles'][-1]['timestamp'],candles=history['candles'],
                    fast_id=self.fast,slow_id=self.slow,quantity=quantity,data_mode='live')

    def payload(self,quantity=4):
        snapshot = self.client.post('/api/decision-snapshots',json=self.snapshot_body(quantity))
        self.assertEqual(snapshot.status_code,201,snapshot.text)
        value = snapshot.json()
        return dict(request_id=str(uuid4()),snapshot_id=value['snapshot_id'],symbol='AAPL',timeframe='1m',cutoff=value['cutoff'],image_data_url=png_url())

    @contextmanager
    def empty_chart_indicators(self):
        store=self.main.indicator_store
        for item in store.list('AAPL','1m'):store.delete(item.indicator_id)
        try:yield store
        finally:
            for item in store.list('AAPL','1m'):store.delete(item.indicator_id)
            type(self).fast=store.create('AAPL','1m','Fast','sma',{'window':1}).indicator_id
            type(self).slow=store.create('AAPL','1m','Slow','sma',{'window':2}).indicator_id

    def provider(self,action='buy',signal='upward',verdict='accept',on_analyst=None):
        def respond(body,**kwargs):
            if body['questions'][0]['name']=='verdict':
                return dict(model='fixture',answers=[dict(type='choice',name='verdict',choice=verdict)])
            if on_analyst:on_analyst()
            return dict(model='fixture',answers=[dict(type='choice',name='action',choice=action,
                 probabilities=[dict(value=action,probability=.9)],confidence=.85),
                 dict(type='choice',name='crossover',choice=signal),dict(type='choice',name='evidence',choice='sufficient')])
        return respond

    def assess(self,quantity=4,**kwargs):
        with patch.object(self.main,'call_decision_provider',side_effect=self.provider(**kwargs)) as mock:
            result = self.client.post('/api/decisions',json=self.payload(quantity))
        self.assertEqual(result.status_code,201,result.text)
        return result.json(),mock.call_count

    def test_buy_explanation_and_no_execution(self):
        result,calls=self.assess()
        self.assertTrue(result['assessment_passed'],result['eligibility_reasons'])
        self.assertEqual(calls,2)
        self.assertEqual(result['final_check']['facts']['estimated_cost_cents'],5200)
        self.assertEqual(result['answers'][0]['probability'],.9)
        self.assertIn('Fast SMA',result['explanation']['evidence'][1])
        self.assertFalse(result['eligible_for_automation'])
        self.assertEqual(result['execution']['status'],'not_submitted')
        self.assertEqual(result['snapshot']['strategy_account']['cash'],100000)
        with closing(self.main.decision_store.strategy_accounts.connect()) as c:
            self.assertEqual(c.execute('select count(*) from paper_orders').fetchone()[0],0)
            saved=json.loads(c.execute('select final_check_json from decision_records where decision_id=?',(result['decision_id'],)).fetchone()[0])
        self.assertEqual(saved['assessment']['explanation'],result['explanation'])

    def test_full_quantity_and_limits(self):
        self.seed(cash=50)
        result,_=self.assess()
        self.assertTrue(result['final_check']['facts']['one_share_affordable'])
        self.assertFalse(result['assessment_passed'])
        self.assertIn('52.00',result['explanation']['summary'])
        self.seed()
        result,_=self.assess(quantity=101)
        self.assertIn('share limits',' '.join(result['eligibility_reasons']))

    def test_close_hold_wait_and_no_pyramiding(self):
        self.seed(shares=4)
        self.prices([10,14,12])
        result,_=self.assess(action='close',signal='downward')
        self.assertTrue(result['assessment_passed'])
        self.prices([14,11,13])
        result,_=self.assess(action='hold')
        self.assertTrue(result['assessment_passed'])
        result,_=self.assess(action='buy')
        self.assertFalse(result['assessment_passed'])
        self.seed(shares=0)
        self.prices([10,11,12])
        result,_=self.assess(action='wait',signal='none')
        self.assertTrue(result['assessment_passed'])
        result,_=self.assess(action='hold',signal='none')
        self.assertFalse(result['assessment_passed'])

    def test_reviewer_and_visual_disagreement(self):
        result,_=self.assess(verdict='reject_unsupported_signal')
        self.assertFalse(result['assessment_passed'])
        result,calls=self.assess(signal='downward')
        self.assertEqual(calls,1)
        self.assertFalse(result['assessment_passed'])

    def test_reviewer_refusal_and_saved_revision_validity(self):
        payload=self.payload()
        replies=[self.provider()({'questions':[{'name':'action'}]}),
                 dict(answers=[dict(type='refusal',name='verdict')])]
        with patch.object(self.main,'call_decision_provider',side_effect=replies):
            rejected=self.client.post('/api/decisions',json=payload)
        self.assertEqual(rejected.status_code,201,rejected.text)
        self.assertFalse(rejected.json()['assessment_passed'])
        result,_=self.assess()
        self.prices([14,11,14])
        status=self.client.get('/api/decision-requests/'+result['request_id']).json()
        self.assertFalse(status['response']['current_validity']['valid'])
        self.assertIn('market_or_indicator_evidence_changed',status['response']['current_validity']['reasons'])

    def test_migration_idempotence_preserves_account_decision_and_student_rows(self):
        from backend.database import prepare_database
        result,_=self.assess()
        account=self.client.get('/api/strategy-account').json()
        with closing(self.main.decision_store.strategy_accounts.connect()) as c,c:
            c.execute('CREATE TABLE IF NOT EXISTS student_work(id INTEGER PRIMARY KEY,value TEXT)')
            c.execute("INSERT OR IGNORE INTO student_work VALUES (42,'preserve')")
        prepare_database(self.path/'market.sqlite3')
        with closing(self.main.decision_store.strategy_accounts.connect()) as c:
            self.assertEqual(c.execute('SELECT MAX(version) FROM schema_migrations').fetchone()[0],7)
            self.assertEqual(c.execute('SELECT value FROM student_work WHERE id=42').fetchone()[0],'preserve')
            self.assertEqual(c.execute('SELECT count(*) FROM decision_records WHERE decision_id=?',(result['decision_id'],)).fetchone()[0],1)
        self.assertEqual(self.client.get('/api/strategy-account').json()['account_id'],account['account_id'])

    def test_reset_during_provider_and_idempotent_reset(self):
        account=self.client.get('/api/strategy-account').json()
        body={'request_id':str(uuid4()),'expected_version':account['version']}
        def reset():self.assertEqual(self.client.post('/api/strategy-account/reset',json=body).status_code,200)
        result,_=self.assess(on_analyst=reset)
        self.assertEqual(result['assessment_status'],'outdated')
        self.assertIn('strategy_account_changed',result['current_validity']['reasons'])
        self.assertEqual(self.client.post('/api/strategy-account/reset',json=body).status_code,200)
        body['request_id']=str(uuid4())
        self.assertEqual(self.client.post('/api/strategy-account/reset',json=body).status_code,409)

    def test_revision_during_provider(self):
        result,_=self.assess(on_analyst=lambda:self.prices([14,11,14]))
        self.assertEqual(result['assessment_status'],'outdated')
        self.assertIn('market_or_indicator_evidence_changed',result['current_validity']['reasons'])

    def test_duplicate_conflict_and_busy_request(self):
        payload=self.payload()
        reached,release=Event(),Event()
        def pause():reached.set();self.assertTrue(release.wait(10))
        with patch.object(self.main,'call_decision_provider',side_effect=self.provider(on_analyst=pause)) as mock:
            with ThreadPoolExecutor() as pool:
                future=pool.submit(self.client.post,'/api/decisions',json=payload)
                self.assertTrue(reached.wait(10))
                busy=self.client.post('/api/decisions',json=payload)
                release.set()
                self.assertEqual(busy.status_code,409)
                original=future.result().json()
            repeat=self.client.post('/api/decisions',json=payload)
            self.assertEqual(repeat.json()['decision_id'],original['decision_id'])
            self.assertEqual(mock.call_count,2)
            other=self.payload();other['request_id']=payload['request_id']
            self.assertEqual(self.client.post('/api/decisions',json=other).status_code,409)
        status=self.client.get('/api/decision-requests/'+payload['request_id']).json()
        self.assertEqual(status['state'],'complete')

    def test_expiry_recovery_and_png_validation(self):
        from backend.decisions import decode_png
        with self.assertRaises(ValueError):decode_png('data:image/png;base64,'+'a'*80)
        payload=self.payload()
        snapshot=self.main.decision_store.get_snapshot(payload['snapshot_id'])
        self.assertFalse(current_validity(snapshot,self.main.decision_store.strategy_accounts.get(),
                         datetime.now(timezone.utc)+timedelta(seconds=61))['valid'])
        self.main.decision_store.claim_request('interrupted','hash',payload['snapshot_id'])
        self.main.decision_store.recover_requests()
        self.assertEqual(self.client.get('/api/decision-requests/interrupted').json()['state'],'interrupted')
        snapshot['expires_at']='2000-01-01T00:00:00Z'
        with self.main.decision_store.connection:
            self.main.decision_store.connection.execute('UPDATE decision_snapshots SET snapshot_json=? WHERE snapshot_id=?',
                                                       (json.dumps(snapshot),snapshot['snapshot_id']))
        with patch.object(self.main,'call_decision_provider') as mock:
            result=self.client.post('/api/decisions',json=payload).json()
        self.assertEqual(mock.call_count,0)
        self.assertEqual(result['assessment_status'],'outdated')

    def test_refusal_timeout_and_incomplete_history(self):
        for response in (ValueError('TEST DATA timeout'),dict(answers=[dict(type='refusal',name='action')])):
            with patch.object(self.main,'call_decision_provider',side_effect=[response]) as mock:
                result=self.client.post('/api/decisions',json=self.payload()).json()
            self.assertFalse(result['assessment_passed'])
            self.assertEqual(mock.call_count,1)
        self.assertEqual(self.client.post('/api/decision-snapshots',json={'timeframe':'1m','cutoff':'not-a-date'}).status_code,422)
        with patch.object(self.main,'call_decision_provider') as mock:
            payload=self.payload()
            snapshot=self.main.decision_store.get_snapshot(payload['snapshot_id'])
            snapshot['python_crossover']['available']=False
            with self.main.decision_store.connection:
                self.main.decision_store.connection.execute('UPDATE decision_snapshots SET snapshot_json=? WHERE snapshot_id=?',(json.dumps(snapshot),snapshot['snapshot_id']))
            response=self.client.post('/api/decisions',json=payload)
        self.assertEqual(response.status_code,422)
        self.assertEqual(response.json()['detail']['code'],'decision_setup_required')
        self.assertEqual(mock.call_count,0)

    def test_setup_required_empty_other_timeframe_equal_lengths_and_warmup(self):
        with self.empty_chart_indicators() as store, patch.object(self.main,'call_decision_provider') as model:
            before=self.main.decision_store.connection.execute('SELECT COUNT(*) FROM decision_records').fetchone()[0]
            def check(reason):
                body=self.snapshot_body();body.pop('fast_id');body.pop('slow_id')
                response=self.client.post('/api/decision-snapshots',json=body)
                self.assertEqual(response.status_code,422,response.text)
                detail=response.json()['detail']
                self.assertEqual(detail['code'],'decision_setup_required')
                self.assertEqual(detail['reason'],reason)
                self.assertEqual((detail['analyst_status'],detail['reviewer_status']),('not_run','not_run'))
            check('missing_sma_pair')
            daily=store.create('AAPL','1d','Other chart '+str(uuid4()),'sma',{'window':2})
            try:check('missing_sma_pair')
            finally:store.delete(daily.indicator_id)
            store.create('AAPL','1m','One SMA','sma',{'window':2})
            check('missing_sma_pair')
            equal=store.create('AAPL','1m','Same length','sma',{'window':2})
            check('missing_sma_pair')
            store.delete(equal.indicator_id)
            store.create('AAPL','1m','Warming SMA','sma',{'window':10000})
            check('insufficient_sma_history')
            self.assertEqual(model.call_count,0)
            self.assertEqual(self.main.decision_store.connection.execute('SELECT COUNT(*) FROM decision_records').fetchone()[0],before)
            # Rule explanations may capture chart context without making it execution-ready.
            body=self.snapshot_body();body.pop('fast_id');body.pop('slow_id');body['purpose']='chat_context'
            chat=self.client.post('/api/decision-snapshots',json=body)
            self.assertEqual(chat.status_code,201,chat.text)
            self.assertFalse(chat.json()['readiness']['ready'])
            blocked=self.client.post('/api/decisions',json=dict(snapshot_id=chat.json()['snapshot_id']))
            self.assertEqual(blocked.status_code,422)
            self.assertEqual(blocked.json()['detail']['code'],'decision_setup_required')

    def test_sqlite_real_browser_json_numeric_equivalence_and_genuine_revision(self):
        from backend.yahoo_history import save_bars
        import csv
        bars=[]
        with self.csv.open() as source:
            for row in csv.DictReader(source):
                bars.append(dict(timestamp=row['timestamp'],**{k:float(row[k]) for k in ('open','high','low','close')},volume=int(row['volume'])))
        bars[-1]['volume']=None
        save_bars(self.path/'market.sqlite3','AAPL',bars,datetime(2026,11,9,21,tzinfo=timezone.utc))
        with patch.dict(os.environ,MARKET_CANDLE_FILE=''), patch.object(self.main.candle_hub,'manual_test',True), \
             patch.object(self.main.candle_hub,'_now',return_value=datetime(2026,11,10,tzinfo=timezone.utc)):
            body=self.snapshot_body()
            self.assertTrue(any(type(c['close']) is float for c in body['candles']))
            # JSON.stringify in a real browser drops .0 from integral IEEE numbers.
            for candle in body['candles']:
                for field in ('open','high','low','close'):
                    if float(candle[field]).is_integer():candle[field]=int(candle[field])
            snapshot=self.client.post('/api/decision-snapshots',json=body)
            self.assertEqual(snapshot.status_code,201,snapshot.text)
            s=snapshot.json()
            payload=dict(snapshot_id=s['snapshot_id'],request_id=str(uuid4()),symbol='AAPL',timeframe='1m',cutoff=s['cutoff'],image_data_url=png_url())
            with patch.object(self.main,'call_decision_provider',side_effect=self.provider()):
                response=self.client.post('/api/decisions',json=payload)
            self.assertEqual(response.status_code,201,response.text)
            result=response.json()
            self.assertTrue(result['assessment_passed'],result['eligibility_reasons'])
            self.assertTrue(result['current_validity']['valid'])
            self.assertEqual(s['evidence_hash_version'],2)
            self.assertIsNone(s['candles'][-1]['volume'])
            context=self.main.history_result('1m',limit=12000,before='2026-11-09T14:33:00Z')
            self.assertTrue(self.main.decision_store.evidence_matches(s,context))
            legacy=dict(s);legacy.pop('evidence_hash_version')
            frozen=dict(candles=s['candles'],indicators=s['indicators'],crossover=s['python_crossover'],completion=s['completion'])
            legacy['evidence_hash']=digest(frozen)
            self.assertTrue(self.main.decision_store.evidence_matches(legacy,context),'legacy immutable hash remains verifiable')
            bars[-1].update(close=13.0000001)
            save_bars(self.path/'market.sqlite3','AAPL',bars,datetime(2026,11,9,22,tzinfo=timezone.utc))
            status=self.client.get('/api/decision-requests/'+result['request_id']).json()
            self.assertFalse(status['response']['current_validity']['valid'])
            self.assertIn('market_or_indicator_evidence_changed',status['response']['current_validity']['reasons'])
        self.assertEqual(evidence_digest({'price':346,'volume':None}),evidence_digest({'price':346.0,'volume':None}))
        self.assertNotEqual(evidence_digest({'price':346.0}),evidence_digest({'price':346.0000001}))


if __name__=='__main__':unittest.main(verbosity=2)
