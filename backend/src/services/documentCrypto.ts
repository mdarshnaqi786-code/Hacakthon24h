import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto'
import path from 'node:path'
import { ApiError } from '../utils/errors.js'

export const ENCRYPTION_ALGORITHM = 'aes-256-gcm'
export const MAX_DOCUMENT_SIZE_BYTES = 10 * 1024 * 1024 // 10 MB
const IV_LENGTH_BYTES = 12
const AUTH_TAG_LENGTH_BYTES = 16
const KEY_LENGTH_BYTES = 32

type AllowedFormat = {
  mimeType: string
  extensions: readonly string[]
  matchesMagic: (buffer: Buffer) => boolean
}

const ALLOWED_FORMATS: readonly AllowedFormat[] = [
  {
    mimeType: 'application/pdf',
    extensions: ['.pdf'],
    matchesMagic: buf => buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-',
  },
  {
    mimeType: 'image/png',
    extensions: ['.png'],
    matchesMagic: buf =>
      buf.length >= 8
      && buf[0] === 0x89
      && buf[1] === 0x50
      && buf[2] === 0x4e
      && buf[3] === 0x47
      && buf[4] === 0x0d
      && buf[5] === 0x0a
      && buf[6] === 0x1a
      && buf[7] === 0x0a,
  },
  {
    mimeType: 'image/jpeg',
    extensions: ['.jpg', '.jpeg'],
    matchesMagic: buf => buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff,
  },
  {
    mimeType: 'image/webp',
    extensions: ['.webp'],
    matchesMagic: buf =>
      buf.length >= 12
      && buf.subarray(0, 4).toString('ascii') === 'RIFF'
      && buf.subarray(8, 12).toString('ascii') === 'WEBP',
  },
]

export const ALLOWED_MIME_TYPES = ALLOWED_FORMATS.map(f => f.mimeType)
export const ALLOWED_EXTENSIONS = ALLOWED_FORMATS.flatMap(f => f.extensions)

export function sanitizeDocumentName(rawName: string): string {
  const base = path.basename(rawName || 'document')
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
  const safe = base.length > 0 ? base.slice(0, 180) : 'document'
  return safe
}

export function validateUploadedFile(input: {
  originalName: string
  mimeType: string
  buffer: Buffer
}): { documentName: string; mimeType: string; fileSize: number } {
  const { buffer } = input
  if (!buffer || buffer.length === 0) {
    throw new ApiError(400, 'EMPTY_FILE', 'Uploaded file is empty.')
  }
  if (buffer.length > MAX_DOCUMENT_SIZE_BYTES) {
    throw new ApiError(
      400,
      'FILE_TOO_LARGE',
      `File exceeds the maximum allowed size of ${Math.round(MAX_DOCUMENT_SIZE_BYTES / (1024 * 1024))} MB.`,
    )
  }

  const documentName = sanitizeDocumentName(input.originalName)
  const ext = path.extname(documentName).toLowerCase()
  const normalizedMime = (input.mimeType || '').split(';')[0].trim().toLowerCase()

  const format = ALLOWED_FORMATS.find(f => f.extensions.includes(ext))
  if (!format) {
    throw new ApiError(
      400,
      'UNSUPPORTED_FILE_TYPE',
      `Unsupported file extension "${ext || 'none'}". Allowed formats: ${ALLOWED_EXTENSIONS.join(', ')}.`,
    )
  }

  // Allow application/octet-stream only if extension & magic bytes match; reject mismatched explicit MIME types.
  if (
    normalizedMime
    && normalizedMime !== 'application/octet-stream'
    && normalizedMime !== format.mimeType
  ) {
    throw new ApiError(
      400,
      'INVALID_MIME_TYPE',
      `MIME type "${normalizedMime}" does not match file extension "${ext}".`,
    )
  }

  if (!format.matchesMagic(buffer)) {
    throw new ApiError(
      400,
      'INVALID_FILE_CONTENT',
      `File content does not match the expected format for "${ext}".`,
    )
  }

  return {
    documentName,
    mimeType: format.mimeType,
    fileSize: buffer.length,
  }
}

export function sha256Hex(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex')
}

export function safeHexEquals(a: string, b: string): boolean {
  if (!/^[a-fA-F0-9]+$/.test(a) || !/^[a-fA-F0-9]+$/.test(b) || a.length !== b.length) {
    return false
  }
  return timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'))
}

export function parseMasterEncryptionKey(rawKey?: string): Buffer {
  if (!rawKey || !rawKey.trim()) {
    throw new ApiError(
      503,
      'ENCRYPTION_NOT_CONFIGURED',
      'Document encryption is not configured on the server. Set DOCUMENT_ENCRYPTION_KEY in the backend environment.',
    )
  }
  const trimmed = rawKey.trim()
  if (/^[a-fA-F0-9]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, 'hex')
  }
  if (/^[A-Za-z0-9+/]{43}=$/.test(trimmed)) {
    const decoded = Buffer.from(trimmed, 'base64')
    if (decoded.length === KEY_LENGTH_BYTES) return decoded
  }
  throw new ApiError(
    503,
    'ENCRYPTION_NOT_CONFIGURED',
    'DOCUMENT_ENCRYPTION_KEY must be a valid 32-byte key (64 hex chars or 44-char base64).',
  )
}

/**
 * Derives a unique 256-bit AES-256-GCM key per document using HKDF-SHA256.
 * Because derivation uses the backend-only master key + document context,
 * no plaintext or wrapped encryption key ever needs to be stored in MongoDB.
 */
function deriveDocumentKey(masterKey: Buffer, documentId: string, ownerId: string): Buffer {
  const derived = hkdfSync(
    'sha256',
    masterKey,
    Buffer.from(documentId, 'utf8'),
    Buffer.from(`fintrust:document-dek:v1:${ownerId}:${documentId}`, 'utf8'),
    KEY_LENGTH_BYTES,
  )
  return Buffer.from(derived)
}

export type EncryptedDocumentPayload = {
  ciphertext: Buffer
  initializationVector: string
  authenticationTag: string
  encryptionAlgorithm: typeof ENCRYPTION_ALGORITHM
  originalFileHash: string
  encryptedFileHash: string
}

export function encryptDocument(params: {
  plaintext: Buffer
  documentId: string
  ownerId: string
  masterKeyHexOrBase64?: string
}): EncryptedDocumentPayload {
  const masterKey = parseMasterEncryptionKey(params.masterKeyHexOrBase64)
  const key = deriveDocumentKey(masterKey, params.documentId, params.ownerId)
  const iv = randomBytes(IV_LENGTH_BYTES)
  const cipher = createCipheriv(ENCRYPTION_ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH_BYTES })
  cipher.setAAD(Buffer.from(`${params.documentId}:${params.ownerId}`, 'utf8'))

  const ciphertext = Buffer.concat([cipher.update(params.plaintext), cipher.final()])
  const authTag = cipher.getAuthTag()

  return {
    ciphertext,
    initializationVector: iv.toString('hex'),
    authenticationTag: authTag.toString('hex'),
    encryptionAlgorithm: ENCRYPTION_ALGORITHM,
    originalFileHash: sha256Hex(params.plaintext),
    encryptedFileHash: sha256Hex(ciphertext),
  }
}

export function decryptDocument(params: {
  ciphertext: Buffer
  initializationVector: string
  authenticationTag: string
  documentId: string
  ownerId: string
  masterKeyHexOrBase64?: string
}): Buffer {
  const masterKey = parseMasterEncryptionKey(params.masterKeyHexOrBase64)
  const key = deriveDocumentKey(masterKey, params.documentId, params.ownerId)
  const iv = Buffer.from(params.initializationVector, 'hex')
  const authTag = Buffer.from(params.authenticationTag, 'hex')

  if (iv.length !== IV_LENGTH_BYTES || authTag.length !== AUTH_TAG_LENGTH_BYTES) {
    throw new Error('Stored encryption parameters are invalid.')
  }

  const decipher = createDecipheriv(ENCRYPTION_ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH_BYTES })
  decipher.setAAD(Buffer.from(`${params.documentId}:${params.ownerId}`, 'utf8'))
  decipher.setAuthTag(authTag)

  return Buffer.concat([decipher.update(params.ciphertext), decipher.final()])
}
