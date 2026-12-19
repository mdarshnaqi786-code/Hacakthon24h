import { randomUUID } from 'node:crypto'
import type { Request, Response } from 'express'
import multer from 'multer'
import type { Config } from '../config/env.js'
import { account } from '../middleware/security.js'
import { Document, Loan, type Role } from '../models/index.js'
import { recordAuditEvent } from '../services/auditLedger.js'
import { createBlockchainService } from '../services/blockchain.js'
import {
  ALLOWED_EXTENSIONS,
  ALLOWED_MIME_TYPES,
  decryptDocument,
  encryptDocument,
  MAX_DOCUMENT_SIZE_BYTES,
  parseMasterEncryptionKey,
  safeHexEquals,
  sha256Hex,
  validateUploadedFile,
} from '../services/documentCrypto.js'
import { createPinataService, isValidIpfsCid } from '../services/pinata.js'
import { ApiError, forbidden, notFound } from '../utils/errors.js'
import {
  documentArchiveInput,
  documentIdParam,
  documentListInput,
  documentUploadFields,
} from '../validators/index.js'

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_DOCUMENT_SIZE_BYTES,
    files: 1,
    fields: 5,
    fieldSize: 4 * 1024,
  },
}).single('file')

export function handleDocumentUploadMiddleware(req: Request, res: Response, next: (err?: unknown) => void) {
  uploadMiddleware(req, res, err => {
    if (!err) { next(); return }
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        next(new ApiError(400, 'FILE_TOO_LARGE', `File exceeds the maximum allowed size of ${Math.round(MAX_DOCUMENT_SIZE_BYTES / (1024 * 1024))} MB.`))
        return
      }
      next(new ApiError(400, 'UPLOAD_ERROR', err.message))
      return
    }
    next(err)
  })
}

type DocRecord = {
  _id: unknown
  documentId: string
  ownerId: unknown
  borrowerId: unknown
  loanId?: unknown
  documentName: string
  documentType: string
  mimeType: string
  fileSize: number
  ipfsCid: string
  encryptedFileHash: string
  originalFileHash: string
  encryptionAlgorithm: string
  uploadedAt: Date
  uploadedBy: unknown
  verificationStatus: string
  lastVerifiedAt?: Date | null
  lastVerificationError?: string | null
  blockchainTransactionHash?: string | null
  archived: boolean
  archivedAt?: Date | null
  archiveReason?: string | null
}

function buildGatewayUrl(gatewayBase: string, cid: string): string | null {
  if (!isValidIpfsCid(cid)) return null
  if (!/^https?:\/\//i.test(gatewayBase)) return null
  return `${gatewayBase}/ipfs/${cid}`
}

function serializeDocument(doc: DocRecord, role: Role, gatewayBase: string) {
  const base = {
    id: doc.documentId,
    documentId: doc.documentId,
    loanId: doc.loanId ? String(doc.loanId) : null,
    documentType: doc.documentType,
    mimeType: doc.mimeType,
    fileSize: doc.fileSize,
    ipfsCid: doc.ipfsCid,
    gatewayUrl: buildGatewayUrl(gatewayBase, doc.ipfsCid),
    encryptedFileHash: doc.encryptedFileHash,
    originalFileHash: doc.originalFileHash,
    encryptionAlgorithm: doc.encryptionAlgorithm,
    encryptionStatus: 'Encrypted (AES-256-GCM)',
    uploadedAt: doc.uploadedAt instanceof Date ? doc.uploadedAt.toISOString() : new Date(doc.uploadedAt).toISOString(),
    verificationStatus: doc.verificationStatus,
    lastVerifiedAt: doc.lastVerifiedAt ? new Date(doc.lastVerifiedAt).toISOString() : null,
    lastVerificationError: doc.lastVerificationError ?? null,
    blockchainTransactionHash: doc.blockchainTransactionHash ?? null,
    archived: Boolean(doc.archived),
    archivedAt: doc.archivedAt ? new Date(doc.archivedAt).toISOString() : null,
    archiveReason: doc.archiveReason ?? null,
  }

  // Auditors get read-only metadata without personal identifiers or raw filenames that could embed PII.
  if (role === 'Auditor') {
    return {
      ...base,
      documentName: `${doc.documentType} (${doc.documentId.slice(0, 12)})`,
    }
  }

  return {
    ...base,
    documentName: doc.documentName,
    ownerId: String(doc.ownerId),
    borrowerId: String(doc.borrowerId),
    uploadedBy: String(doc.uploadedBy),
  }
}

function findClauseForId(rawId: string) {
  return /^[a-fA-F0-9]{24}$/.test(rawId) ? { _id: rawId } : { documentId: rawId }
}

async function getAssignedLoanIds(lenderId: ReturnType<typeof account>['_id']) {
  const loans = await Loan.find({ assignedLenderId: lenderId }).select('_id').lean()
  return loans.map(l => l._id)
}

async function isLoanAssignedToLender(loanId: unknown, lenderId: string): Promise<boolean> {
  if (!loanId) return false
  const match = await Loan.exists({ _id: loanId, assignedLenderId: lenderId })
  return Boolean(match)
}

async function canAccessDocument(doc: DocRecord, userId: string, role: Role, allowArchived = false): Promise<boolean> {
  if (doc.archived && !allowArchived && role !== 'Admin') return false
  if (role === 'Admin') return true
  if (role === 'Auditor') return !doc.archived
  if (role === 'Borrower') return String(doc.borrowerId) === userId && !doc.archived
  // Lenders may access only non-archived documents attached to loans specifically assigned to them.
  if (role === 'Lender') {
    if (!doc.loanId || doc.archived) return false
    return isLoanAssignedToLender(doc.loanId, userId)
  }
  return false
}

function safeDownloadFilename(name: string): string {
  const cleaned = name.replace(/["\\\r\n]/g, '_').trim()
  return cleaned || 'document'
}

export function createDocumentController(config: Config) {
  const pinata = createPinataService(config)
  const blockchain = createBlockchainService(config)

  async function getStorageStatus(_req: Request, res: Response) {
    let encryptionConfigured = false
    try {
      parseMasterEncryptionKey(config.DOCUMENT_ENCRYPTION_KEY)
      encryptionConfigured = true
    } catch {
      encryptionConfigured = false
    }
    res.json({
      pinataConfigured: pinata.configured,
      encryptionConfigured,
      storageReady: pinata.configured && encryptionConfigured,
      maxFileSizeBytes: MAX_DOCUMENT_SIZE_BYTES,
      allowedExtensions: ALLOWED_EXTENSIONS,
      allowedMimeTypes: ALLOWED_MIME_TYPES,
      encryptionAlgorithm: 'aes-256-gcm',
    })
  }

  async function uploadDocument(req: Request, res: Response) {
    const user = account(req)
    const file = req.file
    if (!file) {
      throw new ApiError(400, 'FILE_REQUIRED', 'Attach a file using the "file" multipart field.')
    }

    const fields = documentUploadFields.parse(req.body ?? {})
    const validated = validateUploadedFile({
      originalName: file.originalname,
      mimeType: file.mimetype,
      buffer: file.buffer,
    })

    // Ensure encryption & Pinata are configured before creating any metadata.
    parseMasterEncryptionKey(config.DOCUMENT_ENCRYPTION_KEY)
    if (!pinata.configured) {
      throw new ApiError(
        503,
        'IPFS_NOT_CONFIGURED',
        'Pinata IPFS storage is not configured on the server. Set PINATA_JWT in the backend environment.',
      )
    }

    let borrowerId = user._id
    let linkedLoanId: string | null = null
    if (fields.loanId) {
      const loan = await Loan.findOne({
        _id: fields.loanId,
        ...(user.role === 'Borrower' ? { borrower: user._id } : {}),
      }).select('_id borrower')
      if (!loan) throw notFound()
      linkedLoanId = loan.id
      borrowerId = loan.borrower
    }

    const documentId = `DOC-${randomUUID()}`
    const ownerId = user.id
    const encrypted = encryptDocument({
      plaintext: file.buffer,
      documentId,
      ownerId,
      masterKeyHexOrBase64: config.DOCUMENT_ENCRYPTION_KEY,
    })

    const pinned = await pinata.uploadEncryptedBuffer({
      encryptedBuffer: encrypted.ciphertext,
      documentId,
      documentType: fields.documentType,
    })

    let blockchainTransactionHash: string | null = null
    if (linkedLoanId && blockchain.enabled) {
      try {
        const refTx = await blockchain.recordDocumentReference(
          linkedLoanId,
          documentId,
          pinned.cid,
          encrypted.originalFileHash,
        )
        if (refTx) blockchainTransactionHash = refTx.transactionHash
      } catch {
        // Optional on-chain document reference must never block document storage.
      }
    }

    let doc
    try {
      doc = await Document.create({
        documentId,
        ownerId: user._id,
        borrowerId,
        loanId: linkedLoanId,
        documentName: validated.documentName,
        documentType: fields.documentType,
        mimeType: validated.mimeType,
        fileSize: validated.fileSize,
        ipfsCid: pinned.cid,
        encryptedFileHash: encrypted.encryptedFileHash,
        originalFileHash: encrypted.originalFileHash,
        encryptionAlgorithm: encrypted.encryptionAlgorithm,
        initializationVector: encrypted.initializationVector,
        authenticationTag: encrypted.authenticationTag,
        uploadedAt: new Date(),
        uploadedBy: user._id,
        verificationStatus: 'Pending',
        blockchainTransactionHash,
        archived: false,
      })
    } catch (err) {
      await pinata.unpinCid(pinned.cid).catch(() => {})
      throw err
    }

    if (linkedLoanId) {
      await Loan.updateOne(
        { _id: linkedLoanId },
        { $addToSet: { documentIds: documentId } },
      )
    }

    await recordAuditEvent({
      actorId: user.id,
      actorRole: user.role as Role,
      action: 'DOCUMENT_UPLOADED',
      entityType: 'Document',
      entityId: documentId,
      borrowerId: String(borrowerId),
      transactionHash: blockchainTransactionHash,
      details: {
        documentId,
        documentType: fields.documentType,
        ipfsCid: pinned.cid,
        fileSize: validated.fileSize,
        loanId: linkedLoanId,
        encryptionAlgorithm: encrypted.encryptionAlgorithm,
        status: 'SUCCESS',
      },
    })

    res.status(201).json({ document: serializeDocument(doc.toObject() as DocRecord, user.role as Role, pinata.gatewayUrl) })
  }

  async function listDocuments(req: Request, res: Response) {
    const user = account(req)
    const role = user.role as Role
    const query = documentListInput.parse(req.query)

    const filter: Record<string, unknown> = {}
    if (role === 'Borrower') {
      filter.borrowerId = user._id
      filter.archived = false
    } else if (role === 'Lender') {
      const assignedLoanIds = await getAssignedLoanIds(user._id)
      if (assignedLoanIds.length === 0) {
        res.json({ documents: [] })
        return
      }
      if (query.loanId && !assignedLoanIds.some(id => String(id) === query.loanId)) {
        res.json({ documents: [] })
        return
      }
      filter.loanId = query.loanId ? query.loanId : { $in: assignedLoanIds }
      filter.archived = false
    } else if (role === 'Auditor') {
      filter.archived = false
    } else if (!query.includeArchived) {
      filter.archived = false
    }

    if (query.loanId && role !== 'Lender') filter.loanId = query.loanId
    if (query.documentType) filter.documentType = query.documentType
    if (query.verificationStatus) filter.verificationStatus = query.verificationStatus

    const rows = await Document.find(filter)
      .sort({ uploadedAt: -1 })
      .limit(query.limit ?? 100)
      .lean()

    res.json({
      documents: rows.map(row => serializeDocument(row as unknown as DocRecord, role, pinata.gatewayUrl)),
    })
  }

  async function getDocument(req: Request, res: Response) {
    const user = account(req)
    const role = user.role as Role
    const rawId = documentIdParam.parse(req.params.id)
    const doc = await Document.findOne(findClauseForId(rawId)).lean()
    if (!doc) throw notFound()
    if (!(await canAccessDocument(doc as unknown as DocRecord, user.id, role, role === 'Admin'))) {
      throw role === 'Borrower' ? notFound() : forbidden()
    }
    res.json({ document: serializeDocument(doc as unknown as DocRecord, role, pinata.gatewayUrl) })
  }

  async function downloadDocument(req: Request, res: Response) {
    const user = account(req)
    const role = user.role as Role
    if (role === 'Auditor') throw forbidden()

    const rawId = documentIdParam.parse(req.params.id)
    const doc = await Document.findOne(findClauseForId(rawId))
      .select('+initializationVector +authenticationTag')
      .lean()
    if (!doc) throw notFound()
    if (!(await canAccessDocument(doc as unknown as DocRecord, user.id, role, false))) {
      throw role === 'Borrower' ? notFound() : forbidden()
    }

    const encryptedBytes = await pinata.fetchEncryptedBuffer(doc.ipfsCid)
    const fetchedEncryptedHash = sha256Hex(encryptedBytes)
    if (!safeHexEquals(fetchedEncryptedHash, doc.encryptedFileHash)) {
      await Document.updateOne(
        { _id: doc._id },
        { $set: { verificationStatus: 'Failed', lastVerifiedAt: new Date(), lastVerificationError: 'Encrypted file SHA-256 mismatch.' } },
      )
      await recordAuditEvent({
        actorId: user.id,
        actorRole: role,
        action: 'DOCUMENT_VERIFICATION_FAILED',
        entityType: 'Document',
        entityId: doc.documentId,
        borrowerId: String(doc.borrowerId),
        details: {
          documentId: doc.documentId,
          ipfsCid: doc.ipfsCid,
          reason: 'ENCRYPTED_HASH_MISMATCH',
          status: 'FAILED',
        },
      })
      throw new ApiError(502, 'DOCUMENT_INTEGRITY_FAILED', 'Retrieved IPFS document failed integrity verification (encrypted hash mismatch).')
    }

    let plaintext: Buffer
    try {
      plaintext = decryptDocument({
        ciphertext: encryptedBytes,
        initializationVector: doc.initializationVector,
        authenticationTag: doc.authenticationTag,
        documentId: doc.documentId,
        ownerId: String(doc.ownerId),
        masterKeyHexOrBase64: config.DOCUMENT_ENCRYPTION_KEY,
      })
    } catch (err) {
      if (err instanceof ApiError) throw err
      await Document.updateOne(
        { _id: doc._id },
        { $set: { verificationStatus: 'Failed', lastVerifiedAt: new Date(), lastVerificationError: 'AES-256-GCM authentication tag verification failed.' } },
      )
      await recordAuditEvent({
        actorId: user.id,
        actorRole: role,
        action: 'DOCUMENT_VERIFICATION_FAILED',
        entityType: 'Document',
        entityId: doc.documentId,
        borrowerId: String(doc.borrowerId),
        details: {
          documentId: doc.documentId,
          ipfsCid: doc.ipfsCid,
          reason: 'AUTH_TAG_OR_DECRYPTION_FAILED',
          status: 'FAILED',
        },
      })
      throw new ApiError(502, 'DOCUMENT_INTEGRITY_FAILED', 'Document decryption or authentication tag check failed.')
    }

    const computedOriginalHash = sha256Hex(plaintext)
    if (!safeHexEquals(computedOriginalHash, doc.originalFileHash)) {
      await Document.updateOne(
        { _id: doc._id },
        { $set: { verificationStatus: 'Failed', lastVerifiedAt: new Date(), lastVerificationError: 'Original file SHA-256 mismatch after decryption.' } },
      )
      await recordAuditEvent({
        actorId: user.id,
        actorRole: role,
        action: 'DOCUMENT_VERIFICATION_FAILED',
        entityType: 'Document',
        entityId: doc.documentId,
        borrowerId: String(doc.borrowerId),
        details: {
          documentId: doc.documentId,
          ipfsCid: doc.ipfsCid,
          reason: 'ORIGINAL_HASH_MISMATCH',
          status: 'FAILED',
        },
      })
      throw new ApiError(502, 'DOCUMENT_INTEGRITY_FAILED', 'Decrypted document hash does not match the recorded original SHA-256 hash.')
    }

    await recordAuditEvent({
      actorId: user.id,
      actorRole: role,
      action: 'DOCUMENT_RETRIEVED',
      entityType: 'Document',
      entityId: doc.documentId,
      borrowerId: String(doc.borrowerId),
      details: {
        documentId: doc.documentId,
        ipfsCid: doc.ipfsCid,
        loanId: doc.loanId ? String(doc.loanId) : null,
        status: 'SUCCESS',
      },
    })

    const safeName = safeDownloadFilename(doc.documentName)
    res.set({
      'Content-Type': doc.mimeType,
      'Content-Disposition': `attachment; filename="${safeName}"`,
      'Content-Length': String(plaintext.length),
      'X-Content-Type-Options': 'nosniff',
      'X-Document-Id': doc.documentId,
      'X-Document-CID': doc.ipfsCid,
      'X-Original-SHA256': computedOriginalHash,
      'Cache-Control': 'no-store',
    })
    res.send(plaintext)
  }

  async function verifyDocument(req: Request, res: Response) {
    const user = account(req)
    const role = user.role as Role
    const rawId = documentIdParam.parse(req.params.id)
    const doc = await Document.findOne(findClauseForId(rawId))
      .select('+initializationVector +authenticationTag')
      .lean()
    if (!doc) throw notFound()
    if (!(await canAccessDocument(doc as unknown as DocRecord, user.id, role, role === 'Admin'))) {
      throw role === 'Borrower' ? notFound() : forbidden()
    }

    const verifiedAt = new Date()
    let encryptedHashMatch = false
    let authTagValid = false
    let originalHashMatch = false
    let retrievedEncryptedHash: string | null = null
    let retrievedFileHash: string | null = null
    let failureReason: string | null = null

    try {
      const encryptedBytes = await pinata.fetchEncryptedBuffer(doc.ipfsCid)
      retrievedEncryptedHash = sha256Hex(encryptedBytes)
      encryptedHashMatch = safeHexEquals(retrievedEncryptedHash, doc.encryptedFileHash)

      try {
        const plaintext = decryptDocument({
          ciphertext: encryptedBytes,
          initializationVector: doc.initializationVector,
          authenticationTag: doc.authenticationTag,
          documentId: doc.documentId,
          ownerId: String(doc.ownerId),
          masterKeyHexOrBase64: config.DOCUMENT_ENCRYPTION_KEY,
        })
        authTagValid = true
        retrievedFileHash = sha256Hex(plaintext)
        originalHashMatch = safeHexEquals(retrievedFileHash, doc.originalFileHash)
        if (!originalHashMatch) {
          failureReason = 'Decrypted document SHA-256 hash does not match the recorded original hash.'
        } else if (!encryptedHashMatch) {
          failureReason = 'Retrieved encrypted payload hash differs from the recorded encrypted hash.'
        }
      } catch (decErr) {
        if (decErr instanceof ApiError) throw decErr
        authTagValid = false
        failureReason = encryptedHashMatch
          ? 'AES-256-GCM authentication tag verification failed.'
          : 'Tampering detected: encrypted payload hash mismatch and GCM decryption failed.'
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === 'ENCRYPTION_NOT_CONFIGURED') throw err
      failureReason = err instanceof Error ? err.message : 'Unable to retrieve document from IPFS gateway.'
    }

    const valid = encryptedHashMatch && authTagValid && originalHashMatch
    const verificationStatus = valid ? 'Verified' : 'Failed'

    await Document.updateOne(
      { _id: doc._id },
      {
        $set: {
          verificationStatus,
          lastVerifiedAt: verifiedAt,
          lastVerificationError: valid ? null : failureReason,
        },
      },
    )

    await recordAuditEvent({
      actorId: user.id,
      actorRole: role,
      action: valid ? 'DOCUMENT_VERIFIED' : 'DOCUMENT_VERIFICATION_FAILED',
      entityType: 'Document',
      entityId: doc.documentId,
      borrowerId: String(doc.borrowerId),
      details: {
        documentId: doc.documentId,
        ipfsCid: doc.ipfsCid,
        encryptedHashMatch,
        authTagValid,
        originalHashMatch,
        verificationStatus,
        reason: valid ? null : failureReason,
        status: valid ? 'SUCCESS' : 'FAILED',
      },
    })

    res.json({
      valid,
      documentId: doc.documentId,
      ipfsCid: doc.ipfsCid,
      gatewayUrl: buildGatewayUrl(pinata.gatewayUrl, doc.ipfsCid),
      originalFileHash: doc.originalFileHash,
      retrievedFileHash,
      encryptedFileHash: doc.encryptedFileHash,
      retrievedEncryptedHash,
      encryptedHashMatch,
      authTagValid,
      originalHashMatch,
      verificationStatus,
      verifiedAt: verifiedAt.toISOString(),
      identityAuthenticityVerified: false,
      message: valid
        ? 'File integrity verified: encrypted IPFS payload, AES-256-GCM auth tag, and original SHA-256 hash match. Note: this confirms file integrity only — it does not verify Aadhaar/PAN authenticity or borrower ownership.'
        : (failureReason || 'Document integrity verification failed.'),
    })
  }

  async function archiveDocument(req: Request, res: Response) {
    const user = account(req)
    const role = user.role as Role
    if (role !== 'Borrower' && role !== 'Admin') throw forbidden()

    const rawId = documentIdParam.parse(req.params.id)
    const body = documentArchiveInput.parse({
      ...(req.body && typeof req.body === 'object' ? req.body : {}),
      ...(req.query.unpin === 'true' ? { unpin: true } : {}),
    })

    const doc = await Document.findOne(findClauseForId(rawId))
    if (!doc) throw notFound()
    if (role === 'Borrower' && String(doc.borrowerId) !== user.id) throw notFound()
    if (doc.archived) {
      res.json({
        document: serializeDocument(doc.toObject() as unknown as DocRecord, role, pinata.gatewayUrl),
        unpinned: false,
        message: 'Document is already archived.',
      })
      return
    }

    const referencedByLoan = Boolean(doc.loanId)
    let unpinned = false
    let unpinMessage = referencedByLoan
      ? 'Document is referenced by a loan record and remains pinned on IPFS for auditability.'
      : 'Document archived in MongoDB. IPFS pin retained by default.'

    if (body.unpin && role === 'Admin' && !referencedByLoan) {
      const result = await pinata.unpinCid(doc.ipfsCid)
      unpinned = result.unpinned
      unpinMessage = result.message
    }

    doc.archived = true
    doc.archivedAt = new Date()
    doc.archivedBy = user._id
    doc.archiveReason = body.reason ?? 'Archived by authorized user'
    await doc.save()

    await recordAuditEvent({
      actorId: user.id,
      actorRole: role,
      action: 'DOCUMENT_ARCHIVED',
      entityType: 'Document',
      entityId: doc.documentId,
      borrowerId: String(doc.borrowerId),
      details: {
        documentId: doc.documentId,
        ipfsCid: doc.ipfsCid,
        loanId: doc.loanId ? String(doc.loanId) : null,
        unpinned,
        status: 'SUCCESS',
      },
    })

    res.json({
      document: serializeDocument(doc.toObject() as unknown as DocRecord, role, pinata.gatewayUrl),
      unpinned,
      message: unpinMessage,
    })
  }

  return {
    getStorageStatus,
    uploadDocument,
    listDocuments,
    getDocument,
    downloadDocument,
    verifyDocument,
    archiveDocument,
  }
}
