import assert from 'node:assert/strict'
import { test } from 'node:test'
import { recommendLoan, repaymentSummary } from '../src/services/repayments.js'

test('monthly installments stay anchored at month end and apply partial payments to oldest dues', () => {
  const start = new Date('2024-01-31T18:00:00Z')
  const now = new Date('2024-03-01T17:00:00Z')
  const result = repaymentSummary(start, 1200, 3, 1100, [{ amount: 100, date: now }], now)
  assert.equal(result.nextDueDate?.toISOString(), '2024-02-29T00:00:00.000Z')
  assert.equal(result.overdue, true)
  assert.equal(result.nextDueAmount, 300)
  assert.equal(result.remainingThisMonth, 700)
  assert.equal(result.paidThisMonth, 100)
  const covered = repaymentSummary(start, 1200, 3, 400, [{ amount: 800, date: now }], now)
  assert.equal(covered.remainingThisMonth, 0)
  assert.equal(covered.nextDueDate?.toISOString(), '2024-04-30T00:00:00.000Z')
})

test('affordability drops to zero when expenses or current debt exhaust the budget', () => {
  const loan = { income: 52000, expense: 27000, debt: 7500, amount: 100000, tenure: 12 }
  assert.equal(recommendLoan(loan).suggested, 70000)
  assert.equal(recommendLoan({ ...loan, expense: 50000 }).suggested, 0)
  assert.equal(recommendLoan({ ...loan, debt: 20801 }).suggested, 0)
})
