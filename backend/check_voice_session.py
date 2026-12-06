"""Current-schema isolated voice contract checks; no real API/audio claim."""
from io import BytesIO
import json
import os
import unittest
from unittest.mock import patch
from urllib.error import HTTPError, URLError
from backend import check_workstation_context as fixtures
from backend.voice import create_live_session


class VoiceChecks(fixtures.ContextChecks):
    def test_voice_current_context_and_errors(self):
        before=self.counts()
        answer=dict(session=dict(id='voice_fixture'),transport=dict(type='webrtc',sdp='v=0\r\nfixture answer'))
        with patch.dict(os.environ,OPENAI_API_KEY='isolated-test-key',VOICE_MODEL='gpt-live-1'), patch('backend.voice.urlopen',return_value=BytesIO(json.dumps(answer).encode())) as provider:
            response=self.client.post('/api/voice-sessions',json=dict(offer_sdp='v=0\r\nfixture offer'))
        self.assertEqual(response.status_code,201,response.text)
        self.assertEqual(response.json()['session_id'],'voice_fixture')
        self.assertIn('context_as_of',response.json())
        body=json.loads(provider.call_args.args[0].data)
        self.assertEqual(body['session']['model'],'gpt-live-1')
        self.assertEqual(body['transport']['type'],'webrtc')
        self.assertFalse(body['session']['store'])
        context=json.loads(body['session']['input'][0]['content'][0]['text'].split(': ',1)[1])
        self.assertEqual(context['strategy_account']['cash'],100000)
        self.assertIsNone(context['selected_decision'])
        self.assertEqual({item['settings']['window'] for item in context['indicators']},{1,2})
        with patch('backend.voice.urlopen') as provider:
            missing=self.client.post('/api/voice-sessions',json=dict(decision_id='dec_missing',offer_sdp='v=0\r\nfixture'))
            self.assertEqual(missing.status_code,404)
            with patch.dict(os.environ,OPENAI_API_KEY=''):
                self.assertEqual(self.client.post('/api/voice-sessions',json=dict(offer_sdp='v=0\r\nfixture')).status_code,503)
            with patch.dict(os.environ,OPENAI_API_KEY='isolated-test-key'):
                self.assertEqual(self.client.post('/api/voice-sessions',json=dict(offer_sdp='bad')).status_code,422)
            provider.assert_not_called()
        self.assertEqual(self.counts(),before)

    def test_voice_malformed_and_transport(self):
        for raw in (b'not json',b'[]',b'{}',b'{"session":null,"transport":[]}',b'{"session":{"id":"bad"},"transport":{"type":"webrtc","sdp":"wrong"}}'):
            with self.subTest(raw=raw), patch('backend.voice.urlopen',return_value=BytesIO(raw)):
                with self.assertRaisesRegex(ValueError,'invalid'):
                    create_live_session('v=0\r\nfixture',{},api_key='isolated-test-key')
        for failure in (URLError('private detail'),ConnectionResetError('private detail'),TimeoutError('private detail'),HTTPError('https://example.invalid',403,'private detail',{},None)):
            with self.subTest(failure=type(failure).__name__),patch('backend.voice.urlopen',side_effect=failure) as provider:
                with self.assertRaises(ValueError) as result:
                    create_live_session('v=0\r\nfixture',{},api_key='isolated-test-key')
                self.assertNotIn('private detail',str(result.exception))
                self.assertEqual(provider.call_count,1)


def load_tests(loader,tests,pattern):
    return unittest.TestSuite(VoiceChecks(name) for name in loader.getTestCaseNames(VoiceChecks) if name.startswith('test_voice_'))


if __name__=='__main__': unittest.main(verbosity=2)
