"""Prepare isolated SQLite-backed Decision API browser evidence; never write production."""
import argparse
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
import sqlite3

from backend.database import DEFAULT_DATABASE, prepare_database
from backend.candle_store import epoch, session_bounds, stamp
from backend.market_store import MarketRecorder
from backend.yahoo_history import save_bars


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--database', type=Path, required=True)
    parser.add_argument('--recorded', action='store_true')
    args = parser.parse_args()
    target = args.database.resolve()
    allowed = (DEFAULT_DATABASE.parent / 'smoke-runs').resolve()
    if not target.is_relative_to(allowed) or target.exists():
        raise ValueError('Fixture must be a new database inside backend/data/smoke-runs.')
    target.parent.mkdir(parents=True, exist_ok=True)
    if args.recorded:
        with closing(sqlite3.connect(DEFAULT_DATABASE.resolve().as_uri()+'?mode=ro', uri=True)) as source:
            with closing(sqlite3.connect(target)) as destination:
                source.backup(destination)
                assert destination.execute('PRAGMA integrity_check').fetchone()[0] == 'ok'
        prepare_database(target)
        print('Copied recorded project SQLite history with the read-only backup API; production unchanged.')
        return
    candles = []
    for day in range(9,14):
        opening, closing_time = session_bounds(f'2026-11-{day:02d}')
        candles.extend(dict(timestamp=stamp(t),open=10.0,high=13.0,low=8.0,
            close=9.0 if i%2 else 12.0,volume=100) for i,t in enumerate(range(opening,closing_time,60)))
    received = datetime(2026,11,13,21,0,1,tzinfo=timezone.utc)
    save_bars(target,'AAPL',candles,received)
    with MarketRecorder(target) as recorder:
        recorder.record_message(dict(id='AAPL',time=epoch('2026-11-13T20:59:50Z'),price=9.0,
            day_volume=1000,test_data=True,test_data_label='TEST DATA — SQLite Decision regression'),received)
    print('Seeded 1,950 constructed bars as SQLite REAL; CSV history is disabled.')


if __name__ == '__main__':
    main()
