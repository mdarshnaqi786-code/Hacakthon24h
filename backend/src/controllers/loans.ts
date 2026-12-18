import type { Request, Response } from 'express'
import { z } from 'zod'
import type { Config } from '../config/env.js'
import { account } from '../middleware/security.js'
import { Loan } from '../models/index.js'
import { createAiClient } from '../services/aiClient.js'
import { recommendLoan, repaymentSummary } from '../services/repayments.js'
import { ApiError, notFound } from '../utils/errors.js'
import { applicationInput, decisionInput, listInput, objectId } from '../validators/index.js'

function view(loan: InstanceType<typeof Loan>, summary = false) {
  const assessment = loan.riskAssessment
  const risk = assessment?.status === 'Completed' ? assessment.risk : undefined
  const base = {
    id: loan.id,
    status: loan.status,
    date: loan.createdAt,
    amount: loan.amount,
    tenure: loan.tenure,
    approved: loan.approved,
    decidedAt: loan.decidedAt ?? null,
    ...(risk ? { risk } : {}),
  }

  return summary ? base : {
    ...base,
    name: loan.name,
    email: loan.email,
    occupation: loan.occupation,
    employment: loan.employment,
    income: loan.income,
    expense: loan.expense,
    debt: loan.debt,
    history: loan.history,
    stability: loan.stability,
    purpose: loan.purpose,
    reason: loan.reason ?? null,
    recommendation: recommendLoan(loan),
    riskAssessment: assessment
      ? {
          status: assessment.status,
          risk: assessment.risk ?? null,
          probability: assessment.probability ?? null,
          probabilityPercent: assessment.probabilityPercent ?? null,
          prediction: assessment.prediction ?? null,
          model: assessment.model ?? null,
          explanations: assessment.explanations ?? [],
          note: assessment.note ?? null,
          error: assessment.error ?? null,
          assessedAt: assessment.assessedAt ?? null,
        }
      : { status: 'Pending', explanations: [] },
    disbursed: loan.disbursedAt ? loan.approved : 0,
    outstanding: loan.outstanding,
    repayments: loan.repayments.map(p => ({ amount: p.amount, date: p.date })),
    schedule: loan.disbursedAt
      ? repaymentSummary(loan.disbursedAt, loan.approved, loan.tenure, loan.outstanding, loan.repayments)
      : null,
  }
}

export function createLoanController(config: Config) {
  const ai = createAiClient(config)

  async function submitLoan(req: Request, res: Response) {
    const user = account(req)
    const input = applicationInput.parse(req.body)
    const riskAssessment = await ai.assessLoan(input)
    const loan = await Loan.create({
      ...input,
      borrower: user._id,
      name: user.name,
      email: user.email,
      riskAssessment,
    })
    res.status(201).json({ loan: view(loan) })
  }

  async function assessLoan(req: Request, res: Response) {
    const user = account(req)
    const id = objectId.parse(req.params.id)
    const loan = await Loan.findOne({ _id: id, ...(user.role === 'Borrower' ? { borrower: user._id } : {}) })
    if (!loan) throw notFound()

    const riskAssessment = await ai.assessLoan({
      income: loan.income,
      expense: loan.expense,
      debt: loan.debt,
      history: loan.history,
      stability: loan.stability,
      amount: loan.amount,
      tenure: loan.tenure,
      purpose: loan.purpose,
    })

    const updated = await Loan.findByIdAndUpdate(
      loan._id,
      { $set: { riskAssessment } },
      { returnDocument: 'after' },
    )
    if (!updated) throw notFound()
    res.json({ loan: view(updated) })
  }

  async function listLoans(req: Request, res: Response) {
    const user = account(req)
    const { status, limit = 25, before } = listInput.parse(req.query)
    const filter = {
      ...(user.role === 'Borrower' ? { borrower: user._id } : {}),
      ...(status ? { status } : {}),
      ...(before ? { _id: { $lt: before } } : {}),
    }
    const rows = await Loan.find(filter).sort({ _id: -1 }).limit(limit + 1)
    const loans = rows.slice(0, limit)
    res.json({
      loans: loans.map(loan => view(loan, user.role === 'Auditor')),
      nextBefore: rows.length > limit ? loans.at(-1)!.id : null,
    })
  }

  async function getLoan(req: Request, res: Response) {
    const user = account(req)
    const id = objectId.parse(req.params.id)
    const loan = await Loan.findOne({ _id: id, ...(user.role === 'Borrower' ? { borrower: user._id } : {}) })
    if (!loan) throw notFound()
    res.json({ loan: view(loan, user.role === 'Auditor') })
  }

  async function decideLoan(req: Request, res: Response) {
    const user = account(req)
    const id = objectId.parse(req.params.id)
    const input = decisionInput.parse(req.body)
    const pending = await Loan.findById(id)
    if (!pending) throw notFound()
    // The predicate prevents simultaneous reviewers from overwriting the first decision.
    const loan = await Loan.findOneAndUpdate(
      { _id: id, status: 'Pending' },
      { $set: { ...input, decidedBy: user._id, decidedAt: new Date(), approved: input.status === 'Approved' ? pending.amount : 0 } },
      { returnDocument: 'after', runValidators: true },
    )
    if (!loan) throw new ApiError(409, 'ALREADY_DECIDED', 'Only pending applications can be decided.')
    res.json({ loan: view(loan) })
  }

  async function disburseLoan(req: Request, res: Response) {
    const id = objectId.parse(req.params.id)
    const current = await Loan.findById(id)
    if (!current) throw notFound()
    const loan = await Loan.findOneAndUpdate(
      { _id: id, status: 'Approved', approved: { $gt: 0 }, disbursedAt: { $exists: false } },
      { $set: { disbursedAt: new Date(), outstanding: current.approved } },
      { returnDocument: 'after' },
    )
    if (!loan) throw new ApiError(409, 'CANNOT_DISBURSE', 'Only approved loans that have not been disbursed can be disbursed.')
    res.json({ loan: view(loan) })
  }

  async function repayLoan(req: Request, res: Response) {
    const id = objectId.parse(req.params.id)
    const { amount, requestId } = z.strictObject({ amount: z.number().int().min(1).max(100_000_000), requestId: z.uuid() }).parse(req.body)
    const borrower = account(req)._id
    const match = { _id: id, borrower }
    const loan = await Loan.findOneAndUpdate(
      {
        ...match,
        status: 'Approved',
        disbursedAt: { $exists: true },
        outstanding: { $gte: amount },
        'repayments.requestId': { $ne: requestId },
        $expr: { $lt: [{ $size: { $ifNull: ['$repayments', []] } }, 1000] },
      },
      { $inc: { outstanding: -amount }, $push: { repayments: { amount, requestId, date: new Date() } } },
      { returnDocument: 'after' },
    )
    if (loan) { res.json({ loan: view(loan) }); return }
    const current = await Loan.findOne(match)
    if (!current) throw notFound()
    const existing = current.repayments.find(p => p.requestId === requestId)
    if (existing?.amount === amount) { res.json({ loan: view(current) }); return }
    throw new ApiError(
      409,
      'CANNOT_REPAY',
      existing
        ? 'This payment request ID was already used.'
        : 'Payment exceeds the remaining balance, the loan is not disbursed, or the demo payment limit has been reached.',
    )
  }

  return { submitLoan, assessLoan, listLoans, getLoan, decideLoan, disburseLoan, repayLoan }
}
