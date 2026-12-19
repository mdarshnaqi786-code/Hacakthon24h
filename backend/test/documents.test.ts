import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import { after, before, test } from 'node:test'
import bcrypt from 'bcrypt'
import mongoose from 'mongoose'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { createApp } from '../src/app.js'
import { connectDatabase } from '../src/config/database.js'
import { AuditLog, Document, Loan, User } from '../src/models/index.js'
import { verifyAuditChain } from '../src/services/auditLedger.js'
import { bootstrapInitialAdmin } from '../src/services/bootstrapAdmin.js'

const JWT_SECRET = 'documents-integration-test-secret-'.repeat(3)
const DOC_KEY = randomBytes(32).toString('hex')
const TEST_PASSWORD = 'synthetic-doc-password-123'
const PINATA_TEST_JWT = 'test-pinata-jwt-only-for-mock-server'

// Minimal valid magic-byte payloads for synthetic test documents (never real IDs)
const SYNTHETIC_AADHAAR_PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('SYNTHETIC_MASKED_AADHAAR_XXXX_XXXX_1234'),
])
const SYNTHETIC_PAN_JPEG = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  Buffer.from('SYNTHETIC_MASKED_PAN_XXXXX0000X'),
])
const SYNTHETIC_BANK_PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Title (Synthetic Bank Statement SECRET_BAL_98765) >>\nendobj\n%%EOF\n',
)

let mongo: MongoMemoryServer
let mockPinata: Server
let appServer: Server
let apiBase: string
let pinataBase: string

// In-memory mock Pinata store (cid -> encrypted bytes)
const ipfsStore = new Map<string, Buffer>()
const unpinnedCids = new Set<string>()
let lastUploadedPayload: { bytes: Buffer; metadata: string } | null = null
let gatewayStatusOverride: number | null = null

function makeDeterministicCid(buffer: Buffer): string {
  const digest = createHash('sha256').update(buffer).digest()
  const hex = digest.toString('hex')
  const alphabet = 'abcdefghijklmnopqrstuvwxyz234567'
  let out = 'bafkrei'
  for (let i = 0; i < 52; i++) {
    const val = parseInt(hex.slice((i % 32) * 2, (i % 32) * 2 + 2), 16)
    out += alphabet[val % alphabet.length]
  }
  return out
}

function parseMultipartSingleFile(body: Buffer, contentType: string): { fileBytes: Buffer; metadata: string } {
  const match = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType)
  assert(match, 'Missing multipart boundary')
  const boundary = `--${match[1] || match[2]}`
  const parts = body.toString('latin1').split(boundary)
  let fileBytes = Buffer.alloc(0)
  let metadata = ''

  for (const part of parts) {
    if (!part.includes('Content-Disposition:')) continue
    const headerEnd = part.indexOf('\r\n\r\n')
    if (headerEnd === -1) continue
    const headers = part.slice(0, headerEnd)
    const contentRaw = part.slice(headerEnd + 4).replace(/\r\n$/, '')
    if (headers.includes('name="file"')) {
      fileBytes = Buffer.from(contentRaw, 'latin1')
    } else if (headers.includes('name="pinataMetadata"')) {
      metadata = contentRaw
    }
  }
  return { fileBytes, metadata }
}

async function createAndLogin(role: 'Borrower' | 'Lender' | 'Admin' | 'Auditor', email: string, name: string) {
  await User.create({
    name,
    email,
    passwordHash: await bcrypt.hash(TEST_PASSWORD, 4),
    role,
    status: 'Active',
  })
  const res = await fetch(`${apiBase}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: TEST_PASSWORD, role }),
  })
  assert.equal(res.status, 200)
  const data = await res.json() as { accessToken: string; user: { id: string } }
  return { token: data.accessToken, userId: data.user.id }
}

async function uploadMultipart(token: string, fileName: string, content: Buffer, mimeType: string, fields: Record<string, string> = {}) {
  const form = new FormData()
  form.append('file', new Blob([new Uint8Array(content)], { type: mimeType }), fileName)
  for (const [k, v] of Object.entries(fields)) form.append(k, v)
  const res = await fetch(`${apiBase}/documents/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  })
  return { status: res.status, data: await res.json() }
}

before(async () => {
  mongo = await MongoMemoryServer.create()
  await connectDatabase(mongo.getUri())

  mockPinata = createServer((req, res) => {
    const url = req.url || '/'
    if (url === '/pinning/pinFileToIPFS' && req.method === 'POST') {
      if (req.headers.authorization !== `Bearer ${PINATA_TEST_JWT}`) {
        res.writeHead(401, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: { reason: 'UNAUTHORIZED' } }))
        return
      }
      const chunks: Buffer[] = []
      req.on('data', chunk => chunks.push(chunk))
      req.on('end', () => {
        const body = Buffer.concat(chunks)
        const parsed = parseMultipartSingleFile(body, req.headers['content-type'] || '')
        lastUploadedPayload = { bytes: parsed.fileBytes, metadata: parsed.metadata }
        const cid = makeDeterministicCid(parsed.fileBytes)
        ipfsStore.set(cid, parsed.fileBytes)
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({
          IpfsHash: cid,
          PinSize: parsed.fileBytes.length,
          Timestamp: new Date().toISOString(),
        }))
      })
      return
    }

    if (url.startsWith('/pinning/unpin/') && req.method === 'DELETE') {
      const cid = url.slice('/pinning/unpin/'.length)
      unpinnedCids.add(cid)
      ipfsStore.delete(cid)
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: true }))
      return
    }

    if (url.startsWith('/ipfs/') && req.method === 'GET') {
      if (gatewayStatusOverride !== null) {
        res.writeHead(gatewayStatusOverride, { 'Content-Type': 'text/plain' })
        res.end('Simulated gateway failure')
        return
      }
      const cid = url.slice('/ipfs/'.length)
      const data = ipfsStore.get(cid)
      if (!data) {
        res.writeHead(404)
        res.end('Not found')
        return
      }
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': String(data.length) })
      res.end(data)
      return
    }

    res.writeHead(404)
    res.end('Not found')
  })

  await new Promise<void>(resolve => mockPinata.listen(0, '127.0.0.1', resolve))
  const pinataAddr = mockPinata.address()
  assert(pinataAddr && typeof pinataAddr === 'object')
  pinataBase = `http://127.0.0.1:${pinataAddr.port}`

  appServer = createApp(
    {
      MONGODB_URI: mongo.getUri(),
      JWT_SECRET,
      HOST: '127.0.0.1',
      PORT: 4000,
      WEB_ORIGIN: 'http://localhost:3000',
      TRUST_PROXY_HOPS: 0,
      PINATA_JWT: PINATA_TEST_JWT,
      PINATA_API_URL: pinataBase,
      PINATA_GATEWAY_URL: pinataBase,
      DOCUMENT_ENCRYPTION_KEY: DOC_KEY,
    },
  ).listen(0, '127.0.0.1')

  await new Promise<void>(resolve => appServer.once('listening', resolve))
  const appAddr = appServer.address()
  assert(appAddr && typeof appAddr === 'object')
  apiBase = `http://127.0.0.1:${appAddr.port}/api/v1`
})

after(async () => {
  await new Promise<void>((resolve, reject) => appServer.close(err => err ? reject(err) : resolve()))
  await new Promise<void>((resolve, reject) => mockPinata.close(err => err ? reject(err) : resolve()))
  await mongoose.disconnect()
  await mongo.stop()
})

test('Pinata IPFS encrypted document lifecycle (Aadhaar Card, PAN Card, Bank Statement), RBAC, tamper detection, and audit ledger', async () => {
  const borrower = await createAndLogin('Borrower', 'doc-borrower@sample.test', 'Doc Borrower')
  const otherBorrower = await createAndLogin('Borrower', 'doc-other@sample.test', 'Other Borrower')
  const lender = await createAndLogin('Lender', 'doc-lender@sample.test', 'Doc Lender A')
  const lenderB = await createAndLogin('Lender', 'doc-lender-b@sample.test', 'Doc Lender B')
  const admin = await createAndLogin('Admin', 'doc-admin@sample.test', 'Doc Admin')
  const auditor = await createAndLogin('Auditor', 'doc-auditor@sample.test', 'Doc Auditor')

  // Storage status exposes allowed extensions/MIME types without leaking secrets
  const statusRes = await fetch(`${apiBase}/documents/status`, {
    headers: { Authorization: `Bearer ${borrower.token}` },
  })
  assert.equal(statusRes.status, 200)
  const statusJson = await statusRes.json()
  assert.equal(statusJson.storageReady, true)
  assert.deepEqual(statusJson.allowedExtensions, ['.pdf', '.png', '.jpg', '.jpeg', '.webp'])
  assert.equal(JSON.stringify(statusJson).includes(PINATA_TEST_JWT), false)
  assert.equal(JSON.stringify(statusJson).includes(DOC_KEY), false)

  // Reject removed legacy document categories
  for (const removedType of ['Income Proof', 'Employment Proof', 'Loan Agreement', 'Supporting Document', 'Identity Document', 'Other']) {
    const legacyUpload = await uploadMultipart(borrower.token, 'sample.pdf', SYNTHETIC_BANK_PDF, 'application/pdf', {
      documentType: removedType,
    })
    assert.equal(legacyUpload.status, 400, `Expected 400 for removed documentType "${removedType}"`)
  }

  // Reject missing documentType
  const missingType = await uploadMultipart(borrower.token, 'sample.pdf', SYNTHETIC_BANK_PDF, 'application/pdf')
  assert.equal(missingType.status, 400)

  // Reject unsupported extensions (.exe, .txt, .csv), spoofed PDFs, and empty files
  const badExt = await uploadMultipart(borrower.token, 'malware.exe', Buffer.from('MZfake'), 'application/octet-stream', {
    documentType: 'Bank Statement',
  })
  assert.equal(badExt.status, 400)
  assert.equal(badExt.data.error.code, 'UNSUPPORTED_FILE_TYPE')

  const txtRejected = await uploadMultipart(borrower.token, 'notes.txt', Buffer.from('plain text'), 'text/plain', {
    documentType: 'Bank Statement',
  })
  assert.equal(txtRejected.status, 400)
  assert.equal(txtRejected.data.error.code, 'UNSUPPORTED_FILE_TYPE')

  const spoofedPdf = await uploadMultipart(borrower.token, 'fake.pdf', Buffer.from('not really a pdf'), 'application/pdf', {
    documentType: 'Bank Statement',
  })
  assert.equal(spoofedPdf.status, 400)
  assert.equal(spoofedPdf.data.error.code, 'INVALID_FILE_CONTENT')

  const emptyFile = await uploadMultipart(borrower.token, 'empty.pdf', Buffer.alloc(0), 'application/pdf', {
    documentType: 'Bank Statement',
  })
  assert.equal(emptyFile.status, 400)
  assert.equal(emptyFile.data.error.code, 'EMPTY_FILE')

  // Role-based upload restrictions: Lender and Auditor cannot upload
  assert.equal((await uploadMultipart(lender.token, 'lender.pdf', SYNTHETIC_BANK_PDF, 'application/pdf', { documentType: 'Bank Statement' })).status, 403)
  assert.equal((await uploadMultipart(auditor.token, 'auditor.pdf', SYNTHETIC_BANK_PDF, 'application/pdf', { documentType: 'Bank Statement' })).status, 403)

  // Upload all 3 allowed document types independently: Aadhaar PNG, PAN JPEG, Bank Statement PDF
  const aadhaarUpload = await uploadMultipart(borrower.token, 'masked_aadhaar_sample.png', SYNTHETIC_AADHAAR_PNG, 'image/png', {
    documentType: 'Aadhaar Card',
  })
  assert.equal(aadhaarUpload.status, 201)
  const aadhaarDoc = aadhaarUpload.data.document
  assert.equal(aadhaarDoc.documentType, 'Aadhaar Card')
  assert.equal(aadhaarDoc.mimeType, 'image/png')
  assert.equal(lastUploadedPayload?.bytes.includes(Buffer.from('SYNTHETIC_MASKED_AADHAAR')), false)

  const panUpload = await uploadMultipart(borrower.token, 'masked_pan_sample.jpg', SYNTHETIC_PAN_JPEG, 'image/jpeg', {
    documentType: 'PAN Card',
  })
  assert.equal(panUpload.status, 201)
  const panDoc = panUpload.data.document
  assert.equal(panDoc.documentType, 'PAN Card')
  assert.equal(panDoc.mimeType, 'image/jpeg')
  assert.equal(lastUploadedPayload?.bytes.includes(Buffer.from('SYNTHETIC_MASKED_PAN')), false)

  const bankUpload = await uploadMultipart(borrower.token, 'bank_statement_sample.pdf', SYNTHETIC_BANK_PDF, 'application/pdf', {
    documentType: 'Bank Statement',
  })
  assert.equal(bankUpload.status, 201)
  const uploadedDoc = bankUpload.data.document
  assert.equal(uploadedDoc.documentType, 'Bank Statement')
  assert(uploadedDoc.documentId.startsWith('DOC-'))
  assert(uploadedDoc.ipfsCid.startsWith('bafkrei'))
  assert.equal(uploadedDoc.encryptionAlgorithm, 'aes-256-gcm')
  assert.equal(uploadedDoc.initializationVector, undefined)
  assert.equal(uploadedDoc.authenticationTag, undefined)

  // Verify plaintext NEVER reached Pinata / IPFS!
  assert(lastUploadedPayload, 'Mock Pinata should have received payload')
  assert.equal(lastUploadedPayload.bytes.includes(Buffer.from('SECRET_BAL_98765')), false)
  assert.equal(lastUploadedPayload.bytes.subarray(0, 5).toString('ascii') === '%PDF-', false)
  assert.equal(lastUploadedPayload.metadata.includes('bank_statement_sample.pdf'), false)

  const expectedEncryptedHash = createHash('sha256').update(lastUploadedPayload.bytes).digest('hex')
  const expectedOriginalHash = createHash('sha256').update(SYNTHETIC_BANK_PDF).digest('hex')
  assert.equal(uploadedDoc.encryptedFileHash, expectedEncryptedHash)
  assert.equal(uploadedDoc.originalFileHash, expectedOriginalHash)

  // Retrieve & decrypt all 3 uploaded documents and confirm byte-for-byte parity
  for (const [doc, expectedBytes] of [
    [aadhaarDoc, SYNTHETIC_AADHAAR_PNG],
    [panDoc, SYNTHETIC_PAN_JPEG],
    [uploadedDoc, SYNTHETIC_BANK_PDF],
  ] as const) {
    const dl = await fetch(`${apiBase}/documents/${doc.documentId}/download`, {
      headers: { Authorization: `Bearer ${borrower.token}` },
    })
    assert.equal(dl.status, 200)
    assert.deepEqual(Buffer.from(await dl.arrayBuffer()), expectedBytes)
    assert.equal(dl.headers.get('x-document-cid'), doc.ipfsCid)
  }

  // Verify MongoDB document does NOT contain plaintext bytes or encryption keys
  const rawMongoDoc = await Document.findOne({ documentId: uploadedDoc.documentId }).lean()
  assert(rawMongoDoc)
  assert.equal('encryptionKey' in rawMongoDoc, false)
  assert.equal('dek' in rawMongoDoc, false)

  // Unauthorized document access
  assert.equal((await fetch(`${apiBase}/documents`)).status, 401)
  assert.equal((await fetch(`${apiBase}/documents/${uploadedDoc.documentId}`, {
    headers: { Authorization: `Bearer ${otherBorrower.token}` },
  })).status, 404)
  assert.equal((await fetch(`${apiBase}/documents/${uploadedDoc.documentId}`, {
    headers: { Authorization: `Bearer ${lender.token}` },
  })).status, 403)

  // Integrity verification succeeds and explicitly sets identityAuthenticityVerified: false
  const verifyRes = await fetch(`${apiBase}/documents/${aadhaarDoc.documentId}/verify`, {
    headers: { Authorization: `Bearer ${borrower.token}` },
  })
  assert.equal(verifyRes.status, 200)
  const verifyData = await verifyRes.json()
  assert.equal(verifyData.valid, true)
  assert.equal(verifyData.encryptedHashMatch, true)
  assert.equal(verifyData.authTagValid, true)
  assert.equal(verifyData.originalHashMatch, true)
  assert.equal(verifyData.verificationStatus, 'Verified')
  assert.equal(verifyData.identityAuthenticityVerified, false)
  assert(verifyData.message.toLowerCase().includes('does not verify'))

  // Loan-document association with all 3 document types
  const loanBody = {
    occupation: 'Technology',
    employment: 'Salaried',
    income: 52000,
    expense: 27000,
    debt: 7500,
    history: 'Good',
    stability: 'Stable',
    amount: 100000,
    tenure: 12,
    purpose: 'Home improvement',
    documentIds: [aadhaarDoc.documentId, panDoc.documentId, uploadedDoc.documentId],
  }
  const stealLoan = await fetch(`${apiBase}/loans`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${otherBorrower.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(loanBody),
  })
  assert.equal(stealLoan.status, 400)

  // Borrower cannot self-assign a lender on loan submission
  const selfAssignLoan = await fetch(`${apiBase}/loans`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${borrower.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...loanBody, assignedLenderId: lender.userId }),
  })
  assert.equal(selfAssignLoan.status, 400)

  const loanRes = await fetch(`${apiBase}/loans`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${borrower.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(loanBody),
  })
  assert.equal(loanRes.status, 201)
  const loanData = await loanRes.json()
  assert.equal(loanData.loan.documentIds.length, 3)
  assert.equal(loanData.loan.assignedLenderId, null)
  const savedLoan = await Loan.findById(loanData.loan.id).lean()
  assert(savedLoan)

  // Unassigned loan docs MUST remain hidden from arbitrary Lenders
  assert.deepEqual((await (await fetch(`${apiBase}/documents`, { headers: { Authorization: `Bearer ${lender.token}` } })).json()).documents, [])
  assert.equal((await fetch(`${apiBase}/documents/${uploadedDoc.documentId}`, { headers: { Authorization: `Bearer ${lender.token}` } })).status, 403)
  assert.equal((await fetch(`${apiBase}/documents/${uploadedDoc.documentId}/download`, { headers: { Authorization: `Bearer ${lender.token}` } })).status, 403)
  assert.equal((await fetch(`${apiBase}/documents/${uploadedDoc.documentId}/verify`, { headers: { Authorization: `Bearer ${lender.token}` } })).status, 403)

  // Only Admin can assign loans; assigning a non-Lender is rejected
  for (const deniedToken of [borrower.token, lender.token, auditor.token]) {
    assert.equal((await fetch(`${apiBase}/loans/${loanData.loan.id}/assign`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${deniedToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ lenderId: lender.userId }),
    })).status, 403)
  }
  assert.equal((await fetch(`${apiBase}/loans/${loanData.loan.id}/assign`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${admin.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ lenderId: auditor.userId }),
  })).status, 400)

  // Admin assigns Loan 1 to Lender A
  const assignA = await fetch(`${apiBase}/loans/${loanData.loan.id}/assign`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${admin.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ lenderId: lender.userId }),
  })
  assert.equal(assignA.status, 200)
  assert.equal((await assignA.json()).loan.assignedLenderId, lender.userId)

  // Other Borrower uploads a doc and submits Loan 2, assigned by Admin to Lender B
  const otherBankUpload = await uploadMultipart(otherBorrower.token, 'other_bank.pdf', SYNTHETIC_BANK_PDF, 'application/pdf', {
    documentType: 'Bank Statement',
  })
  assert.equal(otherBankUpload.status, 201)
  const otherDoc = otherBankUpload.data.document
  const loan2Res = await fetch(`${apiBase}/loans`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${otherBorrower.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...loanBody, documentIds: [otherDoc.documentId] }),
  })
  assert.equal(loan2Res.status, 201)
  const loan2Id = (await loan2Res.json()).loan.id as string
  const assignB = await fetch(`${apiBase}/loans/${loan2Id}/assign`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${admin.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ lenderId: lenderB.userId }),
  })
  assert.equal(assignB.status, 200)

  // Lender A accesses Loan 1 docs (3) and is DENIED on Loan 2 doc
  const lenderAList = await (await fetch(`${apiBase}/documents`, { headers: { Authorization: `Bearer ${lender.token}` } })).json()
  assert.equal(lenderAList.documents.length, 3)
  assert.equal((await fetch(`${apiBase}/documents/${uploadedDoc.documentId}`, { headers: { Authorization: `Bearer ${lender.token}` } })).status, 200)
  assert.equal((await fetch(`${apiBase}/documents/${uploadedDoc.documentId}/download`, { headers: { Authorization: `Bearer ${lender.token}` } })).status, 200)
  assert.equal((await fetch(`${apiBase}/documents/${uploadedDoc.documentId}/verify`, { headers: { Authorization: `Bearer ${lender.token}` } })).status, 200)
  assert.equal((await fetch(`${apiBase}/documents/${otherDoc.documentId}`, { headers: { Authorization: `Bearer ${lender.token}` } })).status, 403)
  assert.equal((await fetch(`${apiBase}/documents/${otherDoc.documentId}/download`, { headers: { Authorization: `Bearer ${lender.token}` } })).status, 403)
  assert.equal((await fetch(`${apiBase}/documents/${otherDoc.documentId}/verify`, { headers: { Authorization: `Bearer ${lender.token}` } })).status, 403)
  assert.deepEqual((await (await fetch(`${apiBase}/documents?loanId=${loan2Id}`, { headers: { Authorization: `Bearer ${lender.token}` } })).json()).documents, [])

  // Lender B accesses Loan 2 doc (1) and is DENIED on Loan 1 docs
  const lenderBList = await (await fetch(`${apiBase}/documents`, { headers: { Authorization: `Bearer ${lenderB.token}` } })).json()
  assert.equal(lenderBList.documents.length, 1)
  assert.equal(lenderBList.documents[0].documentId, otherDoc.documentId)
  assert.equal((await fetch(`${apiBase}/documents/${otherDoc.documentId}/download`, { headers: { Authorization: `Bearer ${lenderB.token}` } })).status, 200)
  assert.equal((await fetch(`${apiBase}/documents/${uploadedDoc.documentId}`, { headers: { Authorization: `Bearer ${lenderB.token}` } })).status, 403)
  assert.equal((await fetch(`${apiBase}/documents/${uploadedDoc.documentId}/download`, { headers: { Authorization: `Bearer ${lenderB.token}` } })).status, 403)
  assert.equal((await fetch(`${apiBase}/documents/${uploadedDoc.documentId}/verify`, { headers: { Authorization: `Bearer ${lenderB.token}` } })).status, 403)

  // Lenders cannot archive documents
  assert.equal((await fetch(`${apiBase}/documents/${uploadedDoc.documentId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${lender.token}` } })).status, 403)

  // Auditor read-only metadata without PII filenames or owner IDs
  const auditorList = await fetch(`${apiBase}/documents`, {
    headers: { Authorization: `Bearer ${auditor.token}` },
  })
  assert.equal(auditorList.status, 200)
  const auditorDocs = (await auditorList.json()).documents
  assert.equal(auditorDocs.length, 4)
  for (const ad of auditorDocs) {
    assert.equal(ad.ownerId, undefined)
    assert.equal(ad.documentName.includes('masked_aadhaar_sample'), false)
    assert.equal(ad.documentName.includes('masked_pan_sample'), false)
    assert.equal(ad.documentName.includes('bank_statement_sample'), false)
  }

  assert.equal((await fetch(`${apiBase}/documents/${uploadedDoc.documentId}/verify`, {
    headers: { Authorization: `Bearer ${auditor.token}` },
  })).status, 200)
  assert.equal((await fetch(`${apiBase}/documents/${uploadedDoc.documentId}/download`, {
    headers: { Authorization: `Bearer ${auditor.token}` },
  })).status, 403)
  assert.equal((await fetch(`${apiBase}/documents/${uploadedDoc.documentId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${auditor.token}` },
  })).status, 403)

  // Gateway failure handling
  gatewayStatusOverride = 503
  const gatewayFail = await fetch(`${apiBase}/documents/${uploadedDoc.documentId}/download`, {
    headers: { Authorization: `Bearer ${borrower.token}` },
  })
  assert.equal(gatewayFail.status, 502)
  assert.equal((await gatewayFail.json()).error.code, 'IPFS_GATEWAY_ERROR')
  gatewayStatusOverride = null

  // Tamper detection
  const originalEncrypted = ipfsStore.get(uploadedDoc.ipfsCid)!
  const tampered = Buffer.from(originalEncrypted)
  tampered[0] ^= 0xff
  ipfsStore.set(uploadedDoc.ipfsCid, tampered)
  const tamperVerify = await fetch(`${apiBase}/documents/${uploadedDoc.documentId}/verify`, {
    headers: { Authorization: `Bearer ${auditor.token}` },
  })
  assert.equal(tamperVerify.status, 200)
  assert.equal((await tamperVerify.json()).valid, false)
  ipfsStore.set(uploadedDoc.ipfsCid, originalEncrypted)

  // Archiving a loan-referenced doc preserves its IPFS pin
  const archiveRef = await fetch(`${apiBase}/documents/${uploadedDoc.documentId}?unpin=true`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${admin.token}` },
  })
  assert.equal(archiveRef.status, 200)
  assert.equal((await archiveRef.json()).unpinned, false)
  assert.equal(unpinnedCids.has(uploadedDoc.ipfsCid), false)

  // Archiving an unreferenced doc as Admin with unpin=true DOES unpin it
  const tempUpload = await uploadMultipart(borrower.token, 'temp_bank.pdf', SYNTHETIC_BANK_PDF, 'application/pdf', {
    documentType: 'Bank Statement',
  })
  assert.equal(tempUpload.status, 201)
  const tempDoc = tempUpload.data.document
  const archiveUnlinked = await fetch(`${apiBase}/documents/${tempDoc.documentId}?unpin=true`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${admin.token}` },
  })
  assert.equal(archiveUnlinked.status, 200)
  assert.equal((await archiveUnlinked.json()).unpinned, true)
  assert.equal(unpinnedCids.has(tempDoc.ipfsCid), true)

  // Audit ledger verification & zero PII/secret leakage
  const docAuditEvents = await AuditLog.find({ entityType: 'Document' }).lean()
  const actions = new Set(docAuditEvents.map(e => e.action))
  assert(actions.has('DOCUMENT_UPLOADED'))
  assert(actions.has('DOCUMENT_RETRIEVED'))
  assert(actions.has('DOCUMENT_VERIFIED'))
  assert(actions.has('DOCUMENT_VERIFICATION_FAILED'))
  assert(actions.has('DOCUMENT_ARCHIVED'))

  const auditDump = JSON.stringify(docAuditEvents)
  assert.equal(auditDump.includes(DOC_KEY), false)
  assert.equal(auditDump.includes(PINATA_TEST_JWT), false)
  assert.equal(auditDump.includes('SECRET_BAL_98765'), false)
  assert.equal(auditDump.includes('SYNTHETIC_MASKED_AADHAAR'), false)
  assert.equal(auditDump.includes('SYNTHETIC_MASKED_PAN'), false)
  assert.equal(auditDump.includes('initializationVector'), false)
  assert.equal(auditDump.includes('authenticationTag'), false)

  const loanAssignAudit = await AuditLog.find({ action: 'LOAN_ASSIGNED' }).lean()
  assert.equal(loanAssignAudit.length, 2)

  const chainCheck = await verifyAuditChain()
  assert.equal(chainCheck.valid, true)
})

test('one-time Admin bootstrap creates initial Admin only when zero Admins exist', async () => {
  await User.deleteMany({ role: 'Admin' })
  const bootstrapPw = 'BootstrapAdmin!' + randomBytes(8).toString('hex')
  const first = await bootstrapInitialAdmin({
    BOOTSTRAP_ADMIN_EMAIL: 'initial-admin@sample.test',
    BOOTSTRAP_ADMIN_NAME: 'Initial Admin',
    BOOTSTRAP_ADMIN_PASSWORD: bootstrapPw,
  })
  assert.equal(first.created, true)
  assert.equal(JSON.stringify(first).includes(bootstrapPw), false)

  const second = await bootstrapInitialAdmin({
    BOOTSTRAP_ADMIN_EMAIL: 'second-admin@sample.test',
    BOOTSTRAP_ADMIN_NAME: 'Second Admin',
    BOOTSTRAP_ADMIN_PASSWORD: bootstrapPw,
  })
  assert.equal(second.created, false)
  assert.equal(second.reason, 'admin_already_exists')

  const chainCheck = await verifyAuditChain()
  assert.equal(chainCheck.valid, true)
})

test('CID-change demo: modified content changes original hash and CID, and random IV changes CID on identical re-upload', async () => {
  const borrower = await createAndLogin('Borrower', 'cid-demo@sample.test', 'CID Demo Borrower')

  const docA = await uploadMultipart(borrower.token, 'statement-v1.pdf', SYNTHETIC_BANK_PDF, 'application/pdf', {
    documentType: 'Bank Statement',
  })
  assert.equal(docA.status, 201)
  const recordA = (docA.data as { document: { documentId: string; ipfsCid: string; gatewayUrl: string; encryptionStatus: string; originalFileHash: string; encryptedFileHash: string } }).document
  assert.equal(recordA.encryptionStatus, 'Encrypted (AES-256-GCM)')
  assert.equal(recordA.gatewayUrl, `${pinataBase}/ipfs/${recordA.ipfsCid}`)
  assert.equal(JSON.stringify(recordA).includes(PINATA_TEST_JWT), false)
  assert.equal(JSON.stringify(recordA).includes(DOC_KEY), false)

  // Re-upload identical file: original hash matches, random IV gives different ciphertext and CID
  const docASame = await uploadMultipart(borrower.token, 'statement-v1-copy.pdf', SYNTHETIC_BANK_PDF, 'application/pdf', {
    documentType: 'Bank Statement',
  })
  assert.equal(docASame.status, 201)
  const recordASame = (docASame.data as { document: { ipfsCid: string; originalFileHash: string; encryptedFileHash: string } }).document
  assert.equal(recordASame.originalFileHash, recordA.originalFileHash)
  assert.notEqual(recordASame.encryptedFileHash, recordA.encryptedFileHash)
  assert.notEqual(recordASame.ipfsCid, recordA.ipfsCid)

  // Upload modified file (1 byte changed): original hash, encrypted hash, and CID all differ
  const modifiedPdf = Buffer.from(SYNTHETIC_BANK_PDF.toString('utf8').replace('98765', '98766'))
  const docB = await uploadMultipart(borrower.token, 'statement-v2.pdf', modifiedPdf, 'application/pdf', {
    documentType: 'Bank Statement',
  })
  assert.equal(docB.status, 201)
  const recordB = (docB.data as { document: { ipfsCid: string; originalFileHash: string; encryptedFileHash: string } }).document
  assert.notEqual(recordB.originalFileHash, recordA.originalFileHash)
  assert.notEqual(recordB.encryptedFileHash, recordA.encryptedFileHash)
  assert.notEqual(recordB.ipfsCid, recordA.ipfsCid)

  // Verify gatewayUrl on /verify and confirm loan submission links borrower ObjectId
  const verifyRes = await fetch(`${apiBase}/documents/${recordA.documentId}/verify`, {
    headers: { Authorization: `Bearer ${borrower.token}` },
  })
  assert.equal(verifyRes.status, 200)
  const verifyJson = await verifyRes.json() as { valid: boolean; gatewayUrl: string }
  assert.equal(verifyJson.valid, true)
  assert.equal(verifyJson.gatewayUrl, `${pinataBase}/ipfs/${recordA.ipfsCid}`)

  const loanRes = await fetch(`${apiBase}/loans`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${borrower.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      occupation: 'Engineer',
      employment: 'Salaried',
      income: 90000,
      expense: 25000,
      debt: 5000,
      history: 'Always on time',
      stability: 'High',
      amount: 150000,
      tenure: 24,
      purpose: 'Education',
      documentIds: [recordA.documentId],
    }),
  })
  assert.equal(loanRes.status, 201)
  const loanJson = await loanRes.json() as { loan: { id: string } }
  const savedLoan = await Loan.findById(loanJson.loan.id).lean()
  assert(savedLoan)
  assert.equal(String(savedLoan.borrower), borrower.userId)
  assert.equal(String(savedLoan.borrower).length, 24)
})
