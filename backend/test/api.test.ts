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
import { Loan, User, WalletChallenge } from '../src/models/index.js'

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
  return (await call('/auth/login', { method: 'POST', body: { email, password } })).data.accessToken as string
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
  assert.equal((await call('/auth/login', { method: 'POST', body: { email: saved.email, password: 'incorrect' } })).status, 401)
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
  const aiServer = createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ status: 'ok', model_loaded: true, model_name: 'Random Forest' }))
      return
    }
    if (req.url === '/predict' && req.method === 'POST') {
      if (shouldFail) {
        res.writeHead(503, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ detail: 'Model warming up' }))
        return
      }
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({
        probability: 0.245,
        probability_percent: 24.5,
        risk: 'Medium',
        prediction: 0,
        model: 'Random Forest',
        explanations: [
          { feature: 'DebtRatio', label: 'Debt ratio', value: 0.6635, effect_pp: 3.1, importance: 0.24, direction: 'increases_risk' },
          { feature: 'MonthlyIncome', label: 'Monthly income', value: 52000, effect_pp: -1.8, importance: 0.19, direction: 'decreases_risk' },
        ],
        note: 'Model-derived statistical risk estimate.',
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
    const borrowerToken = jwt.sign({}, secret, { subject: borrowerUser.id, issuer: 'smartlend-api', audience: 'smartlend-web', expiresIn: '15m' })
    const lenderToken = jwt.sign({}, secret, { subject: lenderUser.id, issuer: 'smartlend-api', audience: 'smartlend-web', expiresIn: '15m' })

    const createdRes = await fetch(`${apiBase}/loans`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${borrowerToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(financials),
    })
    assert.equal(createdRes.status, 201)
    const created = await createdRes.json()
    assert.equal(created.loan.riskAssessment.status, 'Failed')
    assert.equal(created.loan.risk, undefined)

    shouldFail = false
    const retryRes = await fetch(`${apiBase}/loans/${created.loan.id}/assess`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${lenderToken}` },
    })
    assert.equal(retryRes.status, 200)
    const retried = await retryRes.json()
    assert.equal(retried.loan.riskAssessment.status, 'Completed')
    assert.equal(retried.loan.risk, 'Medium')
    assert.equal(retried.loan.riskAssessment.probabilityPercent, 24.5)
    assert.equal(retried.loan.riskAssessment.explanations.length, 2)

    const healthRes = await fetch(`${apiBase}/ai/health`, { headers: { Authorization: `Bearer ${lenderToken}` } })
    assert.equal(healthRes.status, 200)
    assert.equal((await healthRes.json()).model_loaded, true)
  } finally {
    await new Promise<void>((resolve, reject) => aiApp.close(err => err ? reject(err) : resolve()))
    await new Promise<void>((resolve, reject) => aiServer.close(err => err ? reject(err) : resolve()))
  }
})
