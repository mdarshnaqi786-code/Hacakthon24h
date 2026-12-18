import { model, Schema } from 'mongoose'

export const roles = ['Borrower', 'Lender', 'Admin', 'Auditor'] as const
export type Role = typeof roles[number]
export const statuses = ['Pending', 'Approved', 'Rejected'] as const
const userSchema = new Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: roles, default: 'Borrower', required: true },
  walletAddress: { type: String, unique: true, sparse: true },
  status: { type: String, enum: ['Active', 'Disabled'], default: 'Active', required: true },
}, { timestamps: true })
export const User = model('User', userSchema)

const walletSchema = new Schema({
  nonce: { type: String, required: true, unique: true },
  user: { type: Schema.Types.ObjectId, ref: 'User' },
  address: { type: String, required: true },
  purpose: { type: String, enum: ['link', 'login'], required: true },
  message: { type: String, required: true },
  expiresAt: { type: Date, required: true, expires: 0 },
})
export const WalletChallenge = model('WalletChallenge', walletSchema)

const explanationSchema = new Schema({
  feature: { type: String, required: true },
  label: { type: String, required: true },
  value: { type: Number, required: true },
  effect_pp: { type: Number, required: true },
  importance: { type: Number, required: true },
  direction: { type: String, enum: ['increases_risk', 'decreases_risk', 'neutral'], required: true },
}, { _id: false })

const riskAssessmentSchema = new Schema({
  status: { type: String, enum: ['Pending', 'Completed', 'Failed'], default: 'Pending', required: true },
  risk: { type: String, enum: ['Low', 'Medium', 'High'] },
  probability: Number,
  probabilityPercent: Number,
  prediction: Number,
  model: String,
  explanations: { type: [explanationSchema], default: [] },
  note: String,
  error: String,
  assessedAt: Date,
}, { _id: false })

const loanSchema = new Schema({
  borrower: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
  name: { type: String, required: true },
  email: { type: String, required: true },
  occupation: { type: String, required: true },
  employment: { type: String, required: true },
  income: { type: Number, required: true },
  expense: { type: Number, required: true },
  debt: { type: Number, required: true },
  history: { type: String, required: true },
  stability: { type: String, required: true },
  amount: { type: Number, required: true },
  tenure: { type: Number, required: true },
  purpose: { type: String, required: true },
  status: { type: String, enum: statuses, default: 'Pending', required: true },
  approved: { type: Number, default: 0, required: true },
  reason: String,
  decidedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  decidedAt: Date,
  disbursedAt: Date,
  outstanding: { type: Number, default: 0, min: 0 },
  repayments: { type: [new Schema({ requestId: { type: String, required: true }, amount: { type: Number, required: true }, date: { type: Date, required: true } }, { _id: false })], default: [] },
  riskAssessment: { type: riskAssessmentSchema, default: () => ({ status: 'Pending', explanations: [] }) },
}, { timestamps: true })
loanSchema.index({ borrower: 1, _id: -1 })
loanSchema.index({ status: 1, _id: -1 })
export const Loan = model('Loan', loanSchema)

const ticketSchema = new Schema({
  borrower: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
  subject: { type: String, required: true },
  message: { type: String, required: true },
  reply: String,
  repliedAt: Date,
}, { timestamps: true })
ticketSchema.index({ borrower: 1, _id: -1 })
export const Ticket = model('SupportTicket', ticketSchema)
