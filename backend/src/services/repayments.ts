type Payment = { amount: number; date: Date }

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

export function recommendLoan(f: { income: number; expense: number; debt: number; amount: number; tenure: number }) {
  const disposable = f.income - f.expense - f.debt
  const rate = .01
  const factor = (1 - (1 + rate) ** -f.tenure) / rate
  const maxPayment = Math.max(0, Math.min(disposable * .36, f.income * .40 - f.debt))
  const suggested = Math.min(f.amount, Math.floor(maxPayment * factor / 1000) * 1000)
  return { disposable, maxPayment, suggested, installment: suggested / factor, requestedPayment: f.amount / factor }
}
