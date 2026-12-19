import assert from 'node:assert/strict'
import type { Server } from 'node:http'
import { after, before, test } from 'node:test'
import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken'
import mongoose from 'mongoose'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { createApp } from '../src/app.js'
import { connectDatabase } from '../src/config/database.js'
import { AuditLog, User } from '../src/models/index.js'

const JWT_SECRET = 'lender-provisioning-test-secret-'.repeat(3)
const ADMIN_PASS = 'AdminTestPass#2026!'
const SUPPLIED_TEMP_PASS = 'TempLender#2026!'
const NEW_LENDER_PASS = 'FinalLenderPass#2026!'
const BORROWER_PASS = 'BorrowerPass#2026!'

let mongo: MongoMemoryServer
let server: Server
let apiBase: string

async function jsonReq(path: string, method: string, body?: object, token?: string) {
  const res = await fetch(`${apiBase}${path}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  return { status: res.status, data: await res.json() as Record<string, any> }
}

before(async () => {
  mongo = await MongoMemoryServer.create()
  await connectDatabase(mongo.getUri())
  server = createApp(
    {
      MONGODB_URI: mongo.getUri(),
      JWT_SECRET,
      HOST: '127.0.0.1',
      PORT: 4000,
      WEB_ORIGIN: 'http://localhost:3000',
      TRUST_PROXY_HOPS: 0,
    },
  ).listen(0, '127.0.0.1')
  await new Promise<void>(resolve => server.once('listening', resolve))
  const addr = server.address()
  assert(addr && typeof addr === 'object')
  apiBase = `http://127.0.0.1:${addr.port}/api/v1`
})

after(async () => {
  await new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve()))
  await mongoose.disconnect()
  await mongo.stop()
})

test('Admin-created Lender lifecycle: RBAC, hashing, duplicate emails, forced first-login password change, and Borrower intact', async () => {
  const admin = await User.create({
    name: 'Test Admin',
    email: 'lender-test-admin@sample.test',
    phone: '+91 98000 00001',
    passwordHash: await bcrypt.hash(ADMIN_PASS, 4),
    role: 'Admin',
    status: 'Active',
  })
  const auditor = await User.create({
    name: 'Test Auditor',
    email: 'lender-test-auditor@sample.test',
    passwordHash: await bcrypt.hash(ADMIN_PASS, 4),
    role: 'Auditor',
    status: 'Active',
  })
  const adminToken = jwt.sign({}, JWT_SECRET, {
    subject: admin.id,
    issuer: 'smartlend-api',
    audience: 'smartlend-web',
    expiresIn: '15m',
  })
  const auditorToken = jwt.sign({}, JWT_SECRET, {
    subject: auditor.id,
    issuer: 'smartlend-api',
    audience: 'smartlend-web',
    expiresIn: '15m',
  })

  // 1. Unauthenticated creation is blocked (401)
  const unauth = await jsonReq('/admin/lenders', 'POST', {
    name: 'Blocked Lender',
    email: 'blocked-lender@sample.test',
    phone: '+91 98000 11111',
    role: 'Lender',
  })
  assert.equal(unauth.status, 401)

  // 2. Public registration still blocks Lender and Admin roles (400)
  for (const blockedRole of ['Lender', 'Admin']) {
    const pub = await jsonReq('/auth/register', 'POST', {
      name: 'Public Escalation',
      email: `pub-${blockedRole.toLowerCase()}@sample.test`,
      phone: '+91 98000 11112',
      password: BORROWER_PASS,
      role: blockedRole,
    })
    assert.equal(pub.status, 400)
  }

  // 3. Existing Borrower registration & direct login remain intact
  const borrowerReg = await jsonReq('/auth/register', 'POST', {
    name: 'Test Borrower',
    email: 'lender-test-borrower@sample.test',
    phone: '+91 98000 11113',
    password: BORROWER_PASS,
    role: 'Borrower',
  })
  assert.equal(borrowerReg.status, 201)
  assert.equal(borrowerReg.data.user.role, 'Borrower')
  assert.equal(borrowerReg.data.user.mustChangePassword, false)
  const borrowerToken = borrowerReg.data.accessToken as string

  const borrowerLogin = await jsonReq('/auth/login', 'POST', {
    email: 'lender-test-borrower@sample.test',
    password: BORROWER_PASS,
    role: 'Borrower',
  })
  assert.equal(borrowerLogin.status, 200)
  assert.equal(borrowerLogin.data.user.role, 'Borrower')
  assert.ok(borrowerLogin.data.accessToken)

  // 4. Non-Admin roles (Borrower, Auditor) cannot call POST /admin/lenders (403)
  for (const token of [borrowerToken, auditorToken]) {
    const denied = await jsonReq(
      '/admin/lenders',
      'POST',
      { name: 'Nope', email: 'nope-lender@sample.test', phone: '+91 98000 11114', role: 'Lender' },
      token,
    )
    assert.equal(denied.status, 403)
  }

  // 5. Reject non-Lender role values (400)
  for (const badRole of ['Admin', 'Borrower', 'Auditor']) {
    const bad = await jsonReq(
      '/admin/lenders',
      'POST',
      { name: 'Wrong Role', email: 'wrong-role@sample.test', phone: '+91 98000 11115', role: badRole },
      adminToken,
    )
    assert.equal(bad.status, 400)
  }

  // 6. Admin creates Lender with server-generated temporary password
  const autoRes = await jsonReq(
    '/admin/lenders',
    'POST',
    {
      name: 'Priya Lender',
      email: 'Priya.Lender@Sample.test',
      phone: '+91 98000 22221',
      role: 'Lender',
    },
    adminToken,
  )
  assert.equal(autoRes.status, 201)
  assert.equal(autoRes.data.user.email, 'priya.lender@sample.test')
  assert.equal(autoRes.data.user.role, 'Lender')
  assert.equal(autoRes.data.user.mustChangePassword, true)
  assert.equal(autoRes.data.user.passwordHash, undefined)
  const generatedTemp = autoRes.data.temporaryPassword as string
  assert(typeof generatedTemp === 'string' && generatedTemp.length >= 16)

  // Stored in existing users collection with bcrypt hash (never plaintext)
  const dbLender = await User.findOne({ email: 'priya.lender@sample.test' }).select('+passwordHash').orFail()
  assert.equal(User.collection.collectionName, 'users')
  assert.equal(dbLender.role, 'Lender')
  assert.equal(dbLender.mustChangePassword, true)
  assert.notEqual(dbLender.passwordHash, generatedTemp)
  assert(dbLender.passwordHash.startsWith('$2'))
  assert.equal(await bcrypt.compare(generatedTemp, dbLender.passwordHash), true)

  // Audit log must never contain the temporary password
  const createdAudit = await AuditLog.findOne({ action: 'ADMIN_LENDER_CREATED', entityId: dbLender.id }).lean()
  assert(createdAudit)
  assert.equal(JSON.stringify(createdAudit).includes(generatedTemp), false)

  // 7. Admin creates Lender with supplied temporary password (must NOT echo password in response)
  const suppliedRes = await jsonReq(
    '/admin/lenders',
    'POST',
    {
      name: 'Arjun Lender',
      email: 'arjun.lender@sample.test',
      phone: '+91 98000 22222',
      password: SUPPLIED_TEMP_PASS,
      role: 'Lender',
    },
    adminToken,
  )
  assert.equal(suppliedRes.status, 201)
  assert.equal(suppliedRes.data.temporaryPassword, undefined)
  assert.equal(JSON.stringify(suppliedRes.data).includes(SUPPLIED_TEMP_PASS), false)
  assert.equal(suppliedRes.data.user.role, 'Lender')
  assert.equal(suppliedRes.data.user.mustChangePassword, true)

  // 8. Duplicate email (exact and mixed case) is rejected with 409 EMAIL_EXISTS
  const dup = await jsonReq(
    '/admin/lenders',
    'POST',
    {
      name: 'Duplicate Lender',
      email: 'PRIYA.LENDER@sample.test',
      phone: '+91 98000 22223',
      role: 'Lender',
    },
    adminToken,
  )
  assert.equal(dup.status, 409)
  assert.equal(dup.data.error.code, 'EMAIL_EXISTS')

  // 9. First login: Lender logs in with temporary password, blocked from APIs until changed
  const firstLogin = await jsonReq('/auth/login', 'POST', {
    email: 'priya.lender@sample.test',
    password: generatedTemp,
    role: 'Lender',
  })
  assert.equal(firstLogin.status, 200)
  assert.equal(firstLogin.data.user.role, 'Lender')
  assert.equal(firstLogin.data.user.mustChangePassword, true)
  const firstToken = firstLogin.data.accessToken as string

  for (const protectedPath of ['/loans', '/documents', '/audit-logs', '/users']) {
    const blocked = await jsonReq(protectedPath, 'GET', undefined, firstToken)
    assert.equal(blocked.status, 403)
    assert.equal(blocked.data.error.code, 'PASSWORD_CHANGE_REQUIRED')
  }

  // Wrong current password rejected
  const badCurrent = await jsonReq(
    '/auth/change-password',
    'POST',
    { currentPassword: 'WrongTempPassword123', newPassword: NEW_LENDER_PASS },
    firstToken,
  )
  assert.equal(badCurrent.status, 400)
  assert.equal(badCurrent.data.error.code, 'INVALID_CURRENT_PASSWORD')

  // Reusing temporary password rejected
  const reuseTemp = await jsonReq(
    '/auth/change-password',
    'POST',
    { currentPassword: generatedTemp, newPassword: generatedTemp },
    firstToken,
  )
  assert.equal(reuseTemp.status, 400)

  // Valid password change succeeds and clears mustChangePassword
  const changed = await jsonReq(
    '/auth/change-password',
    'POST',
    { currentPassword: generatedTemp, newPassword: NEW_LENDER_PASS },
    firstToken,
  )
  assert.equal(changed.status, 200)
  assert.equal(changed.data.user.mustChangePassword, false)
  const activeLenderToken = changed.data.accessToken as string

  const changedAudit = await AuditLog.findOne({ action: 'PASSWORD_CHANGED', entityId: dbLender.id }).lean()
  assert(changedAudit)
  assert.equal(JSON.stringify(changedAudit).includes(generatedTemp), false)
  assert.equal(JSON.stringify(changedAudit).includes(NEW_LENDER_PASS), false)

  // Old temporary password no longer works
  const oldLogin = await jsonReq('/auth/login', 'POST', {
    email: 'priya.lender@sample.test',
    password: generatedTemp,
    role: 'Lender',
  })
  assert.equal(oldLogin.status, 401)

  // New password logs in normally
  const newLogin = await jsonReq('/auth/login', 'POST', {
    email: 'priya.lender@sample.test',
    password: NEW_LENDER_PASS,
    role: 'Lender',
  })
  assert.equal(newLogin.status, 200)
  assert.equal(newLogin.data.user.mustChangePassword, false)

  // 10. Lender permissions enforced: allowed on /loans & /documents, blocked on Admin & Borrower-only routes
  assert.equal((await jsonReq('/loans', 'GET', undefined, activeLenderToken)).status, 200)
  assert.equal((await jsonReq('/documents', 'GET', undefined, activeLenderToken)).status, 200)
  assert.equal((await jsonReq('/users', 'GET', undefined, activeLenderToken)).status, 403)
  assert.equal(
    (await jsonReq('/admin/lenders', 'POST', { name: 'Escalate', email: 'esc@sample.test', phone: '+91 98000 33333', role: 'Lender' }, activeLenderToken)).status,
    403,
  )
  assert.equal(
    (await jsonReq('/loans', 'POST', { occupation: 'Dev', employment: 'Salaried', income: 50000, expense: 10000, debt: 0, history: 'Always on time', stability: 'High', amount: 50000, tenure: 12, purpose: 'Test' }, activeLenderToken)).status,
    403,
  )
})

test('Admin-only Lender password reset updates existing user in place without duplicates and forces first-login change', async () => {
  const admin = await User.findOne({ email: 'lender-test-admin@sample.test' }).orFail()
  const borrower = await User.findOne({ email: 'lender-test-borrower@sample.test' }).orFail()
  const auditor = await User.findOne({ email: 'lender-test-auditor@sample.test' }).orFail()
  const sign = (id: string) => jwt.sign({}, JWT_SECRET, {
    subject: id,
    issuer: 'smartlend-api',
    audience: 'smartlend-web',
    expiresIn: '15m',
  })
  const adminToken = sign(admin.id)
  const borrowerToken = sign(borrower.id)
  const auditorToken = sign(auditor.id)

  // Seed existing active Lender matching testlender@example.com
  const existingPass = 'ExistingLenderPass#2026!'
  const existingLender = await User.create({
    name: 'Test Lender',
    email: 'testlender@example.com',
    phone: '+91 98000 55555',
    passwordHash: await bcrypt.hash(existingPass, 4),
    role: 'Lender',
    status: 'Active',
    mustChangePassword: false,
    passwordChangedAt: new Date('2026-01-15T10:00:00.000Z'),
  })
  const lenderOldToken = sign(existingLender.id)

  // 1. Unauthenticated / non-Admin calls are rejected
  assert.equal((await jsonReq(`/admin/lenders/${existingLender.id}/reset-password`, 'POST', {})).status, 401)
  assert.equal((await jsonReq(`/admin/lenders/${existingLender.id}/reset-password`, 'POST', {}, borrowerToken)).status, 403)
  assert.equal((await jsonReq(`/admin/lenders/${existingLender.id}/reset-password`, 'POST', {}, auditorToken)).status, 403)
  assert.equal((await jsonReq(`/admin/lenders/${existingLender.id}/reset-password`, 'POST', {}, lenderOldToken)).status, 403)

  // 2. Non-Lender targets and missing IDs are rejected
  assert.equal((await jsonReq(`/admin/lenders/${borrower.id}/reset-password`, 'POST', {}, adminToken)).status, 400)
  assert.equal((await jsonReq('/admin/lenders/000000000000000000000000/reset-password', 'POST', {}, adminToken)).status, 404)

  // 3. Short supplied password is rejected (400)
  assert.equal((await jsonReq(`/admin/lenders/${existingLender.id}/reset-password`, 'POST', { password: 'short' }, adminToken)).status, 400)

  // 4. Admin resets password with server-generated temporary password
  const resetRes = await jsonReq(`/admin/lenders/${existingLender.id}/reset-password`, 'POST', {}, adminToken)
  assert.equal(resetRes.status, 200)
  assert.equal(resetRes.data.user.email, 'testlender@example.com')
  assert.equal(resetRes.data.user.mustChangePassword, true)
  const tempPass = resetRes.data.temporaryPassword as string
  assert(typeof tempPass === 'string' && tempPass.length >= 16)

  // No duplicate account created; hash updated; mustChangePassword=true; passwordChangedAt=null
  assert.equal(await User.countDocuments({ email: 'testlender@example.com' }), 1)
  const updated = await User.findById(existingLender._id).select('+passwordHash').orFail()
  assert.equal(updated.mustChangePassword, true)
  assert.equal(updated.passwordChangedAt, null)
  assert.notEqual(updated.passwordHash, tempPass)
  assert(updated.passwordHash.startsWith('$2'))
  assert.equal(await bcrypt.compare(tempPass, updated.passwordHash), true)
  assert.equal(await bcrypt.compare(existingPass, updated.passwordHash), false)

  // Audit log has no plaintext password
  const resetAudit = await AuditLog.findOne({ action: 'ADMIN_LENDER_PASSWORD_RESET', entityId: existingLender.id }).lean()
  assert(resetAudit)
  assert.equal(JSON.stringify(resetAudit).includes(tempPass), false)

  // Existing JWT is immediately blocked until password change completes
  const blocked = await jsonReq('/loans', 'GET', undefined, lenderOldToken)
  assert.equal(blocked.status, 403)
  assert.equal(blocked.data.error.code, 'PASSWORD_CHANGE_REQUIRED')

  // 5. Admin resets again with explicit supplied password (must NOT echo password)
  const suppliedReset = 'AdminSetTempPass#2026!'
  const resetSuppliedRes = await jsonReq(
    `/admin/lenders/${existingLender.id}/reset-password`,
    'POST',
    { password: suppliedReset },
    adminToken,
  )
  assert.equal(resetSuppliedRes.status, 200)
  assert.equal(resetSuppliedRes.data.temporaryPassword, undefined)
  assert.equal(JSON.stringify(resetSuppliedRes.data).includes(suppliedReset), false)
  assert.equal(await User.countDocuments({ email: 'testlender@example.com' }), 1)

  // 6. Lender logs in with temporary password and must change it before accessing /loans
  const firstLogin = await jsonReq('/auth/login', 'POST', {
    email: 'testlender@example.com',
    password: suppliedReset,
    role: 'Lender',
  })
  assert.equal(firstLogin.status, 200)
  assert.equal(firstLogin.data.user.mustChangePassword, true)
  const tempToken = firstLogin.data.accessToken as string
  assert.equal((await jsonReq('/loans', 'GET', undefined, tempToken)).status, 403)

  const changed = await jsonReq(
    '/auth/change-password',
    'POST',
    { currentPassword: suppliedReset, newPassword: 'BrandNewLenderPass#2026!' },
    tempToken,
  )
  assert.equal(changed.status, 200)
  assert.equal(changed.data.user.mustChangePassword, false)
  assert.equal((await jsonReq('/loans', 'GET', undefined, changed.data.accessToken as string)).status, 200)
})
