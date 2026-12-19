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
  mustChangePassword: { type: Boolean, default: false, required: true },
  passwordChangedAt: { type: Date, default: null },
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
  value: { type: Schema.Types.Mixed, required: true },
  effect_pp: { type: Number, required: true },
  importance: { type: Number, required: true },
  direction: { type: String, enum: ['increases_risk', 'decreases_risk', 'neutral'], required: true },
}, { _id: false })

const derivedMetricsSchema = new Schema({
  estimatedNewEmiInr: { type: Number, required: true },
  debtToIncomeRatio: { type: Number, required: true },
  expenseToIncomeRatio: { type: Number, required: true },
  loanToAnnualIncomeRatio: { type: Number, required: true },
  savingsToLoanRatio: { type: Number, required: true },
  benchmarkAprPercent: { type: Number, required: true },
}, { _id: false })

const classProbabilitiesSchema = new Schema({
  Low: { type: Number, required: true },
  Medium: { type: Number, required: true },
  High: { type: Number, required: true },
}, { _id: false })

const riskAssessmentSchema = new Schema({
  status: { type: String, enum: ['Pending', 'Completed', 'Failed'], default: 'Pending', required: true },
  risk: { type: String, enum: ['Low', 'Medium', 'High'] },
  predictedClass: Number,
  classOrder: { type: [String], default: ['Low', 'Medium', 'High'] },
  classProbabilities: { type: classProbabilitiesSchema, default: undefined },
  confidence: Number,
  highRiskProbability: Number,
  probability: Number,
  probabilityPercent: Number,
  prediction: Number,
  model: String,
  modelVersion: String,
  datasetVersion: String,
  derivedMetrics: { type: derivedMetricsSchema, default: undefined },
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
  existingLoanCount: { type: Number, default: 0, min: 0 },
  latePaymentsLast12Months: { type: Number, default: 0, min: 0 },
  previousDefault: { type: String, enum: ['No', 'Yes'], default: 'No' },
  employmentDurationMonths: { type: Number, default: 0, min: 0 },
  savingsBalance: { type: Number, default: 0, min: 0 },
  benchmarkAprPercent: { type: Number, default: 12, min: 0, max: 60 },
  derivedMetrics: { type: derivedMetricsSchema, default: undefined },
  history: { type: String, required: true },
  stability: { type: String, required: true },
  amount: { type: Number, required: true },
  tenure: { type: Number, required: true },
  purpose: { type: String, required: true },
  status: { type: String, enum: statuses, default: 'Pending', required: true },
  approved: { type: Number, default: 0, required: true },
  reason: String,
  decidedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  assignedLenderId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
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
  documentIds: { type: [String], default: [] },
  riskAssessment: { type: riskAssessmentSchema, default: () => ({ status: 'Pending', explanations: [] }) },
  blockchain: { type: blockchainSchema, default: () => ({ onChainStatus: 'NotRegistered', amountRepaid: 0, syncStatus: 'NotSynced', transactions: [] }) },
}, { timestamps: true })
loanSchema.index({ borrower: 1, _id: -1 })
loanSchema.index({ assignedLenderId: 1, _id: -1 })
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

export const documentTypes = [
  'Aadhaar Card',
  'PAN Card',
  'Bank Statement',
] as const
export type DocumentType = typeof documentTypes[number]

export const documentVerificationStatuses = ['Pending', 'Verified', 'Failed'] as const
export type DocumentVerificationStatus = typeof documentVerificationStatuses[number]

const documentSchema = new Schema({
  documentId: { type: String, required: true, unique: true },
  ownerId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
  borrowerId: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
  loanId: { type: Schema.Types.ObjectId, ref: 'Loan', default: null },
  documentName: { type: String, required: true },
  documentType: { type: String, enum: documentTypes, required: true },
  mimeType: { type: String, required: true },
  fileSize: { type: Number, required: true, min: 1 },
  ipfsCid: { type: String, required: true },
  encryptedFileHash: { type: String, required: true },
  originalFileHash: { type: String, required: true },
  encryptionAlgorithm: { type: String, required: true, default: 'aes-256-gcm' },
  initializationVector: { type: String, required: true, select: false },
  authenticationTag: { type: String, required: true, select: false },
  uploadedAt: { type: Date, required: true, default: Date.now },
  uploadedBy: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
  verificationStatus: { type: String, enum: documentVerificationStatuses, required: true, default: 'Pending' },
  lastVerifiedAt: { type: Date, default: null },
  lastVerificationError: { type: String, default: null },
  blockchainTransactionHash: { type: String, default: null },
  archived: { type: Boolean, required: true, default: false },
  archivedAt: { type: Date, default: null },
  archivedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  archiveReason: { type: String, default: null },
}, { timestamps: false, versionKey: false })

documentSchema.index({ ownerId: 1, uploadedAt: -1 })
documentSchema.index({ borrowerId: 1, uploadedAt: -1 })
documentSchema.index({ loanId: 1, uploadedAt: -1 })
documentSchema.index({ ipfsCid: 1 })
documentSchema.index({ verificationStatus: 1, uploadedAt: -1 })
documentSchema.index({ archived: 1, uploadedAt: -1 })

export const Document = model('Document', documentSchema, 'documents')
