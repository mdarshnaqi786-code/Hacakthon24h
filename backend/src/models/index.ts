import { model, Schema } from 'mongoose'

export const roles = ['Borrower', 'Lender', 'Admin', 'Auditor'] as const
export type Role = typeof roles[number]
export const statuses = ['Pending', 'Approved', 'Rejected'] as const
const userSchema = new Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  phone: { type: String },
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

const blockchainTxSchema = new Schema({
  action: { type: String, required: true },
  transactionHash: { type: String, required: true },
  blockNumber: { type: Number, required: true },
  amount: { type: Number, default: 0, required: true },
  actor: String,
  timestamp: { type: Date, required: true },
}, { _id: false })

const blockchainSchema = new Schema({
  contractAddress: String,
  transactionHash: String,
  chainId: Number,
  blockNumber: Number,
  networkName: String,
  borrowerAddress: String,
  onChainStatus: { type: String, enum: ['NotRegistered', 'Registered', 'Approved', 'Rejected', 'Disbursed', 'Repaid'], default: 'NotRegistered', required: true },
  amountRepaid: { type: Number, default: 0, required: true },
  syncStatus: { type: String, enum: ['NotSynced', 'Synced', 'Failed'], default: 'NotSynced', required: true },
  syncError: String,
  transactions: { type: [blockchainTxSchema], default: [] },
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
  repayments: {
    type: [new Schema({
      requestId: { type: String, required: true },
      amount: { type: Number, required: true },
      date: { type: Date, required: true },
      transactionHash: String,
      blockNumber: Number,
    }, { _id: false })],
    default: [],
  },
  riskAssessment: { type: riskAssessmentSchema, default: () => ({ status: 'Pending', explanations: [] }) },
  blockchain: { type: blockchainSchema, default: () => ({ onChainStatus: 'NotRegistered', amountRepaid: 0, syncStatus: 'NotSynced', transactions: [] }) },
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

const productSchema = new Schema({
  name: { type: String, required: true, unique: true },
  description: { type: String, required: true },
  minAmount: { type: Number, required: true, min: 1000 },
  maxAmount: { type: Number, required: true, min: 1000 },
  maxTenureMonths: { type: Number, required: true, min: 1, max: 120 },
  indicativeApr: { type: Number, required: true, min: 0, max: 60 },
  active: { type: Boolean, default: true, required: true },
}, { timestamps: true })
export const LoanProduct = model('LoanProduct', productSchema)

const auditLogSchema = new Schema({
  sequenceNumber: { type: Number, required: true, unique: true, min: 1 },
  eventId: { type: String, required: true, unique: true },
  actorId: { type: String, required: true },
  actorRole: { type: String, enum: roles, required: true },
  action: { type: String, required: true },
  entityType: { type: String, required: true },
  entityId: { type: String, required: true },
  borrowerId: { type: String, default: null },
  details: { type: Schema.Types.Mixed, required: true, default: {} },
  timestamp: { type: Date, required: true },
  previousHash: { type: String, required: true, unique: true },
  currentHash: { type: String, required: true, unique: true },
  transactionHash: { type: String, default: null },
  blockNumber: { type: Number, default: null },
  idempotencyKey: { type: String, unique: true, sparse: true },
}, { versionKey: false })

auditLogSchema.index({ timestamp: -1 })
auditLogSchema.index({ actorId: 1, sequenceNumber: -1 })
auditLogSchema.index({ borrowerId: 1, sequenceNumber: -1 })
auditLogSchema.index({ entityType: 1, entityId: 1, sequenceNumber: -1 })
auditLogSchema.index({ action: 1, sequenceNumber: -1 })
auditLogSchema.index({ transactionHash: 1 }, { sparse: true })

for (const op of ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'deleteOne', 'deleteMany', 'findOneAndDelete'] as const) {
  auditLogSchema.pre(op, function blockMutation() {
    throw new Error('Audit logs are append-only and cannot be updated or deleted.')
  })
}

export const AuditLog = model('AuditLog', auditLogSchema, 'audit_logs')

