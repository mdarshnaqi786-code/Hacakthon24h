export const RISK_CLASSES = ['Low', 'Medium', 'High'] as const
export type Risk = typeof RISK_CLASSES[number]

export const REPAYMENT_HISTORY_OPTIONS = ['Poor', 'Fair', 'Good', 'Excellent'] as const
export type RepaymentHistoryOption = typeof REPAYMENT_HISTORY_OPTIONS[number]

export const INCOME_STABILITY_OPTIONS = ['Irregular', 'Moderately Stable', 'Stable'] as const
export type IncomeStabilityOption = typeof INCOME_STABILITY_OPTIONS[number]

export const PREVIOUS_DEFAULT_OPTIONS = ['No', 'Yes'] as const
export type PreviousDefaultOption = typeof PREVIOUS_DEFAULT_OPTIONS[number]

export const DEFAULT_BENCHMARK_APR_PERCENT = 12
export const DATASET_VERSION = 'smartlend-synthetic-inr-v1-10000'
export const MODEL_VERSION = 'smartlend-multiclass-v1'
export const SYNTHETIC_DISCLAIMER =
  'Trained on synthetic Indian loan data for prototype decision support only. Not independently validated for real-world lending decisions.'

export type FeatureMeta = {
  name: string
  label: string
  group: 'raw' | 'derived'
  kind: 'currency' | 'number' | 'ratio' | 'months' | 'category'
  note: string
}

export const features: readonly FeatureMeta[] = [
  // 12 raw pre-decision features
  { name: 'monthly_income_inr', label: 'Monthly income', group: 'raw', kind: 'currency', note: 'Gross monthly income in INR.' },
  { name: 'monthly_expenses_inr', label: 'Monthly expenses', group: 'raw', kind: 'currency', note: 'Recurring household and living expenses in INR.' },
  { name: 'existing_monthly_emi_inr', label: 'Existing monthly EMI', group: 'raw', kind: 'currency', note: 'Current monthly debt obligations in INR.' },
  { name: 'existing_loan_count', label: 'Existing loan count', group: 'raw', kind: 'number', note: 'Number of active loans reported by the applicant.' },
  { name: 'repayment_history', label: 'Repayment history', group: 'raw', kind: 'category', note: 'Self-reported/observed history tier: Poor, Fair, Good, or Excellent.' },
  { name: 'late_payments_last_12_months', label: 'Late payments (12m)', group: 'raw', kind: 'number', note: 'Count of missed or late payments in the last 12 months.' },
  { name: 'previous_default', label: 'Previous default', group: 'raw', kind: 'category', note: 'Whether a prior default occurred (No / Yes).' },
  { name: 'income_stability', label: 'Income stability', group: 'raw', kind: 'category', note: 'Stability tier: Irregular, Moderately Stable, or Stable.' },
  { name: 'employment_duration_months', label: 'Employment duration', group: 'raw', kind: 'months', note: 'Continuous months in current employment or business.' },
  { name: 'savings_balance_inr', label: 'Savings balance', group: 'raw', kind: 'currency', note: 'Liquid savings balance available in INR.' },
  { name: 'requested_loan_amount_inr', label: 'Requested loan amount', group: 'raw', kind: 'currency', note: 'Principal amount requested by the borrower in INR.' },
  { name: 'loan_tenure_months', label: 'Loan tenure', group: 'raw', kind: 'months', note: 'Requested repayment term in months.' },
  // 5 server-computed derived financial ratios
  { name: 'estimated_new_emi_inr', label: 'Estimated new EMI', group: 'derived', kind: 'currency', note: `Server-computed reducing-balance EMI at fixed ${DEFAULT_BENCHMARK_APR_PERCENT}% benchmark APR.` },
  { name: 'debt_to_income_ratio', label: 'Debt-to-income ratio', group: 'derived', kind: 'ratio', note: 'Server-computed (existing EMI + estimated new EMI) / monthly income.' },
  { name: 'expense_to_income_ratio', label: 'Expense-to-income ratio', group: 'derived', kind: 'ratio', note: 'Server-computed monthly expenses / monthly income.' },
  { name: 'loan_to_annual_income_ratio', label: 'Loan-to-annual-income ratio', group: 'derived', kind: 'ratio', note: 'Server-computed requested loan / (monthly income × 12).' },
  { name: 'savings_to_loan_ratio', label: 'Savings-to-loan ratio', group: 'derived', kind: 'ratio', note: 'Server-computed savings balance / requested loan amount.' },
] as const

export type DerivedFinancialMetrics = {
  estimatedNewEmiInr: number
  debtToIncomeRatio: number
  expenseToIncomeRatio: number
  loanToAnnualIncomeRatio: number
  savingsToLoanRatio: number
  benchmarkAprPercent: number
}

export type ClassProbabilities = { Low: number; Medium: number; High: number }

export function computeMonthlyEmi(principal: number, tenureMonths: number, annualAprPercent = DEFAULT_BENCHMARK_APR_PERCENT): number {
  const safePrincipal = Math.max(0, principal)
  const safeTenure = Math.max(1, tenureMonths)
  const monthlyRate = annualAprPercent / 12 / 100
  if (monthlyRate <= 0) return safePrincipal / safeTenure
  const factor = (1 + monthlyRate) ** safeTenure
  return (safePrincipal * monthlyRate * factor) / (factor - 1)
}

/**
 * Preview-only helper for UI display in forms and Demo Mode.
 * The backend always recomputes these 5 derived ratios authoritatively and never trusts client submissions.
 */
export function computePreviewRatios(input: {
  income: number
  expense: number
  debt: number
  savingsBalance: number
  amount: number
  tenure: number
  benchmarkAprPercent?: number
}): DerivedFinancialMetrics {
  const apr = input.benchmarkAprPercent ?? DEFAULT_BENCHMARK_APR_PERCENT
  const emi = computeMonthlyEmi(input.amount, input.tenure, apr)
  const income = Math.max(1, input.income)
  const amount = Math.max(1, input.amount)
  return {
    estimatedNewEmiInr: Math.round(emi),
    debtToIncomeRatio: Number(((input.debt + emi) / income).toFixed(4)),
    expenseToIncomeRatio: Number((input.expense / income).toFixed(4)),
    loanToAnnualIncomeRatio: Number((input.amount / (income * 12)).toFixed(4)),
    savingsToLoanRatio: Number((input.savingsBalance / amount).toFixed(4)),
    benchmarkAprPercent: apr,
  }
}

export function formatFeatureValue(meta: FeatureMeta, value: number | string): string {
  if (typeof value === 'string') return value
  if (meta.kind === 'currency') return money(value)
  if (meta.kind === 'ratio') return value.toFixed(3)
  if (meta.kind === 'months') return `${Math.round(value)} mo`
  return String(value)
}

// Clearly illustrative Demo Mode examples (NOT real model outputs or evaluation metrics).
export const scenarios: Record<
  Risk,
  {
    classProbabilities: ClassProbabilities
    highRiskPercent: number
    values: Record<string, number | string>
    effects: Record<string, number>
  }
> = {
  Low: {
    classProbabilities: { Low: 0.72, Medium: 0.22, High: 0.06 },
    highRiskPercent: 6.0,
    values: {
      monthly_income_inr: 78000,
      monthly_expenses_inr: 28000,
      existing_monthly_emi_inr: 5000,
      existing_loan_count: 1,
      repayment_history: 'Excellent',
      late_payments_last_12_months: 0,
      previous_default: 'No',
      income_stability: 'Stable',
      employment_duration_months: 48,
      savings_balance_inr: 185000,
      requested_loan_amount_inr: 120000,
      loan_tenure_months: 24,
      estimated_new_emi_inr: 5649,
      debt_to_income_ratio: 0.137,
      expense_to_income_ratio: 0.359,
      loan_to_annual_income_ratio: 0.128,
      savings_to_loan_ratio: 1.542,
    },
    effects: {
      loan_to_annual_income_ratio: -8.5,
      debt_to_income_ratio: -6.2,
      late_payments_last_12_months: -5.0,
      repayment_history: -4.1,
      savings_to_loan_ratio: -3.2,
      previous_default: -2.0,
      income_stability: -1.6,
      loan_tenure_months: -1.2,
      monthly_income_inr: -1.1,
      savings_balance_inr: -0.9,
      existing_monthly_emi_inr: -0.7,
      expense_to_income_ratio: -0.5,
      estimated_new_emi_inr: -0.4,
      requested_loan_amount_inr: -0.3,
      employment_duration_months: -0.3,
      monthly_expenses_inr: -0.2,
      existing_loan_count: 0.1,
    },
  },
  Medium: {
    classProbabilities: { Low: 0.21, Medium: 0.54, High: 0.25 },
    highRiskPercent: 25.0,
    values: {
      monthly_income_inr: 52000,
      monthly_expenses_inr: 27000,
      existing_monthly_emi_inr: 7500,
      existing_loan_count: 2,
      repayment_history: 'Fair',
      late_payments_last_12_months: 1,
      previous_default: 'No',
      income_stability: 'Moderately Stable',
      employment_duration_months: 24,
      savings_balance_inr: 45000,
      requested_loan_amount_inr: 220000,
      loan_tenure_months: 24,
      estimated_new_emi_inr: 10356,
      debt_to_income_ratio: 0.343,
      expense_to_income_ratio: 0.519,
      loan_to_annual_income_ratio: 0.353,
      savings_to_loan_ratio: 0.205,
    },
    effects: {
      loan_to_annual_income_ratio: 3.1,
      debt_to_income_ratio: 2.6,
      late_payments_last_12_months: 2.2,
      repayment_history: 1.9,
      savings_to_loan_ratio: 1.4,
      expense_to_income_ratio: 0.9,
      income_stability: 0.7,
      previous_default: -2.4,
      monthly_income_inr: -1.1,
      employment_duration_months: -0.4,
      loan_tenure_months: -0.5,
      estimated_new_emi_inr: 0.6,
      requested_loan_amount_inr: 0.8,
      existing_monthly_emi_inr: 0.5,
      savings_balance_inr: 0.3,
      monthly_expenses_inr: 0.4,
      existing_loan_count: 0.2,
    },
  },
  High: {
    classProbabilities: { Low: 0.04, Medium: 0.17, High: 0.79 },
    highRiskPercent: 79.0,
    values: {
      monthly_income_inr: 34000,
      monthly_expenses_inr: 22000,
      existing_monthly_emi_inr: 11500,
      existing_loan_count: 4,
      repayment_history: 'Poor',
      late_payments_last_12_months: 4,
      previous_default: 'Yes',
      income_stability: 'Irregular',
      employment_duration_months: 9,
      savings_balance_inr: 8000,
      requested_loan_amount_inr: 320000,
      loan_tenure_months: 12,
      estimated_new_emi_inr: 28432,
      debt_to_income_ratio: 1.174,
      expense_to_income_ratio: 0.647,
      loan_to_annual_income_ratio: 0.784,
      savings_to_loan_ratio: 0.025,
    },
    effects: {
      debt_to_income_ratio: 12.4,
      loan_to_annual_income_ratio: 10.2,
      late_payments_last_12_months: 8.6,
      previous_default: 6.4,
      repayment_history: 5.8,
      estimated_new_emi_inr: 4.5,
      savings_to_loan_ratio: 4.1,
      income_stability: 2.9,
      requested_loan_amount_inr: 2.6,
      loan_tenure_months: 2.1,
      expense_to_income_ratio: 1.8,
      existing_monthly_emi_inr: 1.5,
      savings_balance_inr: 1.1,
      monthly_income_inr: 0.9,
      employment_duration_months: 0.6,
      monthly_expenses_inr: 0.4,
      existing_loan_count: 0.3,
    },
  },
}

export type Role = 'Borrower' | 'Lender' | 'Admin' | 'Auditor'
export type Status = 'Pending' | 'Approved' | 'Rejected'
export const dateAt = (days = 0) => new Date(Date.now() + days * 86400000).toISOString()
export const dateLabel = (d: string) => new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(new Date(d))
export const stamp = (d: string) => new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(d))
export const money = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`

export type Form = {
  name: string
  email: string
  occupation: string
  employment: string
  income: number
  expense: number
  debt: number
  existingLoanCount: number
  history: string
  latePaymentsLast12Months: number
  previousDefault: PreviousDefaultOption
  stability: string
  employmentDurationMonths: number
  savingsBalance: number
  amount: number
  tenure: number
  purpose: string
}

export const sample: Form = {
  name: 'Aarav Sharma',
  email: 'aarav@example.test',
  occupation: 'Technology',
  employment: 'Salaried',
  income: 52000,
  expense: 27000,
  debt: 7500,
  existingLoanCount: 2,
  history: 'Fair',
  latePaymentsLast12Months: 1,
  previousDefault: 'No',
  stability: 'Moderately Stable',
  employmentDurationMonths: 24,
  savingsBalance: 45000,
  amount: 100000,
  tenure: 12,
  purpose: 'Personal expenses',
}

export type RiskExplanation = {
  feature: string
  label: string
  value: number | string
  effect_pp: number
  importance: number
  direction: 'increases_risk' | 'decreases_risk' | 'neutral'
}

export type RiskAssessment = {
  status: 'Pending' | 'Completed' | 'Failed'
  risk?: Risk | null
  predictedClass?: number | null
  classOrder?: Risk[]
  classProbabilities?: ClassProbabilities | null
  confidence?: number | null
  highRiskProbability?: number | null
  probability?: number | null
  probabilityPercent?: number | null
  prediction?: number | null
  model?: string | null
  modelVersion?: string | null
  datasetVersion?: string | null
  derivedMetrics?: DerivedFinancialMetrics | null
  explanations: RiskExplanation[]
  note?: string | null
  error?: string | null
  assessedAt?: string | null
}

export type OnChainStatus = 'NotRegistered' | 'Registered' | 'Approved' | 'Rejected' | 'Disbursed' | 'Repaid'
export type BlockchainTx = { action: string; transactionHash: string; blockNumber: number; amount: number; actor?: string | null; timestamp: string }
export type LoanBlockchainInfo = {
  contractAddress?: string | null
  transactionHash?: string | null
  chainId?: number | null
  blockNumber?: number | null
  networkName?: string | null
  borrowerAddress?: string | null
  onChainStatus: OnChainStatus
  amountRepaid: number
  syncStatus: 'NotSynced' | 'Synced' | 'Failed'
  syncError?: string | null
  transactions: BlockchainTx[]
}

export type Application = Form & {
  id: string
  date: string
  status: Status
  risk?: Risk
  riskAssessment?: RiskAssessment
  benchmarkAprPercent?: number
  derivedMetrics?: DerivedFinancialMetrics | null
  blockchain?: LoanBlockchainInfo
  verified: boolean
  docs: string[]
  documentIds?: string[]
  assignedLenderId?: string | null
  reason?: string
  approved: number
  disbursed: number
  outstanding: number
  repayments: { amount: number; date: string; transactionHash?: string | null; blockNumber?: number | null }[]
  recommendation?: ReturnType<typeof affordability>
  schedule?: { paidThisMonth: number; remainingThisMonth: number; nextDueDate: string | null; nextDueAmount: number; overdue: boolean } | null
}

export const initialApps: Application[] = [
  {
    ...sample,
    id: 'SL-1042',
    date: dateAt(),
    risk: 'Medium',
    status: 'Pending',
    verified: true,
    docs: ['Demo Bank Statement.pdf'],
    approved: 0,
    disbursed: 0,
    outstanding: 0,
    repayments: [],
    derivedMetrics: computePreviewRatios(sample),
  },
  {
    ...sample,
    id: 'SL-1038',
    date: dateAt(-14),
    risk: 'Low',
    name: 'Aarav Sharma',
    income: 78000,
    expense: 28000,
    debt: 5000,
    existingLoanCount: 1,
    history: 'Excellent',
    latePaymentsLast12Months: 0,
    stability: 'Stable',
    employmentDurationMonths: 48,
    savingsBalance: 185000,
    amount: 45000,
    status: 'Approved',
    verified: true,
    docs: [],
    approved: 45000,
    disbursed: 45000,
    outstanding: 35000,
    repayments: [{ amount: 10000, date: dateAt(-2) }],
  },
  {
    ...sample,
    id: 'SL-1031',
    date: dateAt(-22),
    risk: 'High',
    name: 'Meera Patel',
    email: 'meera@example.test',
    income: 34000,
    expense: 22000,
    debt: 11500,
    existingLoanCount: 4,
    history: 'Poor',
    latePaymentsLast12Months: 4,
    previousDefault: 'Yes',
    stability: 'Irregular',
    employmentDurationMonths: 9,
    savingsBalance: 8000,
    amount: 80000,
    status: 'Rejected',
    verified: true,
    docs: [],
    approved: 0,
    disbursed: 0,
    outstanding: 0,
    repayments: [],
    reason: 'Demo review: requested payment exceeds the sample budget.',
  },
]

export function affordability(f: Form & { recommendation?: { disposable: number; maxPayment: number; suggested: number; installment: number; requestedPayment: number } }) {
  if (f.recommendation) return f.recommendation
  const r = (DEFAULT_BENCHMARK_APR_PERCENT / 100) / 12
  const disposable = f.income - f.expense - f.debt
  const factor = (1 - (1 + r) ** -Math.max(f.tenure, 1)) / r
  const maxPayment = Math.max(0, Math.min(disposable * 0.36, f.income * 0.40 - f.debt))
  const suggested = Math.min(f.amount, Math.floor((maxPayment * factor) / 1000) * 1000)
  return { disposable, suggested, installment: suggested / factor, requestedPayment: f.amount / factor, maxPayment }
}

export function demoHash(str: string) {
  let n = 2166136261
  for (const c of str) n = Math.imul(n ^ c.charCodeAt(0), 16777619)
  return '0x' + (n >>> 0).toString(16).padStart(8, '0')
}
export type Event = { id: number; loan: string; action: string; date: string; prev: string; hash: string; ok: boolean }
export function addEvent(events: Event[], loan: string, action: string, ok = true): Event[] {
  const id = (events.at(-1)?.id ?? 1240) + 1
  const prev = events.at(-1)?.hash ?? '0x00000000'
  const date = dateAt()
  return [...events, { id, loan, action, date, prev, hash: demoHash(`${id}|${loan}|${action}|${date}|${prev}|${ok}`), ok }]
}
export const initialEvents = [['SL-1038', 'Lender approval'], ['SL-1038', 'Simulated disbursement'], ['SL-1038', 'Repayment updated'], ['SL-1042', 'Application submitted']].reduce<Event[]>((list, [loan, action]) => addEvent(list, loan, action), [])
export function integrity(events: Event[], index: number) {
  const { id, loan, action, date, prev, hash, ok } = events[index]
  const computed = demoHash(`${id}|${loan}|${action}|${date}|${prev}|${ok}`)
  return { computed, valid: computed === hash && prev === (events[index - 1]?.hash ?? '0x00000000') }
}
