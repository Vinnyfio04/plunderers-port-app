"""TEST DATA: one failed transport call becomes an ineligible analysis error."""
from unittest.mock import patch
from io import BytesIO
import json
from urllib.error import HTTPError
from backend.decisions import call_decision_provider


def check():
    for failure in (ConnectionResetError('TEST DATA — reset'),ConnectionAbortedError('TEST DATA — aborted')):
        with patch('backend.decisions.urlopen',side_effect=failure) as transport:
            try:
                call_decision_provider({},url='http://127.0.0.1:1/v1',api_key=None,timeout=1)
                raise AssertionError('Transport failure was accepted')
            except ValueError as error:
                assert 'Decision provider request failed' in str(error)
                assert 'TEST DATA' not in str(error), 'transport details must not be reflected to the browser'
            assert transport.call_count==1,'one call per role; transport failure must not retry'
    for code in ('expired_secret_key','invalid_api_key','ip_not_authorized','insufficient_permissions','unrecognized'):
        failure = HTTPError('https://example.invalid/v1/decisions',401,'unauthorized',{},
                            BytesIO(json.dumps({'error':{'code':code,'message':'TEST_PRIVATE credential must not appear'}}).encode()))
        with patch('backend.decisions.urlopen',side_effect=failure) as transport:
            try:
                call_decision_provider({},url='https://example.invalid/v1',api_key=None,timeout=1)
            except ValueError as error:
                message = str(error)
                assert 'HTTP 401' in message
                assert 'TEST_PRIVATE' not in message
                if code == 'unrecognized': assert code not in message
                else: assert code in message
            else:
                raise AssertionError('HTTP authentication failure was accepted')
            assert transport.call_count == 1
    print('PASS TEST DATA: transport/authentication errors fail closed; recognized safe guidance; no raw credential reflection; exactly one call each')


if __name__=='__main__':
    check()
