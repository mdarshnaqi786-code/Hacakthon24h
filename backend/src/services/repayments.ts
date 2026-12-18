type Payment = { amount: number; date: Date }

export const DEFAULT_BENCHMARK_APR_PERCENT = 12
export const DATASET_VERSION = 'smartlend-synthetic-inr-v1-10000'
export const MODEL_VERSION = 'smartlend-multiclass-v1'
export const RISK_CLASSES = ['Low', 'Medium', 'High'] as const
export type RiskClass = typeof RISK_CLASSES[number]

export const REPAYMENT_HISTORY_OPTIONS = ['Poor', 'Fair', 'Good', 'Excellent'] as const
export type RepaymentHistoryOption = typeof REPAYMENT_HISTORY_OPTIONS[number]

export const INCOME_STABILITY_OPTIONS = ['Irregular', 'Moderately Stable', 'Stable'] as const
export type IncomeStabilityOption = typeof INCOME_STABILITY_OPTIONS[number]

export const PREVIOUS_DEFAULT_OPTIONS = ['No', 'Yes'] as const
export type PreviousDefaultOption = typeof PREVIOUS_DEFAULT_OPTIONS[number]

export type DerivedFinancialMetrics = {
  estimatedNewEmiInr: number
  debtToIncomeRatio: number
  expenseToIncomeRatio: number
  loanToAnnualIncomeRatio: number
  savingsToLoanRatio: number
  benchmarkAprPercent: number
}

export function computeMonthlyEmi(principal: number, annualAprPercent: number, tenureMonths: number): number {
  const p = Math.max(0, principal)
  const n = Math.max(1, Math.round(tenureMonths))
  const r = Math.max(0, annualAprPercent) / 100 / 12
  if (r <= 0) return Math.round(p / n)
  const factor = (1 + r) ** n
  return Math.round((p * r * factor) / (factor - 1))
}

/**
 * Authoritative server-side calculation of the 5 derived financial features.
 * Uses a fixed pre-decision benchmark APR (never risk-priced post-decision APR)
 * and never accepts client-submitted ratios.
 */
export function computeFinancialRatios(input: {
  income: number
  expense: number
  debt: number
  savingsBalance?: number
  amount: number
  tenure: number
  benchmarkAprPercent?: number
}): DerivedFinancialMetrics {
  const income = Math.max(1, input.income)
  const expense = Math.max(0, input.expense)
  const debt = Math.max(0, input.debt)
  const savings = Math.max(0, input.savingsBalance ?? 0)
  const amount = Math.max(1, input.amount)
  const tenure = Math.max(1, input.tenure)
  const benchmarkAprPercent = input.benchmarkAprPercent ?? DEFAULT_BENCHMARK_APR_PERCENT

  const estimatedNewEmiInr = computeMonthlyEmi(amount, benchmarkAprPercent, tenure)
  return {
    estimatedNewEmiInr,
    debtToIncomeRatio: Number(((debt + estimatedNewEmiInr) / income).toFixed(4)),
    expenseToIncomeRatio: Number((expense / income).toFixed(4)),
    loanToAnnualIncomeRatio: Number((amount / (income * 12)).toFixed(4)),
    savingsToLoanRatio: Number((savings / amount).toFixed(4)),
    benchmarkAprPercent,
  }
}

function monthlyDue(start: Date, n: number) {
  const date = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + n, 1))
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()
  date.setUTCDate(Math.min(start.getUTCDate(), last))
  return date
}
export function repaymentSummary(start: Date, principal: number, tenure: number, outstanding: number, payments: Payment[], now = new Date()) {
  const paid = principal - outstanding
  const paidThisMonth = payments.filter(p => p.date.getUTCFullYear() === now.getUTCFullYear() && p.date.getUTCMonth() === now.getUTCMonth()).reduce((total, p) => total + p.amount, 0)
  const monthEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1))
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  const base = Math.floor(principal / tenure)
  const remainder = principal % tenure
  let cumulative = 0
  let byMonthEnd = 0
  let nextDueDate: Date | null = null
  let nextDueAmount = 0
  for (let i = 1; i <= tenure; i++) {
    const date = monthlyDue(start, i)
    cumulative += base + (i <= remainder ? 1 : 0)
    if (date < monthEnd) byMonthEnd = cumulative
    if (!nextDueDate && cumulative > paid) {
      nextDueDate = date
      nextDueAmount = cumulative - paid
    }
  }
  return {
    paidThisMonth, remainingThisMonth: Math.max(0, byMonthEnd - paid),
    nextDueDate, nextDueAmount, overdue: !!nextDueDate && nextDueDate < today,
  }
}

export function recommendLoan(f: { income: number; expense: number; debt: number; amount: number; tenure: number; benchmarkAprPercent?: number }) {
  const disposable = f.income - f.expense - f.debt
  const rate = (f.benchmarkAprPercent ?? DEFAULT_BENCHMARK_APR_PERCENT) / 100 / 12
  const tenure = Math.max(1, f.tenure)
  const factor = rate > 0 ? (1 - (1 + rate) ** -tenure) / rate : tenure
  const maxPayment = Math.max(0, Math.min(disposable * .36, f.income * .40 - f.debt))
  const suggested = Math.min(f.amount, Math.floor(maxPayment * factor / 1000) * 1000)
  return { disposable, maxPayment, suggested, installment: suggested / factor, requestedPayment: f.amount / factor }
}
