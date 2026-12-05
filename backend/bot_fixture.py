"""Constructed paper-bot browser data. Never accepts a production destination."""
import argparse
from datetime import datetime, timedelta, timezone
from pathlib import Path
from backend.database import DEFAULT_DATABASE
from backend.market_store import MarketRecorder
from backend.yahoo_history import save_bars


def seed(target):
    target=target.resolve()
    allowed=(DEFAULT_DATABASE.parent/'smoke-runs').resolve()
    if not target.is_relative_to(allowed) or target.exists():
        raise ValueError('Bot fixture requires a new database inside smoke-runs.')
    opening=datetime(2026,11,9,14,30,tzinfo=timezone.utc)
    bars=[dict(timestamp=(opening+timedelta(minutes=i)).isoformat(),open=100,high=100,low=100,close=100,volume=100) for i in range(220)]
    receipt=datetime(2026,11,9,18,10,6,tzinfo=timezone.utc)
    save_bars(target,'AAPL',bars,receipt)
    with MarketRecorder(target) as recorder:
        recorder.record_message(dict(id='AAPL',time=int((receipt-timedelta(seconds=1)).timestamp()*1000),price=100,
            day_volume=1000,test_data=True,test_data_label='TEST DATA — paper bot browser fixture'),receipt)
    print('Seeded 220 constructed completed bars plus a forming source receipt; isolated paper bot fixture.')


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--database',type=Path,required=True)
    seed(parser.parse_args().database)
