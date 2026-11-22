import test from 'node:test'
import assert from 'node:assert/strict'
import { newPaperSession, selectedAccount } from '../frontend/src/paperSession.js'

test('each page gets an independent $100,000 account and ticker-specific holdings', () => {
  const first = newPaperSession()
  first.cash_cents -= 10000
  first.positions.AAPL = { quantity: 1, cost_basis_cents: 10000 }
  first.transactions.push({ side: 'buy' })
  assert.deepEqual(newPaperSession(), { cash_cents: 10000000, positions: {}, transactions: [] })
  assert.equal(selectedAccount(first, 'AAPL').average_cost, 100)
  assert.equal(selectedAccount(first, 'MSFT').shares, 0)
  assert.equal(selectedAccount(first, 'MSFT').cash, 99900)
})
