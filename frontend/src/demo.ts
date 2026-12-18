export const features = [
  { name: 'RevolvingUtilizationOfUnsecuredLines', label: 'Revolving credit utilization', unit: '%', note: 'Unsecured revolving balance divided by total credit limits.' },
  { name: 'NumberOfTime30-59DaysPastDueNotWorse', label: '30–59 days past due', unit: '', note: 'Count of 30–59 day delinquencies in the previous two years.' },
  { name: 'DebtRatio', label: 'Debt ratio', unit: '%', note: 'Monthly debt payments, alimony and living costs divided by gross income.' },
  { name: 'MonthlyIncome', label: 'Monthly income', unit: '', note: 'Gross monthly income. The demo budget uses synthetic INR amounts.' },
  { name: 'NumberOfTimes90DaysLate', label: '90+ days past due', unit: '', note: 'Count of delinquencies of 90 days or more in the previous two years.' },
  { name: 'NumberOfTime60-89DaysPastDueNotWorse', label: '60–89 days past due', unit: '', note: 'Count of 60–89 day delinquencies in the previous two years.' },
  { name: 'NumberOfOpenCreditLinesAndLoans', label: 'Open credit lines and loans', unit: '', note: 'Count of open installment loans and credit lines.' },
  { name: 'NumberRealEstateLoansOrLines', label: 'Real estate loans or lines', unit: '', note: 'Count of mortgages and real estate credit lines.' },
] as const

export const scenarios = {
  Low: { probability: 6.2, values: [19, 0, 31, 72000, 0, 0, 5, 1], effects: [0.3, -4.1, 0.4, -2.2, -2, -0.7, 0.4, 0.1] },
  Medium: { probability: 18.4, values: [72, 1, 52, 52000, 0, 0, 7, 0], effects: [5.4, 3.6, 2.8, -2.4, -2.1, -1.2, 0.6, -0.3] },
  High: { probability: 36.7, values: [94, 3, 78, 34000, 1, 2, 11, 2], effects: [7.8, 4.6, 4, -0.6, 4.1, 2.9, 1.5, 0.4] },
}
export type Risk = keyof typeof scenarios
export type Role = 'Borrower' | 'Lender' | 'Admin' | 'Auditor'
export type Status = 'Pending' | 'Approved' | 'Rejected'
export const dateAt = (days = 0) => new Date(Date.now() + days * 86400000).toISOString()
export const dateLabel = (d: string) => new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(new Date(d))
export const stamp = (d: string) => new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(d))
export const money = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`
export type Form = { name: string; email: string; occupation: string; employment: string; income: number; expense: number; debt: number; history: string; stability: string; amount: number; tenure: number; purpose: string }
export const sample: Form = { name: 'Aarav Sharma', email: 'aarav@example.test', occupation: 'Technology', employment: 'Salaried', income: 52000, expense: 27000, debt: 7500, history: 'One 30–59 day late payment', stability: 'Stable', amount: 100000, tenure: 12, purpose: 'Personal expenses' }
export type RiskExplanation = {
  feature: string
  label: string
  value: number
  effect_pp: number
  importance: number
  direction: 'increases_risk' | 'decreases_risk' | 'neutral'
}
export type RiskAssessment = {
  status: 'Pending' | 'Completed' | 'Failed'
  risk?: Risk | null
  probability?: number | null
  probabilityPercent?: number | null
  prediction?: number | null
  model?: string | null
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
export type Application = Form & { id: string; date: string; status: Status; risk?: Risk; riskAssessment?: RiskAssessment; blockchain?: LoanBlockchainInfo; verified: boolean; docs: string[]; reason?: string; approved: number; disbursed: number; outstanding: number; repayments: { amount: number; date: string; transactionHash?: string | null; blockNumber?: number | null }[]; recommendation?: ReturnType<typeof affordability>; schedule?: { paidThisMonth: number; remainingThisMonth: number; nextDueDate: string | null; nextDueAmount: number; overdue: boolean } | null }
export const initialApps: Application[] = [
  { ...sample, id: 'SL-1042', date: dateAt(), risk: 'Medium', status: 'Pending', verified: true, docs: ['Demo income proof.pdf'], approved: 0, disbursed: 0, outstanding: 0, repayments: [] },
  { ...sample, id: 'SL-1038', date: dateAt(-14), risk: 'Low', name: 'Aarav Sharma', amount: 45000, status: 'Approved', verified: true, docs: [], approved: 45000, disbursed: 45000, outstanding: 35000, repayments: [{ amount: 10000, date: dateAt(-2) }] },
  { ...sample, id: 'SL-1031', date: dateAt(-22), risk: 'High', name: 'Meera Patel', email: 'meera@example.test', income: 34000, expense: 22000, debt: 9200, amount: 80000, status: 'Rejected', verified: true, docs: [], approved: 0, disbursed: 0, outstanding: 0, repayments: [], reason: 'Demo review: requested payment exceeds the sample budget.' },
]
export function affordability(f: Form & { recommendation?: { disposable: number; maxPayment: number; suggested: number; installment: number; requestedPayment: number } }) {
  if (f.recommendation) return f.recommendation
  const r = .12 / 12
  const disposable = f.income - f.expense - f.debt
  const factor = (1 - (1 + r) ** -Math.max(f.tenure, 1)) / r
  const maxPayment = Math.max(0, Math.min(disposable * .36, f.income * .40 - f.debt))
  const suggested = Math.min(f.amount, Math.floor(maxPayment * factor / 1000) * 1000)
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
