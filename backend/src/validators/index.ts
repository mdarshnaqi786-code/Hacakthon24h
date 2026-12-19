import { z } from 'zod'
import { getAddress, isAddress } from 'ethers'
import { documentTypes, documentVerificationStatuses, roles, statuses } from '../models/index.js'

const text = (max: number) => z.string().trim().min(1).max(max).refine(v => !/[\u0000-\u001f\u007f]/u.test(v), 'Use plain, single-line text.')
export const email = z.email().max(254).transform(v => v.toLowerCase())
export const phone = z.string().trim().min(7).max(20).regex(/^[0-9+\-\s()]+$/, 'Enter a valid synthetic phone number.')
const passwordInput = z.string().min(1).max(72).refine(v => Buffer.byteLength(v, 'utf8') <= 72, 'Password exceeds 72 bytes.')
const passwordLoginBase = z.strictObject({ email, password: passwordInput })
export const loginInput = passwordLoginBase.extend({
  role: z.enum(roles, { message: 'Select a valid role.' }),
})
export const registerInput = passwordLoginBase.extend({
  name: text(100),
  phone: phone.optional(),
  role: z.literal('Borrower').optional(),
  password: passwordInput.refine(v => v.length >= 12, 'Use at least 12 characters.'),
})
export const staffRoles = ['Lender', 'Admin', 'Auditor'] as const
export const adminCreateUserInput = z.strictObject({
  name: text(100),
  email,
  phone: phone.optional(),
  role: z.enum(roles),
  password: passwordInput.refine(v => v.length >= 12, 'Use at least 12 characters.'),
})
export const adminCreateStaffInput = z.strictObject({
  name: text(100),
  email,
  phone: phone.optional(),
  role: z.enum(staffRoles, { message: 'Role must be Lender, Admin, or Auditor.' }),
  password: passwordInput.refine(v => v.length >= 12, 'Use at least 12 characters.'),
})
export const adminCreateLenderInput = z.strictObject({
  name: text(100),
  email,
  phone,
  role: z.literal('Lender', { message: 'Role must be Lender.' }).optional(),
  password: passwordInput.refine(v => v.length >= 12, 'Use at least 12 characters.').optional(),
})
export const adminResetLenderPasswordInput = z.strictObject({
  password: passwordInput.refine(v => v.length >= 12, 'Use at least 12 characters.').optional(),
})
export const changePasswordInput = z.strictObject({
  currentPassword: passwordInput,
  newPassword: passwordInput.refine(v => v.length >= 12, 'Use at least 12 characters.'),
}).refine(v => v.currentPassword !== v.newPassword, {
  message: 'New password must be different from your current password.',
  path: ['newPassword'],
})
export const adminUpdateUserInput = z.strictObject({
  role: z.enum(roles).optional(),
  status: z.enum(['Active', 'Disabled']).optional(),
}).refine(v => v.role !== undefined || v.status !== undefined, 'Specify a role or status update.')
export const productInput = z.strictObject({
  name: text(100),
  description: text(300),
  minAmount: z.number().int().min(1000).max(100_000_000),
  maxAmount: z.number().int().min(1000).max(100_000_000),
  maxTenureMonths: z.number().int().min(1).max(120),
  indicativeApr: z.number().min(0).max(60),
  active: z.boolean().optional(),
}).refine(v => v.maxAmount >= v.minAmount, 'Maximum amount must be at least the minimum amount.')
export const productUpdateInput = z.strictObject({
  active: z.boolean().optional(),
  indicativeApr: z.number().min(0).max(60).optional(),
  maxAmount: z.number().int().min(1000).max(100_000_000).optional(),
}).refine(v => v.active !== undefined || v.indicativeApr !== undefined || v.maxAmount !== undefined, 'Provide at least one field to update.')
export const walletAddress = z.string().length(42).refine(isAddress).transform(v => getAddress(v).toLowerCase())
export const challengeInput = z.strictObject({ address: walletAddress })
export const signatureInput = z.strictObject({ nonce: z.string().regex(/^[a-f0-9]{64}$/), signature: z.string().regex(/^0x[a-fA-F0-9]{130}$/) })
const rupees = z.number().int().min(0).max(100_000_000)
export const documentIdString = z.string().regex(/^DOC-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, 'Provide a valid document ID.')
export const documentIdParam = z.string().regex(
  /^(?:[a-fA-F0-9]{24}|DOC-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i,
  'Provide a valid document ID.',
)
export const applicationInput = z.strictObject({
  occupation: text(100),
  employment: text(100),
  income: rupees.min(1),
  expense: rupees,
  debt: rupees,
  existingLoanCount: z.number().int().min(0).max(50).default(0),
  latePaymentsLast12Months: z.number().int().min(0).max(120).default(0),
  previousDefault: z.enum(['No', 'Yes']).default('No'),
  employmentDurationMonths: z.number().int().min(0).max(720).default(0),
  savingsBalance: z.number().int().min(0).max(500_000_000).default(0),
  history: text(250),
  stability: text(100),
  amount: rupees.min(1),
  tenure: z.number().int().min(1).max(120),
  purpose: text(300),
  documentIds: z.array(documentIdString).max(10).optional(),
})
export const objectId = z.string().regex(/^[a-fA-F0-9]{24}$/)
export const listInput = z.strictObject({
  status: z.enum(statuses).optional(),
  limit: z.string().regex(/^(?:[1-9][0-9]?|100)$/).transform(Number).optional(),
  before: objectId.optional(),
})
export const decisionInput = z.strictObject({ status: z.enum(['Approved', 'Rejected']), reason: text(500) })
export const loanAssignInput = z.strictObject({ lenderId: objectId.nullable() })

export const documentUploadFields = z.object({
  documentType: z.enum(documentTypes, { message: 'Select Aadhaar Card, PAN Card, or Bank Statement.' }),
  loanId: z.preprocess(v => (typeof v === 'string' && v.trim() === '' ? undefined : v), objectId.optional()),
})
export const documentListInput = z.strictObject({
  loanId: objectId.optional(),
  documentType: z.enum(documentTypes).optional(),
  verificationStatus: z.enum(documentVerificationStatuses).optional(),
  includeArchived: z.enum(['true', 'false']).transform(v => v === 'true').optional(),
  limit: z.string().regex(/^(?:[1-9][0-9]?|100)$/).transform(Number).optional(),
})
export const documentArchiveInput = z.object({
  reason: text(300).optional(),
  unpin: z.boolean().optional(),
})

export const auditIdParam = z.string().regex(/^(?:[a-fA-F0-9]{24}|[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$/, 'Provide a valid audit record ID or event ID.')
export const auditListInput = z.strictObject({
  page: z.string().regex(/^[1-9][0-9]{0,5}$/).transform(Number).optional(),
  limit: z.string().regex(/^(?:[1-9][0-9]?|100)$/).transform(Number).optional(),
  action: text(80).optional(),
  entityType: text(40).optional(),
  entityId: text(120).optional(),
  actorRole: z.enum(roles).optional(),
  search: text(120).optional(),
})

