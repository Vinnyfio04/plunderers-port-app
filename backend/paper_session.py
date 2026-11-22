"""Stateless manual simulation. State is supplied by, and returned to, one page.

No database, file, server account cache or transaction log is written here.
"""
from datetime import datetime, timezone
import re

from backend.accounting import Position, apply_fill, dollars_to_cents

STARTING_CASH_CENTS = 10_000_000


def execute_trade(state, symbol, side, quantity, quote):
    if not isinstance(symbol, str) or not re.fullmatch(r'[A-Z0-9.^=-]{1,24}', symbol):
        raise ValueError('A valid ticker is required.')
    if not isinstance(state, dict) or not isinstance(state.get('positions'), dict):
        raise ValueError('Page account state is required.')
    cash = state.get('cash_cents')
    if type(cash) is not int or not 0 <= cash <= 10**14:
        raise ValueError('Cash must be nonnegative integer cents within the simulation limit.')
    if type(quantity) is not int or not 1 <= quantity <= 1_000_000:
        raise ValueError('Shares must be a positive whole number, at most 1,000,000.')
    positions = {}
    if len(state['positions']) > 100:
        raise ValueError('At most 100 ticker positions are supported.')
    for ticker, row in state['positions'].items():
        if not isinstance(row, dict):
            raise ValueError('Invalid position.')
        position = Position(**row)
        if position.cost_basis_cents is None or position.realized_pnl_cents is None:
            raise ValueError('Session positions require known cost basis.')
        positions[ticker] = dict(quantity=position.quantity, cost_basis_cents=position.cost_basis_cents,
                                realized_pnl_cents=position.realized_pnl_cents)
    if not quote or quote['symbol'] != symbol:
        raise ValueError('No available price for this ticker.')
    price_cents = dollars_to_cents(quote['price'])
    old = Position(**positions.get(symbol, {}))
    result = apply_fill(cash, old, side, quantity, price_cents)
    positions[symbol] = dict(quantity=result.position.quantity, cost_basis_cents=result.position.cost_basis_cents,
                             realized_pnl_cents=result.position.realized_pnl_cents)
    return dict(state=dict(cash_cents=result.cash_cents, positions=positions),
                fill=dict(symbol=symbol, side=side, quantity=quantity, price=price_cents / 100,
                          price_time=quote['timestamp'], source=quote['source'], price_status=quote['status'],
                          execution_time=datetime.now(timezone.utc).isoformat()))
