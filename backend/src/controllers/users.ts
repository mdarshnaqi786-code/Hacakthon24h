import type { Request, Response } from 'express'
import { account } from '../middleware/security.js'
import { User, type Role } from '../models/index.js'
import { recordAuditEvent } from '../services/auditLedger.js'
import { hashPassword, publicUser } from '../services/auth.js'
import { ApiError, notFound } from '../utils/errors.js'
import { adminCreateStaffInput, adminCreateUserInput, adminUpdateUserInput, objectId } from '../validators/index.js'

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

