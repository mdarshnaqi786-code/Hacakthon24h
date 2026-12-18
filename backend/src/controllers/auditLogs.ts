import type { Request, Response } from 'express'
import type { Role } from '../models/index.js'
import { AuditLog } from '../models/index.js'
import { account } from '../middleware/security.js'
import {
  getAuditLedgerStatus,
  serializeAuditLog,
  verifyAuditChain,
} from '../services/auditLedger.js'
import { notFound } from '../utils/errors.js'
import { auditIdParam, auditListInput } from '../validators/index.js'

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function roleScopeFilter(userId: string, role: Role): Record<string, unknown> {
  if (role === 'Admin' || role === 'Auditor') return {}
  if (role === 'Borrower') {
    return { borrowerId: userId }
  }
  return { entityType: { $in: ['Loan', 'Repayment', 'Blockchain', 'Document'] } }
}

export async function listAuditLogs(req: Request, res: Response) {
  const caller = account(req)
  const {
    page = 1,
    limit = 20,
    action,
    entityType,
    entityId,
    actorRole,
    search,
  } = auditListInput.parse(req.query)

  const conditions: Record<string, unknown>[] = []
  const scope = roleScopeFilter(caller.id, caller.role as Role)
  if (Object.keys(scope).length > 0) conditions.push(scope)
  if (action) conditions.push({ action })
  if (entityType) conditions.push({ entityType })
  if (entityId) conditions.push({ entityId })
  if (actorRole) conditions.push({ actorRole })

  if (search) {
    const pattern = new RegExp(escapeRegex(search), 'i')
    conditions.push({
      $or: [
        { action: pattern },
        { entityType: pattern },
        { entityId: pattern },
        { eventId: pattern },
        { transactionHash: pattern },
        { currentHash: pattern },
        { previousHash: pattern },
      ],
    })
  }

  const filter = conditions.length > 1 ? { $and: conditions } : (conditions[0] ?? {})
  const skip = (page - 1) * limit

  const [rows, total] = await Promise.all([
    AuditLog.find(filter).sort({ sequenceNumber: -1 }).skip(skip).limit(limit).lean(),
    AuditLog.countDocuments(filter),
  ])

  const totalPages = Math.max(1, Math.ceil(total / limit))
  res.json({
    logs: rows.map(serializeAuditLog),
    pagination: {
      page,
      limit,
      total,
      totalPages,
      hasMore: page < totalPages,
    },
  })
}

export async function getAuditLogById(req: Request, res: Response) {
  const caller = account(req)
  const id = auditIdParam.parse(req.params.id)
  const idClause = /^[a-fA-F0-9]{24}$/.test(id) ? { _id: id } : { eventId: id }
  const scope = roleScopeFilter(caller.id, caller.role as Role)
  const filter = Object.keys(scope).length > 0 ? { $and: [idClause, scope] } : idClause

  const doc = await AuditLog.findOne(filter).lean()
  if (!doc) throw notFound()
  res.json({ log: serializeAuditLog(doc) })
}

export async function verifyAuditLogs(_req: Request, res: Response) {
  const verification = await verifyAuditChain({ cacheResult: true })
  res.json(verification)
}

export async function getAuditStatus(_req: Request, res: Response) {
  const status = await getAuditLedgerStatus()
  res.json(status)
}
