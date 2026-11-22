// Deliberately page memory only. Never restore or serialize this account to storage.
export const STARTING_CASH_CENTS = 10_000_000
export function newPaperSession() {
  return { cash_cents: STARTING_CASH_CENTS, positions: {}, transactions: [] }
}

export function selectedAccount(session, symbol) {
  const position = session.positions[symbol]
  const shares = position?.quantity ?? 0
  return { cash_cents: session.cash_cents, cash: session.cash_cents / 100, shares,
    average_cost: shares ? position.cost_basis_cents / (shares * 100) : null }
}
