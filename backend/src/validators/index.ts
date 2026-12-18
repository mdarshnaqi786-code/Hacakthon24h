import { z } from 'zod'
import { getAddress, isAddress } from 'ethers'
import { statuses } from '../models/index.js'

const text = (max: number) => z.string().trim().min(1).max(max).refine(v => !/[\u0000-\u001f\u007f]/u.test(v), 'Use plain, single-line text.')
export const email = z.email().max(254).transform(v => v.toLowerCase())
const passwordInput = z.string().min(1).max(72).refine(v => Buffer.byteLength(v, 'utf8') <= 72, 'Password exceeds 72 bytes.')
export const loginInput = z.strictObject({ email, password: passwordInput })
export const registerInput = loginInput.extend({ name: text(100), password: passwordInput.refine(v => v.length >= 12, 'Use at least 12 characters.') })
export const walletAddress = z.string().length(42).refine(isAddress).transform(v => getAddress(v).toLowerCase())
export const challengeInput = z.strictObject({ address: walletAddress })
export const signatureInput = z.strictObject({ nonce: z.string().regex(/^[a-f0-9]{64}$/), signature: z.string().regex(/^0x[a-fA-F0-9]{130}$/) })
const rupees = z.number().int().min(0).max(100_000_000)
export const applicationInput = z.strictObject({
  occupation: text(100), employment: text(100), income: rupees.min(1), expense: rupees, debt: rupees,
  history: text(250), stability: text(100), amount: rupees.min(1), tenure: z.number().int().min(1).max(120), purpose: text(300),
})
export const objectId = z.string().regex(/^[a-fA-F0-9]{24}$/)
export const listInput = z.strictObject({
  status: z.enum(statuses).optional(),
  limit: z.string().regex(/^(?:[1-9][0-9]?|100)$/).transform(Number).optional(),
  before: objectId.optional(),
})
export const decisionInput = z.strictObject({ status: z.enum(['Approved', 'Rejected']), reason: text(500) })
