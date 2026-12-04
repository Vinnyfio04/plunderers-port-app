"""Constructed stream lifecycle regressions; no network or production database."""
import asyncio
from contextlib import suppress
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import AsyncMock, patch

from backend.yahoo_stream import listen_for_updates


class FakeSocket:
    def __init__(self, frames=(), failure=None, block=False):
        self.frames = iter(frames)
        self.failure = failure
        self.block = block

    def __aiter__(self):
        return self

    async def __anext__(self):
        await asyncio.sleep(0)
        try:
            return next(self.frames)
        except StopIteration:
            if self.failure:
                raise self.failure
            if self.block:
                await asyncio.Event().wait()
            raise StopAsyncIteration


class FakeYahoo:
    def __init__(self, socket):
        self._ws = socket
        self._heartbeat_task = None
        self.closed = False
        self.heartbeat_stopped = False
        self.decoded = []

    async def subscribe(self, symbols):
        self.symbols = symbols
        self._heartbeat_task = asyncio.create_task(self.heartbeat())

    async def heartbeat(self):
        try:
            await asyncio.Event().wait()
        finally:
            self.heartbeat_stopped = True

    def _decode_message(self, encoded):
        self.decoded.append(encoded)
        return dict(id='AAPL', price=123.45, time=1794234600000)

    async def close(self):
        self.closed = True
        if self._heartbeat_task:
            self._heartbeat_task.cancel()

    async def listen(self, callback):
        raise AssertionError('Project must not call the pinned client busy-loop listener')


class StreamLifecycleChecks(unittest.IsolatedAsyncioTestCase):
    async def test_clean_close_returns_and_loop_remains_responsive(self):
        client = FakeYahoo(FakeSocket())
        callback, connected = AsyncMock(), AsyncMock()
        with patch('backend.yahoo_stream.yf.AsyncWebSocket', return_value=client):
            await asyncio.wait_for(listen_for_updates('aapl', callback, connected),1)
        self.assertEqual(client.symbols,['AAPL'])
        connected.assert_awaited_once()
        callback.assert_not_awaited()
        self.assertTrue(client.closed and client.heartbeat_stopped)
        marker = asyncio.Event()
        asyncio.get_running_loop().call_soon(marker.set)
        await asyncio.wait_for(marker.wait(),.2)

    async def test_market_frames_preserved_and_control_frames_skipped(self):
        client = FakeYahoo(FakeSocket(['{}',json.dumps({'message':'constructed-base64'})]))
        callback = AsyncMock()
        with patch('backend.yahoo_stream.yf.AsyncWebSocket',return_value=client):
            await asyncio.wait_for(listen_for_updates('AAPL',callback),1)
        self.assertEqual(client.decoded,['constructed-base64'])
        callback.assert_awaited_once_with(dict(id='AAPL',price=123.45,time=1794234600000))
        self.assertTrue(client.closed and client.heartbeat_stopped)

    async def test_abnormal_close_and_cancellation_cleanup(self):
        for mode in ('failure','cancel'):
            with self.subTest(mode=mode):
                client = FakeYahoo(FakeSocket(failure=ConnectionError('TEST DATA close') if mode=='failure' else None,block=mode=='cancel'))
                with patch('backend.yahoo_stream.yf.AsyncWebSocket',return_value=client):
                    task=asyncio.create_task(listen_for_updates('AAPL',AsyncMock()))
                    if mode=='failure':
                        with self.assertRaises(ConnectionError): await asyncio.wait_for(task,1)
                    else:
                        await asyncio.sleep(.01)
                        task.cancel()
                        with self.assertRaises(asyncio.CancelledError): await task
                self.assertTrue(client.closed and client.heartbeat_stopped)

    async def test_supervisor_yields_after_clean_close(self):
        from backend.live_candles import CandleHub
        root=Path(__file__).parent/'data'/'check-runs'
        root.mkdir(parents=True,exist_ok=True)
        with tempfile.TemporaryDirectory(dir=root) as directory:
            hub=CandleHub(Path(directory)/'market.sqlite3')
            client=FakeYahoo(FakeSocket())
            with patch('backend.live_candles.market_status',return_value={'status':'open'}), \
                 patch('backend.yahoo_stream.yf.AsyncWebSocket',return_value=client):
                task=asyncio.create_task(hub._supervise('AAPL'))
                hub.tasks['AAPL']=task
                try:
                    await asyncio.wait_for(asyncio.sleep(.05),.5)
                    self.assertFalse(task.done())
                    self.assertEqual(hub.feed_status['AAPL'],'disconnected')
                    self.assertTrue(client.closed)
                finally:
                    task.cancel()
                    with suppress(asyncio.CancelledError): await task


async def prove_upstream_spin():
    """Bounded proof against the installed implementation; no infinite test process."""
    import yfinance as yf
    class SpinDetected(BaseException):
        pass
    class ClosedSocket:
        passes=0
        def __aiter__(self): return self
        async def __anext__(self):
            self.passes+=1
            if self.passes==1000: raise SpinDetected()
            raise StopAsyncIteration
        async def close(self): pass
    client=yf.AsyncWebSocket(verbose=False)
    client._ws=ClosedSocket()
    client._connect=AsyncMock()
    progress=[]
    asyncio.get_running_loop().call_soon(lambda:progress.append(True))
    try:
        try: await client.listen(AsyncMock())
        except SpinDetected:
            assert not progress,'listener unexpectedly yielded'
            print('REPRODUCED installed yfinance clean-close spin: 1000 exhausted iterations; scheduled loop callback never ran')
        else:
            raise AssertionError('Pinned dependency no longer reproduces; review workaround')
    finally:
        await client.close()
        if client._heartbeat_task:
            with suppress(asyncio.CancelledError): await client._heartbeat_task


if __name__=='__main__':
    if '--prove-upstream' in sys.argv:
        asyncio.run(prove_upstream_spin())
    else:
        unittest.main(verbosity=2)
