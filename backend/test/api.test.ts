import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import type { Server } from 'node:http'
import bcrypt from 'bcrypt'
import { Wallet } from 'ethers'
import jwt from 'jsonwebtoken'
import mongoose from 'mongoose'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { createApp } from '../src/app.js'
import { connectDatabase } from '../src/config/database.js'
import { AuditLog, Loan, User, WalletChallenge } from '../src/models/index.js'
import { AUDIT_GENESIS_HASH, computeAuditHash, recordAuditEvent, verifyAuditChain } from '../src/services/auditLedger.js'

let mongo: MongoMemoryServer
let server: Server
let base: string
const secret = 'integration-test-only-secret'.repeat(3)
const password = 'synthetic-password-demo'
const financials = { occupation: 'Technology', employment: 'Salaried', income: 52000, expense: 27000, debt: 7500, history: 'One recent late payment', stability: 'Stable', amount: 100000, tenure: 12, purpose: 'Personal expenses' }
async function call(path: string, { method = 'GET', body, token }: { method?: string; body?: object; token?: string } = {}) {
  const res = await fetch(`${base}/api/v1${path}`, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) })
  return { status: res.status, data: await res.json(), headers: res.headers }
}
async function staff(role: 'Lender' | 'Admin' | 'Auditor') {
  const email = `${role.toLowerCase()}@sample.test`
  await User.create({ name: `Demo ${role}`, email, passwordHash: await bcrypt.hash(password, 4), role })
  return (await call('/auth/login', { method: 'POST', body: { email, password, role } })).data.accessToken as string
}
before(async () => {
  mongo = await MongoMemoryServer.create()
  await connectDatabase(mongo.getUri())
  server = createApp({ MONGODB_URI: mongo.getUri(), JWT_SECRET: secret, HOST: '127.0.0.1', PORT: 4000, WEB_ORIGIN: 'http://localhost:8443', TRUST_PROXY_HOPS: 0 }).listen(0, '127.0.0.1')
  await new Promise<void>(resolve => server.once('listening', resolve))
  const addr = server.address()
  assert(addr && typeof addr === 'object')
  base = `http://127.0.0.1:${addr.port}`
})
after(async () => {
  if (server) await new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve()))
  await mongoose.disconnect()
  await mongo?.stop()
})
test('Phase 1: persisted accounts, role and ownership checks, and atomic decisions', async () => {
  assert.equal((await fetch(`${base}/readyz`)).status, 200)
  const attempt = await call('/auth/register', { method: 'POST', body: { name: 'Fake admin', email: 'escalation@sample.test', password, role: 'Admin' } })
  assert.equal(attempt.status, 400)
  const register = (name: string, email: string) => call('/auth/register', { method: 'POST', body: { name, email, password } })
  const one = await register('Demo One', 'ONE@sample.test')
  const two = await register('Demo Two', 'two@sample.test')
  assert.equal(one.status, 201)
  assert.equal(two.status, 201)
  assert.equal(one.data.user.role, 'Borrower')
  assert.equal(one.data.user.email, 'one@sample.test')
  assert.equal(one.data.user.passwordHash, undefined)
  assert.equal((await register('Duplicate', 'one@sample.test')).status, 409)
  const saved = await User.findById(one.data.user.id).select('+passwordHash').orFail()
  assert.notEqual(saved.passwordHash, password)
  assert(await bcrypt.compare(password, saved.passwordHash))
  assert.equal((await call('/auth/login', { method: 'POST', body: { email: saved.email, password: 'incorrect', role: 'Borrower' } })).status, 401)
  const token = one.data.accessToken, other = two.data.accessToken
  const lender = await staff('Lender'), admin = await staff('Admin'), auditor = await staff('Auditor')
  assert(lender && admin && auditor)
  assert.equal((await call('/me', { token })).data.user.id, saved.id)
  const expired = jwt.sign({}, secret, { subject: saved.id, issuer: 'smartlend-api', audience: 'smartlend-web', expiresIn: -1 })
  assert.equal((await call('/me', { token: expired })).status, 401)
  assert.equal((await call('/loans')).status, 401)
  assert.equal((await call('/loans', { method: 'POST', token, body: { ...financials, status: 'Approved' } })).status, 400)
  assert.equal((await call('/loans', { method: 'POST', token: lender, body: financials })).status, 403)
  const created = await call('/loans', { method: 'POST', token, body: financials })
  assert.equal(created.status, 201)
  const id = created.data.loan.id
  assert.equal(created.data.loan.status, 'Pending')
  assert.equal(await Loan.countDocuments({ borrower: saved.id }), 1)
  assert.equal((await call('/loans', { token: other })).data.loans.length, 0)
  assert.equal((await call(`/loans/${id}`, { token: other })).status, 404)
  assert.equal((await call(`/loans/${id}`, { token: admin })).status, 200)
  assert.equal((await call(`/loans/${id}`, { token: auditor })).data.loan.income, undefined)
  assert.equal((await call('/loans?status=Pending', { token: lender })).data.loans.length, 0)
  const lenderUser = await User.findOne({ role: 'Lender' }).orFail()
  assert.equal((await call(`/loans/${id}/assign`, { method: 'PATCH', token: admin, body: { lenderId: lenderUser.id } })).status, 200)
  assert.equal((await call('/loans?status=Pending', { token: lender })).data.loans[0].id, id)
  const decision = (token: string, status = 'Approved', reason = 'Demo budget reviewed') => call(`/loans/${id}/decision`, { method: 'PATCH', token, body: { status, reason } })
  assert.equal((await decision(token)).status, 403)
  assert.equal((await decision(admin)).status, 403)
  assert.equal((await decision(lender, 'Approved', '  ')).status, 400)
  const decisions = await Promise.all([decision(lender), decision(lender, 'Rejected')])
  assert.deepEqual(decisions.map(d => d.status).sort(), [200, 409])
  const winner = decisions.find(d => d.status === 200)!.data.loan
  assert.equal(winner.approved, winner.status === 'Approved' ? financials.amount : 0)
  assert.equal((await call(`/loans/${id}`, { token })).data.loan.status, winner.status)
  await User.updateOne({ _id: saved.id }, { status: 'Disabled' })
  assert.equal((await call('/me', { token })).status, 401)
})
test('wallet linking and login bind the signature, purpose and account, and consume nonces once', async () => {
  const wallet = Wallet.createRandom()
  const foreign = Wallet.createRandom()
  const register = await call('/auth/register', { method: 'POST', body: { name: 'Demo wallet', email: 'wallet@sample.test', password } })
  assert.equal(register.status, 201)
  const token = register.data.accessToken
  const link = await call('/auth/wallet/link/challenge', { method: 'POST', token, body: { address: wallet.address } })
  assert.equal(link.status, 200)
  const { nonce, message } = link.data
  const linkedSignature = await wallet.signMessage(message)
  const verify = (endpoint: string, body: object, bearer?: string) => call(`/auth/wallet/${endpoint}/verify`, { method: 'POST', token: bearer, body })
  assert.equal((await verify('login', { nonce, signature: linkedSignature })).status, 401)
  assert.equal((await verify('link', { nonce, signature: await foreign.signMessage(message) }, token)).status, 401)
  const linked = await verify('link', { nonce, signature: linkedSignature }, token)
  assert.equal(linked.status, 200)
  assert.equal(linked.data.user.walletAddress, wallet.address.toLowerCase())
  assert.equal((await verify('link', { nonce, signature: linkedSignature }, token)).status, 401)
  const challenge = () => call('/auth/wallet/login/challenge', { method: 'POST', body: { address: wallet.address } })
  const expired = (await challenge()).data
  await WalletChallenge.updateOne({ nonce: expired.nonce }, { expiresAt: new Date(Date.now() - 1000) })
  assert.equal((await verify('login', { nonce: expired.nonce, signature: await wallet.signMessage(expired.message) })).status, 401)
  const login = (await challenge()).data
  const signed = { nonce: login.nonce, signature: await wallet.signMessage(login.message) }
  const results = await Promise.all([verify('login', signed), verify('login', signed)])
  assert.deepEqual(results.map(r => r.status).sort(), [200, 401])
  assert.equal(results.find(r => r.status === 200)!.data.user.id, register.data.user.id)
})
test('simulated repayments deduct once, reject overpayments, and support tickets stay private', async () => {
  const tokenFor = async (role: 'Borrower' | 'Lender' | 'Admin', suffix: string) => {
    const user = await User.create({ name: `Demo ${suffix}`, email: `${suffix}@sample.test`, passwordHash: await bcrypt.hash(password, 4), role })
    return jwt.sign({}, secret, { subject: user.id, issuer: 'smartlend-api', audience: 'smartlend-web', expiresIn: '15m' })
  }
  const [borrower, other, lender, admin] = await Promise.all([tokenFor('Borrower', 'repaying'), tokenFor('Borrower', 'other-payer'), tokenFor('Lender', 'disbursing'), tokenFor('Admin', 'support-admin')])
  const { data: { loan } } = await call('/loans', { method: 'POST', token: borrower, body: financials })
  assert.equal(loan.recommendation.suggested, 70000)
  const repayLender = await User.findOne({ email: 'disbursing@sample.test' }).orFail()
  assert.equal((await call(`/loans/${loan.id}/assign`, { method: 'PATCH', token: admin, body: { lenderId: repayLender.id } })).status, 200)
  const disburse = (token: string) => call(`/loans/${loan.id}/disburse`, { method: 'POST', token })
  assert.equal((await disburse(lender)).status, 409)
  await call(`/loans/${loan.id}/decision`, { method: 'PATCH', token: lender, body: { status: 'Approved', reason: 'Demo approval' } })
  assert.equal((await disburse(borrower)).status, 403)
  assert.equal((await disburse(lender)).data.loan.outstanding, financials.amount)
  assert.equal((await disburse(lender)).status, 409)
  const requestId = crypto.randomUUID()
  const pay = (token: string, amount: number, id = requestId) => call(`/loans/${loan.id}/repayments`, { method: 'POST', token, body: { amount, requestId: id } })
  assert.equal((await pay(other, 5000)).status, 404)
  const payments = await Promise.all([pay(borrower, 5000), pay(borrower, 5000)])
  assert(payments.every(p => p.status === 200 && p.data.loan.outstanding === 95000 && p.data.loan.repayments.length === 1 && p.data.loan.schedule.paidThisMonth === 5000))
  assert.equal((await pay(borrower, 95001, crypto.randomUUID())).status, 409)
  const closed = await pay(borrower, 95000, crypto.randomUUID())
  assert.equal(closed.data.loan.outstanding, 0)
  assert.equal(closed.data.loan.schedule.nextDueDate, null)
  const ticket = await call('/support', { token: borrower, method: 'POST', body: { subject: 'Payment timing', message: 'How are due dates calculated?' } })
  assert.equal(ticket.status, 201)
  assert.equal((await call('/support', { token: other })).data.tickets.length, 0)
  const reply = (token: string) => call(`/support/${ticket.data.ticket.id}/reply`, { method: 'PATCH', token, body: { reply: 'Installments are monthly.' } })
  assert.equal((await reply(other)).status, 403)
  assert.equal((await reply(admin)).status, 200)
  assert.equal((await call('/support', { token: borrower })).data.tickets[0].reply, 'Installments are monthly.')
})
test('authentication requests are rate-limited and return safe error envelopes', async () => {
  let blocked = false
  for (let i = 0; i < 21; i++) {
    const result = await call('/auth/login', { method: 'POST', body: { unexpected: 'field' } })
    assert.equal(result.headers.get('cache-control'), 'no-store')
    if (result.status === 429) {
      assert.equal(result.data.error.code, 'RATE_LIMIT')
      blocked = true
      break
    }
    assert.equal(result.status, 400)
  }
  assert(blocked)
})
test('AI service integration persists predictions on loan submit and supports retry after failure', async () => {
  const { createServer } = await import('node:http')
  let shouldFail = true
  let lastAiPayload: Record<string, unknown> | null = null
  const aiServer = createServer(async (req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ status: 'ok', model_loaded: true, model_name: 'Random Forest', class_order: ['Low', 'Medium', 'High'] }))
      return
    }
    if (req.url === '/metrics') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({
        model_name: 'Random Forest',
        model_version: 'smartlend-multiclass-v1',
        dataset_version: 'smartlend-synthetic-inr-v1-10000',
        class_order: ['Low', 'Medium', 'High'],
        metrics: { macro_f1: 0.81, weighted_f1: 0.83, confusion_matrix: [[240, 35, 13], [42, 540, 67], [15, 68, 980]] },
      }))
      return
    }
    if (req.url === '/predict' && req.method === 'POST') {
      const chunks: Buffer[] = []
      for await (const chunk of req) chunks.push(chunk as Buffer)
      lastAiPayload = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>
      if (shouldFail) {
        res.writeHead(503, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ detail: 'Model warming up' }))
        return
      }
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({
        risk: 'Medium',
        predicted_class: 1,
        class_order: ['Low', 'Medium', 'High'],
        class_probabilities: { Low: 0.145, Medium: 0.61, High: 0.245 },
        confidence: 0.61,
        high_risk_probability: 0.245,
        probability: 0.245,
        probability_percent: 24.5,
        prediction: 1,
        model: 'Random Forest',
        model_version: 'smartlend-multiclass-v1',
        dataset_version: 'smartlend-synthetic-inr-v1-10000',
        derived_metrics: {
          estimated_new_emi_inr: 8885,
          debt_to_income_ratio: 0.3151,
          expense_to_income_ratio: 0.5192,
          loan_to_annual_income_ratio: 0.1603,
          savings_to_loan_ratio: 1.5,
          benchmark_apr_percent: 12,
        },
        explanations: [
          { feature: 'debt_to_income_ratio', label: 'Debt-to-income ratio', value: 0.3151, effect_pp: 3.1, importance: 0.24, direction: 'increases_risk' },
          { feature: 'repayment_history', label: 'Repayment history', value: 'Fair', effect_pp: 2.2, importance: 0.19, direction: 'increases_risk' },
        ],
        note: 'Prototype model trained exclusively on synthetic INR loan data.',
      }))
      return
    }
    res.writeHead(404).end()
  })
  await new Promise<void>(resolve => aiServer.listen(0, '127.0.0.1', resolve))
  const aiAddr = aiServer.address()
  assert(aiAddr && typeof aiAddr === 'object')
  const aiApp = createApp({
    MONGODB_URI: mongo.getUri(),
    JWT_SECRET: secret,
    HOST: '127.0.0.1',
    PORT: 4000,
    WEB_ORIGIN: 'http://localhost:8443',
    TRUST_PROXY_HOPS: 0,
    AI_SERVICE_URL: `http://127.0.0.1:${aiAddr.port}`,
  }).listen(0, '127.0.0.1')
  await new Promise<void>(resolve => aiApp.once('listening', resolve))
  const appAddr = aiApp.address()
  assert(appAddr && typeof appAddr === 'object')
  const apiBase = `http://127.0.0.1:${appAddr.port}/api/v1`

  try {
    const borrowerUser = await User.create({ name: 'AI Borrower', email: 'ai-borrower@sample.test', passwordHash: await bcrypt.hash(password, 4), role: 'Borrower' })
    const lenderUser = await User.create({ name: 'AI Lender', email: 'ai-lender@sample.test', passwordHash: await bcrypt.hash(password, 4), role: 'Lender' })
    const adminUser = await User.create({ name: 'AI Admin', email: 'ai-admin@sample.test', passwordHash: await bcrypt.hash(password, 4), role: 'Admin' })
    const borrowerToken = jwt.sign({}, secret, { subject: borrowerUser.id, issuer: 'smartlend-api', audience: 'smartlend-web', expiresIn: '15m' })
    const lenderToken = jwt.sign({}, secret, { subject: lenderUser.id, issuer: 'smartlend-api', audience: 'smartlend-web', expiresIn: '15m' })
    const adminToken = jwt.sign({}, secret, { subject: adminUser.id, issuer: 'smartlend-api', audience: 'smartlend-web', expiresIn: '15m' })

    // Client-submitted derived ratios must be rejected by strict schema validation
    const tamperedRes = await fetch(`${apiBase}/loans`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${borrowerToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...financials, debtToIncomeRatio: 0.01 }),
    })
    assert.equal(tamperedRes.status, 400)

    const createdRes = await fetch(`${apiBase}/loans`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${borrowerToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...financials,
        existingLoanCount: 1,
        latePaymentsLast12Months: 1,
        previousDefault: 'No',
        employmentDurationMonths: 36,
        savingsBalance: 150000,
      }),
    })
    assert.equal(createdRes.status, 201)
    const created = await createdRes.json()
    assert.equal(created.loan.riskAssessment.status, 'Failed')
    assert.equal(created.loan.risk, undefined)
    assert.equal(created.loan.derivedMetrics.estimatedNewEmiInr, 8885)
    assert.equal(created.loan.derivedMetrics.benchmarkAprPercent, 12)

    const assignAiRes = await fetch(`${apiBase}/loans/${created.loan.id}/assign`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ lenderId: lenderUser.id }),
    })
    assert.equal(assignAiRes.status, 200)

    shouldFail = false
    const retryRes = await fetch(`${apiBase}/loans/${created.loan.id}/assess`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${lenderToken}` },
    })
    assert.equal(retryRes.status, 200)
    const retried = await retryRes.json()
    assert.equal(retried.loan.riskAssessment.status, 'Completed')
    assert.equal(retried.loan.risk, 'Medium')
    assert.deepEqual(retried.loan.riskAssessment.classOrder, ['Low', 'Medium', 'High'])
    assert.equal(retried.loan.riskAssessment.classProbabilities.Medium, 0.61)
    assert.equal(retried.loan.riskAssessment.confidence, 0.61)
    assert.equal(retried.loan.riskAssessment.modelVersion, 'smartlend-multiclass-v1')
    assert.equal(retried.loan.riskAssessment.datasetVersion, 'smartlend-synthetic-inr-v1-10000')
    assert.equal(retried.loan.riskAssessment.explanations.length, 2)
    assert(lastAiPayload && !('debt_to_income_ratio' in lastAiPayload) && !('annual_interest_rate_percent' in lastAiPayload))

    const healthRes = await fetch(`${apiBase}/ai/health`, { headers: { Authorization: `Bearer ${lenderToken}` } })
    assert.equal(healthRes.status, 200)
    assert.equal((await healthRes.json()).model_loaded, true)

    const metricsRes = await fetch(`${apiBase}/ai/metrics`, { headers: { Authorization: `Bearer ${lenderToken}` } })
    assert.equal(metricsRes.status, 200)
    const metricsBody = await metricsRes.json()
    assert.equal(metricsBody.modelAvailable, true)
    assert.equal(metricsBody.datasetStats.totalRows, 10000)
    assert.deepEqual(metricsBody.datasetStats.classOrder, ['Low', 'Medium', 'High'])
  } finally {
    await new Promise<void>((resolve, reject) => aiApp.close(err => err ? reject(err) : resolve()))
    await new Promise<void>((resolve, reject) => aiServer.close(err => err ? reject(err) : resolve()))
  }
})

test('registration validation, cookie session restore/logout, CSRF checks, and 4-role RBAC matrix', async () => {
  const rbacServer = createApp({
    MONGODB_URI: mongo.getUri(),
    JWT_SECRET: secret,
    HOST: '127.0.0.1',
    PORT: 4000,
    WEB_ORIGIN: 'http://localhost:8443',
    TRUST_PROXY_HOPS: 0,
  }).listen(0, '127.0.0.1')
  await new Promise<void>(resolve => rbacServer.once('listening', resolve))
  const addr = rbacServer.address()
  assert(addr && typeof addr === 'object')
  const apiBase = `http://127.0.0.1:${addr.port}/api/v1`

  const req = async (
    path: string,
    opts: { method?: string; body?: object; token?: string; cookie?: string; headers?: Record<string, string> } = {},
  ) => {
    const res = await fetch(`${apiBase}${path}`, {
      method: opts.method ?? 'GET',
      headers: {
        ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
        ...(opts.cookie ? { Cookie: opts.cookie } : {}),
        ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
        ...(opts.headers ?? {}),
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    })
    return { status: res.status, data: await res.json(), headers: res.headers }
  }

  const extractCookie = (headers: Headers) => {
    const raw = headers.get('set-cookie') ?? ''
    const match = /fintrust_session=([^;]+)/.exec(raw)
    assert(match, `Expected fintrust_session cookie in Set-Cookie header, got: ${raw}`)
    return { raw, header: `fintrust_session=${match[1]}` }
  }

  try {
    // 1. Public registration validation & anti-privilege-escalation
    for (const badRole of ['Lender', 'Admin', 'Auditor']) {
      const blocked = await req('/auth/register', {
        method: 'POST',
        body: { name: 'Blocked Role', email: `bad-${badRole.toLowerCase()}@sample.test`, password, role: badRole },
      })
      assert.equal(blocked.status, 400)
    }
    assert.equal(
      (await req('/auth/register', { method: 'POST', body: { name: 'Short Pw', email: 'short@sample.test', password: 'short' } })).status,
      400,
    )
    assert.equal(
      (await req('/auth/register', { method: 'POST', body: { name: 'Bad Phone', email: 'badphone@sample.test', phone: 'abc', password } })).status,
      400,
    )

    const reg = await req('/auth/register', {
      method: 'POST',
      body: {
        name: 'Aarav Borrower',
        email: 'rbac-borrower@sample.test',
        phone: '+91 90000 11111',
        role: 'Borrower',
        password,
      },
    })
    assert.equal(reg.status, 201)
    assert.equal(reg.data.user.role, 'Borrower')
    assert.equal(reg.data.user.phone, '+91 90000 11111')
    const regCookie = extractCookie(reg.headers)
    assert(regCookie.raw.includes('HttpOnly'))

    // 2. Cookie session restoration & CSRF enforcement
    const restored = await req('/me', { cookie: regCookie.header })
    assert.equal(restored.status, 200)
    assert.equal(restored.data.user.email, 'rbac-borrower@sample.test')
    assert(typeof restored.data.accessToken === 'string' && restored.data.accessToken.length > 10)

    const csrfBlocked = await req('/loans', { method: 'POST', cookie: regCookie.header, body: financials })
    assert.equal(csrfBlocked.status, 401)

    const csrfAllowed = await req('/loans', {
      method: 'POST',
      cookie: regCookie.header,
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
      body: financials,
    })
    assert.equal(csrfAllowed.status, 201)
    const loanId = csrfAllowed.data.loan.id as string

    const logoutRes = await req('/auth/logout', { method: 'POST', cookie: regCookie.header })
    assert.equal(logoutRes.status, 200)
    const clearedCookie = logoutRes.headers.get('set-cookie') ?? ''
    assert(clearedCookie.includes('fintrust_session=;') && clearedCookie.includes('Expires=Thu, 01 Jan 1970'))
    assert.equal((await req('/me', { cookie: 'fintrust_session=' })).status, 401)

    // 3. Create Admin, Lender, and Auditor via Admin provisioning flow and log in for each role
    const adminSeed = await User.create({
      name: 'RBAC Admin',
      email: 'rbac-admin@sample.test',
      phone: '+91 90000 22222',
      passwordHash: await bcrypt.hash(password, 4),
      role: 'Admin',
    })
    const adminLogin = await req('/auth/login', {
      method: 'POST',
      body: { email: 'rbac-admin@sample.test', password, role: 'Admin' },
    })
    assert.equal(adminLogin.status, 200)
    assert.equal(adminLogin.data.user.role, 'Admin')
    const adminToken = adminLogin.data.accessToken as string
    extractCookie(adminLogin.headers)

    // Admin creates Lender and Auditor via POST /users
    const createLender = await req('/users', {
      method: 'POST',
      token: adminToken,
      body: { name: 'RBAC Lender', email: 'rbac-lender@sample.test', phone: '+91 90000 33333', role: 'Lender', password },
    })
    assert.equal(createLender.status, 201)
    assert.equal(createLender.data.user.role, 'Lender')

    const createAuditor = await req('/users', {
      method: 'POST',
      token: adminToken,
      body: { name: 'RBAC Auditor', email: 'rbac-auditor@sample.test', phone: '+91 90000 44444', role: 'Auditor', password },
    })
    assert.equal(createAuditor.status, 201)
    assert.equal(createAuditor.data.user.role, 'Auditor')

    // Admin cannot demote or disable own account
    assert.equal(
      (await req(`/users/${adminSeed.id}`, { method: 'PATCH', token: adminToken, body: { status: 'Disabled' } })).status,
      400,
    )
    assert.equal(
      (await req(`/users/${adminSeed.id}`, { method: 'PATCH', token: adminToken, body: { role: 'Auditor' } })).status,
      400,
    )

    const lenderLogin = await req('/auth/login', { method: 'POST', body: { email: 'rbac-lender@sample.test', password, role: 'Lender' } })
    const auditorLogin = await req('/auth/login', { method: 'POST', body: { email: 'rbac-auditor@sample.test', password, role: 'Auditor' } })
    assert.equal(lenderLogin.status, 200)
    assert.equal(auditorLogin.status, 200)
    const borrowerToken = reg.data.accessToken as string
    const lenderToken = lenderLogin.data.accessToken as string
    const auditorToken = auditorLogin.data.accessToken as string

    // 4. Product catalog management (Admin writes, all 4 roles read)
    const createdProduct = await req('/products', {
      method: 'POST',
      token: adminToken,
      body: {
        name: 'RBAC Test Loan',
        description: 'Demo personal product for RBAC check',
        minAmount: 10_000,
        maxAmount: 250_000,
        maxTenureMonths: 24,
        indicativeApr: 11.5,
      },
    })
    assert.equal(createdProduct.status, 201)
    const productId = createdProduct.data.product.id as string
    assert.equal(
      (await req(`/products/${productId}`, { method: 'PATCH', token: adminToken, body: { active: false } })).data.product.active,
      false,
    )
    for (const tok of [borrowerToken, lenderToken, adminToken, auditorToken]) {
      assert.equal((await req('/products', { token: tok })).status, 200)
    }
    for (const tok of [borrowerToken, lenderToken, auditorToken]) {
      assert.equal(
        (await req('/products', { method: 'POST', token: tok, body: { name: 'X', description: 'Y', minAmount: 1000, maxAmount: 2000, maxTenureMonths: 6, indicativeApr: 10 } })).status,
        403,
      )
      assert.equal((await req('/users', { token: tok })).status, 403)
    }

    // 5. Support ticket RBAC
    const ticketRes = await req('/support', {
      method: 'POST',
      token: borrowerToken,
      body: { subject: 'Need statement', message: 'Where can I find my payment history?' },
    })
    assert.equal(ticketRes.status, 201)
    const ticketId = ticketRes.data.ticket.id as string
    assert.equal((await req('/support', { token: lenderToken })).status, 403)
    assert.equal((await req('/support', { token: auditorToken })).status, 403)
    assert.equal((await req('/support', { method: 'POST', token: adminToken, body: { subject: 'S', message: 'M' } })).status, 403)
    assert.equal((await req(`/support/${ticketId}/reply`, { method: 'PATCH', token: borrowerToken, body: { reply: 'Self' } })).status, 403)
    assert.equal((await req(`/support/${ticketId}/reply`, { method: 'PATCH', token: adminToken, body: { reply: 'Check My Loans.' } })).status, 200)

    // 6. Loan lifecycle RBAC across Borrower, Lender, Admin, Auditor
    assert.equal((await req('/loans')).status, 401)
    assert.equal((await req('/loans', { method: 'POST', token: lenderToken, body: financials })).status, 403)
    assert.equal((await req('/loans', { method: 'POST', token: adminToken, body: financials })).status, 403)
    assert.equal((await req('/loans', { method: 'POST', token: auditorToken, body: financials })).status, 403)

    // Admin assigns the loan to RBAC Lender before Lender can decide/disburse
    const rbacLenderId = createLender.data.user.id as string
    assert.equal((await req(`/loans/${loanId}/assign`, { method: 'PATCH', token: adminToken, body: { lenderId: rbacLenderId } })).status, 200)

    // Decision blocked for Borrower, Admin, Auditor; allowed for assigned Lender
    for (const tok of [borrowerToken, adminToken, auditorToken]) {
      assert.equal(
        (await req(`/loans/${loanId}/decision`, { method: 'PATCH', token: tok, body: { status: 'Approved', reason: 'Not allowed' } })).status,
        403,
      )
    }
    assert.equal(
      (await req(`/loans/${loanId}/decision`, { method: 'PATCH', token: lenderToken, body: { status: 'Approved', reason: 'Checked affordability' } })).status,
      200,
    )

    // Disbursement blocked for Borrower, Admin, Auditor; allowed for Lender
    for (const tok of [borrowerToken, adminToken, auditorToken]) {
      assert.equal((await req(`/loans/${loanId}/disburse`, { method: 'POST', token: tok })).status, 403)
    }
    assert.equal((await req(`/loans/${loanId}/disburse`, { method: 'POST', token: lenderToken })).status, 200)

    // Repayment blocked for Lender, Admin, Auditor; allowed for owning Borrower
    for (const tok of [lenderToken, adminToken, auditorToken]) {
      assert.equal(
        (await req(`/loans/${loanId}/repayments`, { method: 'POST', token: tok, body: { amount: 1000, requestId: crypto.randomUUID() } })).status,
        403,
      )
    }
    assert.equal(
      (await req(`/loans/${loanId}/repayments`, { method: 'POST', token: borrowerToken, body: { amount: 10000, requestId: crypto.randomUUID() } })).status,
      200,
    )

    // Auditor read-only inspection includes history & outstanding, excludes borrower PII
    const auditorList = await req('/loans', { token: auditorToken })
    assert.equal(auditorList.status, 200)
    const auditorLoan = (await req(`/loans/${loanId}`, { token: auditorToken })).data.loan
    assert.equal(auditorLoan.name, undefined)
    assert.equal(auditorLoan.email, undefined)
    assert.equal(auditorLoan.income, undefined)
    assert.equal(auditorLoan.expense, undefined)
    assert.equal(auditorLoan.debt, undefined)
    assert.equal(auditorLoan.disbursed, financials.amount)
    assert.ok(auditorLoan.disbursedAt)
    assert.equal(auditorLoan.outstanding, financials.amount - 10000)
    assert.equal(auditorLoan.repayments.length, 1)

    // Auditor cannot trigger AI assessment mutation
    assert.equal((await req(`/loans/${loanId}/assess`, { method: 'POST', token: auditorToken })).status, 403)

    // Admin read-only loan inspection sees full loan list & details
    assert.equal((await req('/loans', { token: adminToken })).status, 200)
    assert.equal((await req(`/loans/${loanId}`, { token: adminToken })).data.loan.email, 'rbac-borrower@sample.test')
  } finally {
    await new Promise<void>((resolve, reject) => rbacServer.close(err => err ? reject(err) : resolve()))
  }
})

test('login requires role selection, enforces exact DB role match, and isolates sessions', async () => {
  const loginServer = createApp({
    MONGODB_URI: mongo.getUri(),
    JWT_SECRET: secret,
    HOST: '127.0.0.1',
    PORT: 4000,
    WEB_ORIGIN: 'http://localhost:8443',
    TRUST_PROXY_HOPS: 0,
  }).listen(0, '127.0.0.1')
  await new Promise<void>(resolve => loginServer.once('listening', resolve))
  const addr = loginServer.address()
  assert(addr && typeof addr === 'object')
  const apiBase = `http://127.0.0.1:${addr.port}/api/v1`

  const post = async (path: string, body: object, cookie?: string) => {
    const res = await fetch(`${apiBase}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: JSON.stringify(body),
    })
    return { status: res.status, data: await res.json(), headers: res.headers }
  }

  try {
    const rolesToSeed: Array<'Borrower' | 'Lender' | 'Admin' | 'Auditor'> = ['Borrower', 'Lender', 'Admin', 'Auditor']
    for (const r of rolesToSeed) {
      await User.findOneAndUpdate(
        { email: `login-${r.toLowerCase()}@sample.test` },
        { $set: { name: `Login ${r}`, passwordHash: await bcrypt.hash(password, 4), role: r, status: 'Active' } },
        { upsert: true },
      )
    }

    const genericMsg = 'Invalid email, password, or selected role. Please verify your credentials and try again.'

    // Missing or invalid role returns validation error (400)
    assert.equal((await post('/auth/login', { email: 'login-borrower@sample.test', password })).status, 400)
    assert.equal((await post('/auth/login', { email: 'login-borrower@sample.test', password, role: 'Manager' })).status, 400)

    // Role mismatches are rejected with generic message and no session cookie
    const mismatches: Array<[string, 'Borrower' | 'Lender' | 'Admin' | 'Auditor']> = [
      ['login-borrower@sample.test', 'Admin'],
      ['login-lender@sample.test', 'Borrower'],
      ['login-auditor@sample.test', 'Admin'],
      ['login-admin@sample.test', 'Lender'],
    ]
    for (const [email, wrongRole] of mismatches) {
      const denied = await post('/auth/login', { email, password, role: wrongRole })
      assert.equal(denied.status, 401)
      assert.equal(denied.data.error.message, genericMsg)
      assert.equal(denied.headers.get('set-cookie'), null)
    }

    // Wrong password & unregistered email return the same generic error
    const badPw = await post('/auth/login', { email: 'login-borrower@sample.test', password: 'wrong-password-999', role: 'Borrower' })
    assert.equal(badPw.status, 401)
    assert.equal(badPw.data.error.message, genericMsg)

    const missingUser = await post('/auth/login', { email: 'unregistered@sample.test', password, role: 'Borrower' })
    assert.equal(missingUser.status, 401)
    assert.equal(missingUser.data.error.message, genericMsg)

    // Valid email + password + matching role succeeds for each role and restores/invalidates session
    for (const r of rolesToSeed) {
      const ok = await post('/auth/login', { email: `login-${r.toLowerCase()}@sample.test`, password, role: r })
      assert.equal(ok.status, 200)
      assert.equal(ok.data.user.role, r)
      const match = /fintrust_session=([^;]+)/.exec(ok.headers.get('set-cookie') ?? '')
      assert(match)
      const cookie = `fintrust_session=${match[1]}`

      const meRes = await fetch(`${apiBase}/me`, { headers: { Cookie: cookie } })
      assert.equal(meRes.status, 200)
      assert.equal((await meRes.json()).user.role, r)

      const outRes = await post('/auth/logout', {}, cookie)
      assert.equal(outRes.status, 200)
      assert((outRes.headers.get('set-cookie') ?? '').includes('fintrust_session=;'))
    }
  } finally {
    await new Promise<void>((resolve, reject) => loginServer.close(err => err ? reject(err) : resolve()))
  }
})

test('POST /admin/users creates staff accounts securely with Admin-only RBAC and strict validation', async () => {
  const staffServer = createApp({
    MONGODB_URI: mongo.getUri(),
    JWT_SECRET: secret,
    HOST: '127.0.0.1',
    PORT: 4000,
    WEB_ORIGIN: 'http://localhost:8443',
    TRUST_PROXY_HOPS: 0,
  }).listen(0, '127.0.0.1')
  await new Promise<void>(resolve => staffServer.once('listening', resolve))
  const addr = staffServer.address()
  assert(addr && typeof addr === 'object')
  const apiBase = `http://127.0.0.1:${addr.port}/api/v1`

  const post = async (path: string, body: object, token?: string) => {
    const res = await fetch(`${apiBase}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    })
    return { status: res.status, data: await res.json() }
  }

  try {
    const seedAdmin = await User.create({
      name: 'Postman Seed Admin',
      email: 'postman-seed-admin@sample.test',
      phone: '+91 98000 00001',
      passwordHash: await bcrypt.hash(password, 4),
      role: 'Admin',
      status: 'Active',
    })
    const adminToken = jwt.sign({}, secret, {
      subject: seedAdmin.id,
      issuer: 'smartlend-api',
      audience: 'smartlend-web',
      expiresIn: '15m',
    })

    // 1. Unauthenticated request is rejected (401)
    const unauth = await post('/admin/users', {
      name: 'No Auth Staff',
      email: 'noauth@sample.test',
      phone: '+91 98000 00002',
      password,
      role: 'Lender',
    })
    assert.equal(unauth.status, 401)

    // 2. Public registration still cannot create staff accounts
    for (const staffRole of ['Lender', 'Admin', 'Auditor']) {
      const publicBlocked = await post('/auth/register', {
        name: 'Public Staff Attempt',
        email: `public-${staffRole.toLowerCase()}@sample.test`,
        phone: '+91 98000 00003',
        password,
        role: staffRole,
      })
      assert.equal(publicBlocked.status, 400)
    }

    // 3. Create Lender, Admin, and Auditor staff accounts successfully (201)
    const staffTokens: Record<'Lender' | 'Admin' | 'Auditor', string> = {
      Lender: '',
      Admin: '',
      Auditor: '',
    }
    for (const staffRole of ['Lender', 'Admin', 'Auditor'] as const) {
      const staffEmail = `staff-${staffRole.toLowerCase()}@sample.test`
      const created = await post(
        '/admin/users',
        {
          name: `Staff ${staffRole}`,
          email: staffEmail,
          phone: '+91 98000 10000',
          password,
          role: staffRole,
        },
        adminToken,
      )
      assert.equal(created.status, 201)
      assert.equal(created.data.user.name, `Staff ${staffRole}`)
      assert.equal(created.data.user.email, staffEmail)
      assert.equal(created.data.user.phone, '+91 98000 10000')
      assert.equal(created.data.user.role, staffRole)
      assert.equal(created.data.user.status, 'Active')
      assert.equal(created.data.user.passwordHash, undefined)
      assert.equal(created.data.user.password, undefined)

      // Stored password must be a bcrypt hash, never plaintext
      const dbUser = await User.findOne({ email: staffEmail }).select('+passwordHash').orFail()
      assert.notEqual(dbUser.passwordHash, password)
      assert(dbUser.passwordHash.startsWith('$2'))

      // Created staff account can immediately log in via /auth/login
      const loggedIn = await post('/auth/login', {
        email: staffEmail,
        password,
        role: staffRole,
      })
      assert.equal(loggedIn.status, 200)
      assert.equal(loggedIn.data.user.role, staffRole)
      staffTokens[staffRole] = loggedIn.data.accessToken as string
    }

    // 4. Non-Admin roles (Borrower, Lender, Auditor) cannot access POST /admin/users (403)
    const borrowerReg = await post('/auth/register', {
      name: 'Normal Borrower',
      email: 'normal-borrower-staffcheck@sample.test',
      password,
      role: 'Borrower',
    })
    assert.equal(borrowerReg.status, 201)
    const borrowerToken = borrowerReg.data.accessToken as string

    for (const nonAdminToken of [borrowerToken, staffTokens.Lender, staffTokens.Auditor]) {
      const denied = await post(
        '/admin/users',
        {
          name: 'Unauthorized Create',
          email: 'unauth-create@sample.test',
          phone: '+91 98000 20000',
          password,
          role: 'Lender',
        },
        nonAdminToken,
      )
      assert.equal(denied.status, 403)
    }

    // 5. Duplicate email (exact and mixed-case) is rejected with 409
    const duplicateExact = await post(
      '/admin/users',
      {
        name: 'Duplicate Lender',
        email: 'staff-lender@sample.test',
        phone: '+91 98000 30000',
        password,
        role: 'Lender',
      },
      adminToken,
    )
    assert.equal(duplicateExact.status, 409)
    assert.equal(duplicateExact.data.error.code, 'EMAIL_EXISTS')

    const duplicateCase = await post(
      '/admin/users',
      {
        name: 'Duplicate Uppercase',
        email: 'STAFF-AUDITOR@sample.test',
        phone: '+91 98000 30001',
        password,
        role: 'Auditor',
      },
      adminToken,
    )
    assert.equal(duplicateCase.status, 409)

    // 6. Invalid roles (including Borrower) and invalid inputs are rejected with 400
    for (const invalidRole of ['Borrower', 'Manager', 'SuperAdmin', '']) {
      const badRoleRes = await post(
        '/admin/users',
        {
          name: 'Invalid Role Staff',
          email: 'bad-role-staff@sample.test',
          phone: '+91 98000 40000',
          password,
          role: invalidRole,
        },
        adminToken,
      )
      assert.equal(badRoleRes.status, 400)
      assert.equal(badRoleRes.data.error.code, 'VALIDATION_ERROR')
    }

    assert.equal(
      (await post('/admin/users', { name: 'Short Pw', email: 'short-staff@sample.test', password: 'short', role: 'Lender' }, adminToken)).status,
      400,
    )
    assert.equal(
      (await post('/admin/users', { name: 'Bad Email', email: 'not-an-email', password, role: 'Lender' }, adminToken)).status,
      400,
    )
    assert.equal(
      (await post('/admin/users', { name: 'Bad Phone', email: 'bad-phone-staff@sample.test', phone: 'abc', password, role: 'Lender' }, adminToken)).status,
      400,
    )

    // 7. Exact Demo Auditor account lifecycle: create -> no duplicates -> login as Auditor -> read-only checks
    const demoAuditorEmail = 'auditor@fintrust.demo'
    const demoAuditorPass = 'FinTrustAuditor@2026'
    const demoCreated = await post(
      '/admin/users',
      {
        name: 'FinTrust Demo Auditor',
        email: demoAuditorEmail,
        password: demoAuditorPass,
        role: 'Auditor',
      },
      adminToken,
    )
    assert.equal(demoCreated.status, 201)
    assert.equal(demoCreated.data.user.email, demoAuditorEmail)
    assert.equal(demoCreated.data.user.role, 'Auditor')
    assert.equal(demoCreated.data.user.status, 'Active')
    assert.equal(demoCreated.data.user.passwordHash, undefined)

    // Duplicate attempt is rejected and leaves exactly one record in MongoDB
    assert.equal(
      (await post('/admin/users', { name: 'FinTrust Demo Auditor', email: demoAuditorEmail, password: demoAuditorPass, role: 'Auditor' }, adminToken)).status,
      409,
    )
    assert.equal(await User.countDocuments({ email: demoAuditorEmail }), 1)

    // Login succeeds with role='Auditor' and fails with any other selected role
    const demoLogin = await post('/auth/login', {
      email: demoAuditorEmail,
      password: demoAuditorPass,
      role: 'Auditor',
    })
    assert.equal(demoLogin.status, 200)
    assert.equal(demoLogin.data.user.role, 'Auditor')
    assert.equal((await post('/auth/login', { email: demoAuditorEmail, password: demoAuditorPass, role: 'Admin' })).status, 401)

    // Read-only enforcement for Auditor token
    const demoToken = demoLogin.data.accessToken as string
    const readLoansRes = await fetch(`${apiBase}/loans`, { headers: { Authorization: `Bearer ${demoToken}` } })
    assert.equal(readLoansRes.status, 200)
    const writeBlockedRes = await post('/loans', financials, demoToken)
    assert.equal(writeBlockedRes.status, 403)
    const adminBlockedRes = await post(
      '/admin/users',
      { name: 'Another', email: 'another@sample.test', password, role: 'Lender' },
      demoToken,
    )
    assert.equal(adminBlockedRes.status, 403)
  } finally {
    await new Promise<void>((resolve, reject) => staffServer.close(err => err ? reject(err) : resolve()))
  }
})

test('readiness, CORS localhost/127.0.0.1 origin matching, cookie CSRF, and all 4 role logins', async () => {
  const corsServer = createApp({
    MONGODB_URI: mongo.getUri(),
    JWT_SECRET: secret,
    HOST: '127.0.0.1',
    PORT: 4000,
    WEB_ORIGIN: 'http://127.0.0.1:3000',
    TRUST_PROXY_HOPS: 0,
  }).listen(0, '127.0.0.1')
  await new Promise<void>(resolve => corsServer.once('listening', resolve))
  const corsAddr = corsServer.address()
  assert(corsAddr && typeof corsAddr === 'object')
  const corsBase = `http://127.0.0.1:${corsAddr.port}`

  try {
    // 1. MongoDB connection state and readiness/health endpoints
    assert.equal(mongoose.connection.readyState, 1)
    const healthRes = await fetch(`${corsBase}/healthz`)
    assert.equal(healthRes.status, 200)
    assert.deepEqual(await healthRes.json(), { ok: true })
    const readyRes = await fetch(`${corsBase}/readyz`)
    assert.equal(readyRes.status, 200)
    assert.deepEqual(await readyRes.json(), { ready: true })

    // 2. CORS preflight accepts both http://localhost:3000 and http://127.0.0.1:3000, rejects untrusted origins
    for (const allowedOrigin of ['http://localhost:3000', 'http://127.0.0.1:3000']) {
      const preflight = await fetch(`${corsBase}/api/v1/auth/login`, {
        method: 'OPTIONS',
        headers: {
          Origin: allowedOrigin,
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'Content-Type, Authorization',
        },
      })
      assert.equal(preflight.status, 204)
      assert.equal(preflight.headers.get('access-control-allow-origin'), allowedOrigin)
      assert.equal(preflight.headers.get('access-control-allow-credentials'), 'true')
    }

    const evilPreflight = await fetch(`${corsBase}/api/v1/auth/login`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://evil.example',
        'Access-Control-Request-Method': 'POST',
      },
    })
    assert.equal(evilPreflight.headers.get('access-control-allow-origin'), null)

    // 3. Provision accounts for all 4 roles and test login, invalid password, and role mismatch
    const roleAccounts: Array<{ role: 'Admin' | 'Borrower' | 'Lender' | 'Auditor'; email: string }> = [
      { role: 'Admin', email: 'cors-admin@sample.test' },
      { role: 'Borrower', email: 'cors-borrower@sample.test' },
      { role: 'Lender', email: 'cors-lender@sample.test' },
      { role: 'Auditor', email: 'cors-auditor@sample.test' },
    ]
    const passwordHash = await bcrypt.hash(password, 4)
    for (const acct of roleAccounts) {
      await User.findOneAndUpdate(
        { email: acct.email },
        { $set: { name: `CORS ${acct.role}`, email: acct.email, passwordHash, role: acct.role, status: 'Active' } },
        { upsert: true },
      )
    }

    let borrowerCookie = ''
    for (const acct of roleAccounts) {
      const loginRes = await fetch(`${corsBase}/api/v1/auth/login`, {
        method: 'POST',
        headers: {
          Origin: 'http://localhost:3000',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email: acct.email, password, role: acct.role }),
      })
      assert.equal(loginRes.status, 200)
      assert.equal(loginRes.headers.get('access-control-allow-origin'), 'http://localhost:3000')
      assert.equal(loginRes.headers.get('access-control-allow-credentials'), 'true')
      const loginData = await loginRes.json()
      assert.equal(loginData.user.role, acct.role)
      assert.ok(loginData.accessToken)
      if (acct.role === 'Borrower') {
        const setCookie = loginRes.headers.get('set-cookie') ?? ''
        borrowerCookie = setCookie.split(';')[0]
        assert.ok(borrowerCookie.startsWith('fintrust_session='))
      }

      // Invalid password -> 401
      const badPwRes = await fetch(`${corsBase}/api/v1/auth/login`, {
        method: 'POST',
        headers: { Origin: 'http://localhost:3000', 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: acct.email, password: 'WrongPassword!123', role: acct.role }),
      })
      assert.equal(badPwRes.status, 401)

      // Role mismatch -> 401
      const wrongRole = acct.role === 'Borrower' ? 'Admin' : 'Borrower'
      const mismatchRes = await fetch(`${corsBase}/api/v1/auth/login`, {
        method: 'POST',
        headers: { Origin: 'http://localhost:3000', 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: acct.email, password, role: wrongRole }),
      })
      assert.equal(mismatchRes.status, 401)
    }

    // 4. Cookie-authenticated GET /me and CSRF-checked POST /support work from localhost & 127.0.0.1, fail with 401 from evil origin
    const meRes = await fetch(`${corsBase}/api/v1/me`, {
      headers: { Cookie: borrowerCookie, Origin: 'http://localhost:3000' },
    })
    assert.equal(meRes.status, 200)
    assert.equal((await meRes.json()).user.role, 'Borrower')

    const evilSupportRes = await fetch(`${corsBase}/api/v1/support`, {
      method: 'POST',
      headers: { Cookie: borrowerCookie, Origin: 'https://evil.example', 'Content-Type': 'application/json' },
      body: JSON.stringify({ subject: 'Untrusted origin test', message: 'Should be blocked by CSRF check' }),
    })
    assert.equal(evilSupportRes.status, 401)

    for (const trustedOrigin of ['http://localhost:3000', 'http://127.0.0.1:3000']) {
      const okSupportRes = await fetch(`${corsBase}/api/v1/support`, {
        method: 'POST',
        headers: { Cookie: borrowerCookie, Origin: trustedOrigin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject: `Trusted ${trustedOrigin}`, message: 'Allowed by paired origin allowlist' }),
      })
      assert.equal(okSupportRes.status, 201)
    }

    const validLogoutRes = await fetch(`${corsBase}/api/v1/auth/logout`, {
      method: 'POST',
      headers: { Cookie: borrowerCookie, Origin: 'http://localhost:3000' },
    })
    assert.equal(validLogoutRes.status, 200)
  } finally {
    await new Promise<void>((resolve, reject) => corsServer.close(err => err ? reject(err) : resolve()))
  }
})

test('persistent SHA-256 hash-linked audit ledger: creation, concurrency, RBAC, pagination, and tamper/missing detection', async () => {
  const auditServer = createApp({
    MONGODB_URI: mongo.getUri(),
    JWT_SECRET: secret,
    HOST: '127.0.0.1',
    PORT: 4000,
    WEB_ORIGIN: 'http://localhost:3000',
    TRUST_PROXY_HOPS: 0,
  }).listen(0, '127.0.0.1')
  await new Promise<void>(resolve => auditServer.once('listening', resolve))
  const auditAddr = auditServer.address()
  assert(auditAddr && typeof auditAddr === 'object')
  const apiBase = `http://127.0.0.1:${auditAddr.port}/api/v1`

  const apiCall = async (path: string, { method = 'GET', token, body }: { method?: string; token?: string; body?: object } = {}) => {
    const res = await fetch(`${apiBase}${path}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    })
    return { status: res.status, data: await res.json() }
  }

  try {
    // 1. Existing records accumulated across the suite are intact from sequence #1 and linked to AUDIT_GENESIS_HASH
    const allBefore = await AuditLog.find().sort({ sequenceNumber: 1 }).lean()
    assert.ok(allBefore.length >= 10)
    assert.equal(allBefore[0].sequenceNumber, 1)
    assert.equal(allBefore[0].previousHash, AUDIT_GENESIS_HASH)
    for (let i = 0; i < allBefore.length; i++) {
      if (i > 0) {
        assert.equal(allBefore[i].sequenceNumber, allBefore[i - 1].sequenceNumber + 1)
        assert.equal(allBefore[i].previousHash, allBefore[i - 1].currentHash)
      }
      assert.equal(
        allBefore[i].currentHash,
        computeAuditHash({
          sequenceNumber: allBefore[i].sequenceNumber,
          eventId: allBefore[i].eventId,
          actorId: allBefore[i].actorId,
          actorRole: allBefore[i].actorRole,
          action: allBefore[i].action,
          entityType: allBefore[i].entityType,
          entityId: allBefore[i].entityId,
          borrowerId: allBefore[i].borrowerId ?? null,
          details: (allBefore[i].details ?? {}) as Record<string, unknown>,
          timestamp: allBefore[i].timestamp,
          previousHash: allBefore[i].previousHash,
          transactionHash: allBefore[i].transactionHash ?? null,
          blockNumber: allBefore[i].blockNumber ?? null,
        }),
      )
    }

    // 2. Provision 4 role tokens and exercise real end-to-end activities
    const mkStaff = async (role: 'Admin' | 'Lender' | 'Auditor', tag: string) => {
      const email = `audit-${tag}@sample.test`
      const u = await User.create({ name: `Audit ${tag}`, email, passwordHash: await bcrypt.hash(password, 4), role })
      const login = await apiCall('/auth/login', { method: 'POST', body: { email, password, role } })
      assert.equal(login.status, 200)
      return { id: u.id, token: login.data.accessToken as string }
    }

    const admin = await mkStaff('Admin', 'admin')
    const lender = await mkStaff('Lender', 'lender')
    const auditor = await mkStaff('Auditor', 'auditor')

    const regB1 = await apiCall('/auth/register', { method: 'POST', body: { name: 'Audit Borrower 1', email: 'audit-b1@sample.test', password } })
    assert.equal(regB1.status, 201)
    const b1Token = regB1.data.accessToken as string
    const b1Id = regB1.data.user.id as string

    const regB2 = await apiCall('/auth/register', { method: 'POST', body: { name: 'Audit Borrower 2', email: 'audit-b2@sample.test', password } })
    assert.equal(regB2.status, 201)
    const b2Token = regB2.data.accessToken as string

    // Borrower 1 and Borrower 2 submit loans; Lender approves & disburses Borrower 1; Borrower 1 repays; Admin updates product
    const loan1Res = await apiCall('/loans', { method: 'POST', token: b1Token, body: financials })
    assert.equal(loan1Res.status, 201)
    const loan1Id = loan1Res.data.loan.id as string

    const loan2Res = await apiCall('/loans', { method: 'POST', token: b2Token, body: financials })
    assert.equal(loan2Res.status, 201)
    const loan2Id = loan2Res.data.loan.id as string

    assert.equal((await apiCall(`/loans/${loan1Id}/assign`, { method: 'PATCH', token: admin.token, body: { lenderId: lender.id } })).status, 200)
    assert.equal((await apiCall(`/loans/${loan1Id}/decision`, { method: 'PATCH', token: lender.token, body: { status: 'Approved', reason: 'Audit test approval' } })).status, 200)
    assert.equal((await apiCall(`/loans/${loan1Id}/disburse`, { method: 'POST', token: lender.token })).status, 200)
    assert.equal((await apiCall(`/loans/${loan1Id}/repayments`, { method: 'POST', token: b1Token, body: { amount: 5000, requestId: crypto.randomUUID() } })).status, 200)
    // Failed overpayment creates REPAYMENT_FAILED audit record
    assert.equal((await apiCall(`/loans/${loan1Id}/repayments`, { method: 'POST', token: b1Token, body: { amount: 999999, requestId: crypto.randomUUID() } })).status, 409)

    const prodRes = await apiCall('/products', {
      method: 'POST',
      token: admin.token,
      body: { name: `Audit Product ${Date.now()}`, description: 'Audit verification line', minAmount: 10000, maxAmount: 200000, maxTenureMonths: 24, indicativeApr: 11.5 },
    })
    assert.equal(prodRes.status, 201)

    // 3. Concurrency safety: 8 parallel audit appends produce strictly unique sequential numbers and zero broken links
    await Promise.all(
      Array.from({ length: 8 }, (_, idx) => recordAuditEvent({
        actorId: admin.id,
        actorRole: 'Admin',
        action: 'CONCURRENT_CHECK',
        entityType: 'Loan',
        entityId: loan1Id,
        borrowerId: b1Id,
        details: { batchIndex: idx, password: 'should-be-stripped', secret: 'should-be-stripped' },
      })),
    )

    // Verify sensitive keys were redacted
    const concurrentRows = await AuditLog.find({ action: 'CONCURRENT_CHECK' }).sort({ sequenceNumber: 1 }).lean()
    assert.equal(concurrentRows.length, 8)
    for (const row of concurrentRows) {
      const details = row.details as Record<string, unknown>
      assert.equal(details.password, undefined)
      assert.equal(details.secret, undefined)
    }

    // 4. Append-only protection & duplicate sequence prevention at DB / model / HTTP layers
    await assert.rejects(
      () => AuditLog.updateOne({ _id: concurrentRows[0]._id }, { $set: { action: 'TAMPER' } }),
      /append-only/,
    )
    await assert.rejects(
      () => AuditLog.deleteOne({ _id: concurrentRows[0]._id }),
      /append-only/,
    )
    await assert.rejects(
      () => AuditLog.collection.insertOne({
        sequenceNumber: concurrentRows[0].sequenceNumber,
        eventId: crypto.randomUUID(),
        actorId: admin.id,
        actorRole: 'Admin',
        action: 'DUP_TEST',
        entityType: 'Loan',
        entityId: loan1Id,
        borrowerId: b1Id,
        details: {},
        timestamp: new Date(),
        previousHash: 'dup-prev',
        currentHash: 'dup-curr',
      }),
      /11000/,
    )
    assert.equal((await apiCall(`/audit-logs/${concurrentRows[0]._id}`, { method: 'PATCH', token: admin.token, body: { action: 'X' } })).status, 404)

    // 5. RBAC, pagination, status, and Auditor read-only verification
    assert.equal((await apiCall('/audit-logs')).status, 401)
    assert.equal((await apiCall('/audit-logs/verify', { token: b1Token })).status, 403)
    assert.equal((await apiCall('/audit-logs/verify', { token: lender.token })).status, 403)

    const b1Logs = await apiCall('/audit-logs?limit=50', { token: b1Token })
    assert.equal(b1Logs.status, 200)
    assert.ok(b1Logs.data.logs.length > 0)
    assert.ok(b1Logs.data.logs.every((l: { borrowerId: string | null; entityId: string }) => l.borrowerId === b1Id && l.entityId !== loan2Id))

    // Borrower 1 cannot fetch Borrower 2's loan audit record by ID
    const b2LoanAudit = await AuditLog.findOne({ entityId: loan2Id }).lean()
    assert(b2LoanAudit)
    assert.equal((await apiCall(`/audit-logs/${b2LoanAudit._id}`, { token: b1Token })).status, 404)
    assert.equal((await apiCall(`/audit-logs/${b2LoanAudit.eventId}`, { token: admin.token })).status, 200)

    // Lender sees Loan/Repayment/Blockchain events, never User/LoanProduct events
    const lenderLogs = await apiCall('/audit-logs?limit=100', { token: lender.token })
    assert.equal(lenderLogs.status, 200)
    assert.ok(lenderLogs.data.logs.every((l: { entityType: string }) => ['Loan', 'Repayment', 'Blockchain'].includes(l.entityType)))

    // Pagination check (Admin)
    const p1 = await apiCall('/audit-logs?page=1&limit=3', { token: admin.token })
    const p2 = await apiCall('/audit-logs?page=2&limit=3', { token: admin.token })
    assert.equal(p1.status, 200)
    assert.equal(p2.status, 200)
    assert.equal(p1.data.logs.length, 3)
    assert.equal(p2.data.logs.length, 3)
    assert.equal(p1.data.pagination.page, 1)
    assert.equal(p1.data.pagination.hasMore, true)
    assert.ok(p1.data.logs[0].sequenceNumber > p2.data.logs[0].sequenceNumber)

    // Auditor verification works and leaves audit_logs count completely unchanged (strictly read-only)
    const countBeforeVerify = await AuditLog.countDocuments()
    const verifyRes = await apiCall('/audit-logs/verify', { token: auditor.token })
    assert.equal(verifyRes.status, 200)
    assert.equal(verifyRes.data.valid, true)
    assert.equal(verifyRes.data.status, 'Verified')
    assert.equal(verifyRes.data.checkedRecords, countBeforeVerify)
    assert.equal(verifyRes.data.firstInvalidSequence, null)
    assert.equal(await AuditLog.countDocuments(), countBeforeVerify)

    const statusRes = await apiCall('/audit-logs/status', { token: auditor.token })
    assert.equal(statusRes.status, 200)
    assert.equal(statusRes.data.ledgerStatus, 'Verified')
    assert.equal(statusRes.data.totalRecords, countBeforeVerify)

    // 6. Tampering detection via direct MongoDB driver modification (simulating unauthorized DB edit)
    const targetDoc = concurrentRows[3]
    await AuditLog.collection.updateOne(
      { _id: targetDoc._id },
      { $set: { 'details.tamperedAmount': 999999 } },
    )
    const tamperedVerify = await apiCall('/audit-logs/verify', { token: auditor.token })
    assert.equal(tamperedVerify.status, 200)
    assert.equal(tamperedVerify.data.valid, false)
    assert.equal(tamperedVerify.data.status, 'Tampered')
    assert.equal(tamperedVerify.data.firstInvalidSequence, targetDoc.sequenceNumber)
    assert.equal(tamperedVerify.data.issues[0].type, 'CURRENT_HASH_MISMATCH')

    // 7. Missing record detection via direct MongoDB driver deletion
    const deletedDoc = concurrentRows[1]
    await AuditLog.collection.deleteOne({ _id: deletedDoc._id })
    const missingVerify = await verifyAuditChain()
    assert.equal(missingVerify.valid, false)
    assert.equal(missingVerify.status, 'Tampered')
    assert.equal(missingVerify.firstInvalidSequence, deletedDoc.sequenceNumber)
    assert.equal(missingVerify.issues[0].type, 'MISSING_RECORD')
  } finally {
    await new Promise<void>((resolve, reject) => auditServer.close(err => err ? reject(err) : resolve()))
  }
})





