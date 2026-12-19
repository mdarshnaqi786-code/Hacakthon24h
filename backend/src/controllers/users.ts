import { randomInt } from 'node:crypto'
import type { Request, Response } from 'express'
import { account } from '../middleware/security.js'
import { User, type Role } from '../models/index.js'
import { recordAuditEvent } from '../services/auditLedger.js'
import { hashPassword, publicUser } from '../services/auth.js'
import { ApiError, notFound } from '../utils/errors.js'
import { adminCreateLenderInput, adminCreateStaffInput, adminCreateUserInput, adminResetLenderPasswordInput, adminUpdateUserInput, objectId } from '../validators/index.js'

const TEMP_UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
const TEMP_LOWER = 'abcdefghijkmnopqrstuvwxyz'
const TEMP_DIGITS = '23456789'
const TEMP_SYMBOLS = '!@#$%&*?'
const TEMP_ALL = TEMP_UPPER + TEMP_LOWER + TEMP_DIGITS + TEMP_SYMBOLS

function generateTemporaryPassword(length = 16): string {
  const chars = [
    TEMP_UPPER[randomInt(TEMP_UPPER.length)],
    TEMP_LOWER[randomInt(TEMP_LOWER.length)],
    TEMP_DIGITS[randomInt(TEMP_DIGITS.length)],
    TEMP_SYMBOLS[randomInt(TEMP_SYMBOLS.length)],
  ]
  for (let i = chars.length; i < length; i++) {
    chars.push(TEMP_ALL[randomInt(TEMP_ALL.length)])
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[chars[i], chars[j]] = [chars[j], chars[i]]
  }
  return chars.join('')
}

export async function listUsers(_req: Request, res: Response) {
  const users = await User.find().sort({ createdAt: -1 }).limit(200)
  res.json({ users: users.map(publicUser) })
}

export async function createUser(req: Request, res: Response) {
  const caller = account(req)
  const { password, ...profile } = adminCreateUserInput.parse(req.body)
  const user = await User.create({
    ...profile,
    passwordHash: await hashPassword(password),
  })
  await recordAuditEvent({
    actorId: caller.id,
    actorRole: caller.role as Role,
    action: 'ADMIN_USER_CREATED',
    entityType: 'User',
    entityId: user.id,
    details: { assignedRole: user.role, status: user.status, channel: 'users_admin' },
  })
  res.status(201).json({ user: publicUser(user) })
}

export async function createStaffUser(req: Request, res: Response) {
  const caller = account(req)
  const { password, ...profile } = adminCreateStaffInput.parse(req.body)
  const existing = await User.exists({ email: profile.email })
  if (existing) {
    throw new ApiError(409, 'EMAIL_EXISTS', 'An account with this email address already exists.')
  }
  const user = await User.create({
    ...profile,
    passwordHash: await hashPassword(password),
  })
  await recordAuditEvent({
    actorId: caller.id,
    actorRole: caller.role as Role,
    action: 'ADMIN_USER_CREATED',
    entityType: 'User',
    entityId: user.id,
    details: { assignedRole: user.role, status: user.status, channel: 'staff_provisioning' },
  })
  res.status(201).json({ user: publicUser(user) })
}

export async function createLenderAccount(req: Request, res: Response) {
  const caller = account(req)
  const { password, role: _requestedRole, ...profile } = adminCreateLenderInput.parse(req.body)
  const existing = await User.exists({ email: profile.email })
  if (existing) {
    throw new ApiError(409, 'EMAIL_EXISTS', 'An account with this email address already exists.')
  }
  const generated = !password
  const tempPassword = password ?? generateTemporaryPassword(16)
  // Always enforce role: 'Lender' on the backend and require a password change on first login.
  const user = await User.create({
    ...profile,
    role: 'Lender',
    passwordHash: await hashPassword(tempPassword),
    status: 'Active',
    mustChangePassword: true,
    passwordChangedAt: null,
  })
  await recordAuditEvent({
    actorId: caller.id,
    actorRole: caller.role as Role,
    action: 'ADMIN_LENDER_CREATED',
    entityType: 'User',
    entityId: user.id,
    details: {
      assignedRole: 'Lender',
      status: user.status,
      mustChangePassword: true,
      passwordSource: generated ? 'generated' : 'admin_supplied',
      channel: 'admin_lenders',
    },
  })
  // Return the temporary password only once when generated server-side; never echo admin-supplied passwords or store plaintext.
  res.status(201).json({
    user: publicUser(user),
    ...(generated ? { temporaryPassword: tempPassword } : {}),
  })
}

export async function resetLenderPassword(req: Request, res: Response) {
  const caller = account(req)
  const id = objectId.parse(req.params.id)
  const { password } = adminResetLenderPasswordInput.parse(req.body ?? {})
  const user = await User.findById(id).select('+passwordHash')
  if (!user) throw notFound()
  if (user.role !== 'Lender') {
    throw new ApiError(400, 'INVALID_ROLE', 'Admin temporary password reset is restricted to Lender accounts.')
  }
  const generated = !password
  const tempPassword = password ?? generateTemporaryPassword(16)
  user.passwordHash = await hashPassword(tempPassword)
  user.mustChangePassword = true
  user.passwordChangedAt = null
  await user.save()
  await recordAuditEvent({
    actorId: caller.id,
    actorRole: caller.role as Role,
    action: 'ADMIN_LENDER_PASSWORD_RESET',
    entityType: 'User',
    entityId: user.id,
    details: {
      targetRole: user.role,
      mustChangePassword: true,
      passwordSource: generated ? 'generated' : 'admin_supplied',
    },
  })
  // Return the temporary password only once when generated server-side; never echo admin-supplied passwords or store plaintext.
  res.json({
    user: publicUser(user),
    ...(generated ? { temporaryPassword: tempPassword } : {}),
    message: 'Lender temporary password reset. The lender must change it on next login.',
  })
}

export async function updateUser(req: Request, res: Response) {
  const caller = account(req)
  const id = objectId.parse(req.params.id)
  const input = adminUpdateUserInput.parse(req.body)
  if (id === caller.id && (input.status === 'Disabled' || (input.role && input.role !== 'Admin'))) {
    throw new ApiError(400, 'SELF_UPDATE_BLOCKED', 'You cannot disable or demote your own administrator account.')
  }
  const user = await User.findByIdAndUpdate(
    id,
    { $set: input },
    { returnDocument: 'after', runValidators: true },
  )
  if (!user) throw notFound()
  await recordAuditEvent({
    actorId: caller.id,
    actorRole: caller.role as Role,
    action: 'ADMIN_USER_UPDATED',
    entityType: 'User',
    entityId: user.id,
    details: {
      updatedRole: user.role,
      status: user.status,
      changes: input,
    },
  })
  res.json({ user: publicUser(user) })
}

