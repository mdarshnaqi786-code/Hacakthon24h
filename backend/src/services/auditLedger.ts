import { createHash, randomUUID } from 'node:crypto'
import { AuditLog, type Role } from '../models/index.js'
import { ApiError } from '../utils/errors.js'

export const AUDIT_GENESIS_HASH = createHash('sha256')
  .update('FINTRUST_AUDIT_LEDGER_GENESIS_V1')
  .digest('hex')

export type AuditEntityType =
  | 'User'
  | 'Loan'
  | 'Repayment'
  | 'Blockchain'
  | 'LoanProduct'
  | 'Document'

export type RecordAuditInput = {
  actorId: string
  actorRole: Role
  action: string
  entityType: AuditEntityType
  entityId: string
  borrowerId?: string | null
  details?: Record<string, unknown>
  timestamp?: Date
  transactionHash?: string | null
  blockNumber?: number | null
  idempotencyKey?: string
}

export type AuditIssueType =
  | 'MISSING_RECORD'
  | 'DUPLICATE_SEQUENCE'
  | 'GENESIS_HASH_MISMATCH'
  | 'PREVIOUS_HASH_MISMATCH'
  | 'CURRENT_HASH_MISMATCH'

export type AuditVerificationIssue = {
  sequenceNumber: number
  eventId: string | null
  type: AuditIssueType
  message: string
  expected?: string | number | null
  actual?: string | number | null
}

export type AuditVerificationResult = {
  valid: boolean
  status: 'Empty' | 'Verified' | 'Tampered'
  totalRecords: number
  checkedRecords: number
  verifiedAt: string
  genesisHash: string
  latestSequenceNumber: number | null
  latestHash: string | null
  firstInvalidSequence: number | null
  issues: AuditVerificationIssue[]
  message: string
}

export type PublicAuditRecord = {
  id: string
  sequenceNumber: number
  eventId: string
  actorId: string
  actorRole: Role
  action: string
  entityType: string
  entityId: string
  borrowerId: string | null
  details: Record<string, unknown>
  timestamp: string
  previousHash: string
  currentHash: string
  transactionHash: string | null
  blockNumber: number | null
}

const SENSITIVE_KEYS = new Set([
  'password',
  'passwordhash',
  'token',
  'accesstoken',
  'jwt',
  'secret',
  'privatekey',
  'signature',
  'cookie',
  'email',
  'phone',
  'encryptionkey',
  'pinatajwt',
  'initializationvector',
  'authenticationtag',
  'authtag',
  'iv',
  'dek',
])

function canonicalize(value: unknown): unknown {
  if (value === null || value === undefined) return null
  if (value instanceof Date) return value.toISOString()
  if (Array.isArray(value)) return value.map(item => canonicalize(item))
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {}
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
    for (const [key, v] of entries) {
      out[key] = canonicalize(v)
    }
    return out
  }
  if (typeof value === 'number' && !Number.isFinite(value)) return null
  return value
}

export function sanitizeAuditDetails(details: Record<string, unknown> = {}): Record<string, unknown> {
  const clean = (input: unknown): unknown => {
    if (input === null || input === undefined) return null
    if (input instanceof Date) return input.toISOString()
    if (Array.isArray(input)) return input.map(clean)
    if (typeof input === 'object') {
      const result: Record<string, unknown> = {}
      for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
        if (v === undefined) continue
        if (SENSITIVE_KEYS.has(k.toLowerCase())) continue
        result[k] = clean(v)
      }
      return result
    }
    return input
  }
  const normalized = clean(details)
  return normalized && typeof normalized === 'object' && !Array.isArray(normalized)
    ? normalized as Record<string, unknown>
    : {}
}

export type HashableAuditPayload = {
  sequenceNumber: number
  eventId: string
  actorId: string
  actorRole: string
  action: string
  entityType: string
  entityId: string
  borrowerId?: string | null
  details?: Record<string, unknown>
  timestamp: Date | string
  previousHash: string
  transactionHash?: string | null
  blockNumber?: number | null
}

export function computeAuditHash(payload: HashableAuditPayload): string {
  const canonical = canonicalize({
    sequenceNumber: payload.sequenceNumber,
    eventId: payload.eventId,
    actorId: payload.actorId,
    actorRole: payload.actorRole,
    action: payload.action,
    entityType: payload.entityType,
    entityId: payload.entityId,
    borrowerId: payload.borrowerId ?? null,
    details: payload.details ?? {},
    timestamp: payload.timestamp instanceof Date
      ? payload.timestamp.toISOString()
      : new Date(payload.timestamp).toISOString(),
    previousHash: payload.previousHash,
    transactionHash: payload.transactionHash ?? null,
    blockNumber: payload.blockNumber ?? null,
  })
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex')
}

export function serializeAuditLog(doc: {
  _id: unknown
  sequenceNumber: number
  eventId: string
  actorId: string
  actorRole: Role
  action: string
  entityType: string
  entityId: string
  borrowerId?: string | null
  details?: unknown
  timestamp: Date | string
  previousHash: string
  currentHash: string
  transactionHash?: string | null
  blockNumber?: number | null
}): PublicAuditRecord {
  return {
    id: String(doc._id),
    sequenceNumber: doc.sequenceNumber,
    eventId: doc.eventId,
    actorId: doc.actorId,
    actorRole: doc.actorRole,
    action: doc.action,
    entityType: doc.entityType,
    entityId: doc.entityId,
    borrowerId: doc.borrowerId ?? null,
    details: (doc.details && typeof doc.details === 'object' && !Array.isArray(doc.details))
      ? doc.details as Record<string, unknown>
      : {},
    timestamp: doc.timestamp instanceof Date ? doc.timestamp.toISOString() : new Date(doc.timestamp).toISOString(),
    previousHash: doc.previousHash,
    currentHash: doc.currentHash,
    transactionHash: doc.transactionHash ?? null,
    blockNumber: doc.blockNumber ?? null,
  }
}

let appendQueue: Promise<unknown> = Promise.resolve()
let cachedVerification: AuditVerificationResult | null = null

export function getCachedVerification() {
  return cachedVerification
}

export function clearCachedVerification() {
  cachedVerification = null
}

function isDuplicateKeyError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  const e = err as { code?: number; message?: string }
  return e.code === 11000 || Boolean(e.message && e.message.includes('E11000'))
}

async function appendWithRetry(input: RecordAuditInput): Promise<PublicAuditRecord> {
  if (input.idempotencyKey) {
    const existing = await AuditLog.findOne({ idempotencyKey: input.idempotencyKey }).lean()
    if (existing) return serializeAuditLog(existing)
  }

  const maxAttempts = 10
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const tail = await AuditLog.findOne().sort({ sequenceNumber: -1 }).lean()
    const sequenceNumber = tail ? tail.sequenceNumber + 1 : 1
    const previousHash = tail ? tail.currentHash : AUDIT_GENESIS_HASH
    const eventId = randomUUID()
    const timestamp = input.timestamp ? new Date(input.timestamp) : new Date()
    const details = sanitizeAuditDetails(input.details ?? {})
    const borrowerId = input.borrowerId ?? null
    const transactionHash = input.transactionHash ?? null
    const blockNumber = input.blockNumber ?? null

    const currentHash = computeAuditHash({
      sequenceNumber,
      eventId,
      actorId: input.actorId,
      actorRole: input.actorRole,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      borrowerId,
      details,
      timestamp,
      previousHash,
      transactionHash,
      blockNumber,
    })

    try {
      const created = await AuditLog.create({
        sequenceNumber,
        eventId,
        actorId: input.actorId,
        actorRole: input.actorRole,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        borrowerId,
        details,
        timestamp,
        previousHash,
        currentHash,
        transactionHash,
        blockNumber,
        ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
      })
      return serializeAuditLog(created.toObject())
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        if (input.idempotencyKey) {
          const existing = await AuditLog.findOne({ idempotencyKey: input.idempotencyKey }).lean()
          if (existing) return serializeAuditLog(existing)
        }
        if (attempt < maxAttempts) {
          await new Promise(resolve => setTimeout(resolve, attempt * 10))
          continue
        }
      }
      console.error('Audit ledger write failed:', err instanceof Error ? err.message : 'UnknownError')
      throw new ApiError(500, 'AUDIT_LOG_FAILED', 'Could not append tamper-evident audit record.')
    }
  }

  throw new ApiError(500, 'AUDIT_LOG_FAILED', 'Could not append tamper-evident audit record after concurrent retries.')
}

export function recordAuditEvent(input: RecordAuditInput): Promise<PublicAuditRecord> {
  const task = appendQueue.then(() => appendWithRetry(input), () => appendWithRetry(input))
  appendQueue = task.then(() => undefined, () => undefined)
  return task
}

export async function verifyAuditChain(options: { cacheResult?: boolean } = {}): Promise<AuditVerificationResult> {
  const records = await AuditLog.find().sort({ sequenceNumber: 1, _id: 1 }).lean()
  const verifiedAt = new Date().toISOString()

  if (records.length === 0) {
    const emptyResult: AuditVerificationResult = {
      valid: true,
      status: 'Empty',
      totalRecords: 0,
      checkedRecords: 0,
      verifiedAt,
      genesisHash: AUDIT_GENESIS_HASH,
      latestSequenceNumber: null,
      latestHash: null,
      firstInvalidSequence: null,
      issues: [],
      message: 'Audit ledger is empty; no records to verify.',
    }
    if (options.cacheResult) cachedVerification = emptyResult
    return emptyResult
  }

  const issues: AuditVerificationIssue[] = []
  let expectedSequence = 1

  for (let i = 0; i < records.length; i++) {
    const rec = records[i]
    const prev = i > 0 ? records[i - 1] : null

    if (prev && rec.sequenceNumber === prev.sequenceNumber) {
      issues.push({
        sequenceNumber: rec.sequenceNumber,
        eventId: rec.eventId,
        type: 'DUPLICATE_SEQUENCE',
        message: `Duplicate sequence number #${rec.sequenceNumber} detected.`,
        expected: expectedSequence,
        actual: rec.sequenceNumber,
      })
    } else if (rec.sequenceNumber > expectedSequence) {
      issues.push({
        sequenceNumber: expectedSequence,
        eventId: null,
        type: 'MISSING_RECORD',
        message: `Missing audit record at sequence #${expectedSequence} (next stored record is #${rec.sequenceNumber}).`,
        expected: expectedSequence,
        actual: rec.sequenceNumber,
      })
      expectedSequence = rec.sequenceNumber + 1
    } else if (rec.sequenceNumber < expectedSequence) {
      issues.push({
        sequenceNumber: rec.sequenceNumber,
        eventId: rec.eventId,
        type: 'DUPLICATE_SEQUENCE',
        message: `Out-of-order or duplicate sequence number #${rec.sequenceNumber} detected.`,
        expected: expectedSequence,
        actual: rec.sequenceNumber,
      })
    } else {
      expectedSequence += 1
    }

    if (i === 0) {
      if (rec.previousHash !== AUDIT_GENESIS_HASH) {
        issues.push({
          sequenceNumber: rec.sequenceNumber,
          eventId: rec.eventId,
          type: 'GENESIS_HASH_MISMATCH',
          message: `Genesis record #${rec.sequenceNumber} does not link to the predefined genesis hash.`,
          expected: AUDIT_GENESIS_HASH,
          actual: rec.previousHash,
        })
      }
    } else if (prev && rec.previousHash !== prev.currentHash) {
      issues.push({
        sequenceNumber: rec.sequenceNumber,
        eventId: rec.eventId,
        type: 'PREVIOUS_HASH_MISMATCH',
        message: `Record #${rec.sequenceNumber} previousHash does not match record #${prev.sequenceNumber} currentHash.`,
        expected: prev.currentHash,
        actual: rec.previousHash,
      })
    }

    const recomputed = computeAuditHash({
      sequenceNumber: rec.sequenceNumber,
      eventId: rec.eventId,
      actorId: rec.actorId,
      actorRole: rec.actorRole,
      action: rec.action,
      entityType: rec.entityType,
      entityId: rec.entityId,
      borrowerId: rec.borrowerId ?? null,
      details: (rec.details && typeof rec.details === 'object' && !Array.isArray(rec.details))
        ? rec.details as Record<string, unknown>
        : {},
      timestamp: rec.timestamp,
      previousHash: rec.previousHash,
      transactionHash: rec.transactionHash ?? null,
      blockNumber: rec.blockNumber ?? null,
    })

    if (recomputed !== rec.currentHash) {
      issues.push({
        sequenceNumber: rec.sequenceNumber,
        eventId: rec.eventId,
        type: 'CURRENT_HASH_MISMATCH',
        message: `Record #${rec.sequenceNumber} currentHash does not match canonical SHA-256 digest (record data or hash was modified).`,
        expected: recomputed,
        actual: rec.currentHash,
      })
    }
  }

  const latest = records.at(-1)!
  const valid = issues.length === 0
  const result: AuditVerificationResult = {
    valid,
    status: valid ? 'Verified' : 'Tampered',
    totalRecords: records.length,
    checkedRecords: records.length,
    verifiedAt,
    genesisHash: AUDIT_GENESIS_HASH,
    latestSequenceNumber: latest.sequenceNumber,
    latestHash: latest.currentHash,
    firstInvalidSequence: issues[0]?.sequenceNumber ?? null,
    issues,
    message: valid
      ? `All ${records.length} audit record(s) verified with intact SHA-256 hash links.`
      : `Integrity verification failed at sequence #${issues[0].sequenceNumber}: ${issues[0].message}`,
  }

  if (options.cacheResult) cachedVerification = result
  return result
}

export async function getAuditLedgerStatus() {
  const verification = await verifyAuditChain()
  return {
    totalRecords: verification.totalRecords,
    latestSequenceNumber: verification.latestSequenceNumber,
    latestHash: verification.latestHash,
    genesisHash: AUDIT_GENESIS_HASH,
    ledgerStatus: verification.status,
    verificationStatus: verification.status === 'Empty'
      ? 'Empty'
      : verification.valid
        ? (cachedVerification ? 'Verified' : 'Intact')
        : 'Tampered',
    lastVerification: cachedVerification,
  }
}
