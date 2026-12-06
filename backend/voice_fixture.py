"""Constructed Strategy activity for hardware-free voice checks only."""
from contextlib import closing
from pathlib import Path
import argparse
import json
from backend.database import DEFAULT_DATABASE
from backend.decision_state import StrategyAccounts
from backend.accounting import Position, apply_fill


def seed(database):
    database=Path(database).resolve()
    if not database.is_relative_to((DEFAULT_DATABASE.parent/'smoke-runs').resolve()) or not database.exists():
        raise ValueError('Voice fixture requires an existing disposable smoke database.')
    accounts=StrategyAccounts(database)
    account=accounts.ensure()
    filled=apply_fill(10000000,Position(0,0,0),'buy',4,12000)
    with closing(accounts.connect()) as c,c:
        c.execute('UPDATE strategy_accounts SET cash_cents=? WHERE account_id=?',(filled.cash_cents,account['account_id']))
        c.execute('INSERT OR REPLACE INTO strategy_positions VALUES (?,?,?,?)',(account['account_id'],'AAPL',4,48000))
        after=accounts._snapshot(c)
        for minute,status in ((33,'filled'),(34,'skipped')):
            cutoff=f'2026-11-09T14:{minute}:00Z'
            outcome=dict(status=status,action='buy',blocking_reasons=['source_time_stale_or_future'] if status=='skipped' else [],
                account_before=account,account_after=after,explanation=dict(summary='Source receipt was stale; no additional trade.' if status=='skipped' else 'Constructed upward crossover filled four shares.',evidence=[]),
                analyst_status='not_run' if status=='skipped' else 'completed',reviewer_status='not_run' if status=='skipped' else 'completed',assessment_status='blocked' if status=='skipped' else 'passed',
                valuation=dict(equity_cents=10000000,realized_cents=0,unrealized_cents=0),data_kind='test',source='Constructed voice fixture',source_time=cutoff,
                fill=None if status=='skipped' else dict(quantity=4,price=120,side='buy',execution_time=cutoff,source='Constructed voice fixture'))
            c.execute('INSERT INTO strategy_bot_cycles VALUES (?,?,?,?,?,?,?,?,?,?,?)',(f'voice-{minute}',account['account_id'],'AAPL','1m',cutoff,'fixture',f'voice-{minute}','fixture','complete',json.dumps(outcome),cutoff))
    print('Constructed voice fixture: four shares at $120, cash $99,520, later stale-source skip. No real trades.')


if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--database',required=True);seed(parser.parse_args().database)
