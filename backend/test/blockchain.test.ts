import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { readFileSync } from 'node:fs'
import type { Server } from 'node:http'
import { createServer } from 'node:net'
import { resolve } from 'node:path'
import { after, before, test } from 'node:test'
import bcrypt from 'bcrypt'
import { ContractFactory, JsonRpcProvider, Wallet } from 'ethers'
import jwt from 'jsonwebtoken'
import { MongoMemoryServer } from 'mongodb-memory-server'
import mongoose from 'mongoose'
import { createApp } from '../src/app.js'
import { connectDatabase } from '../src/config/database.js'
import { Loan, User } from '../src/models/index.js'

const secret = 'blockchain-integration-test-secret'.repeat(2)
const financials = {
  occupation: 'Technology',
  employment: 'Salaried',
  income: 52000,
  expense: 27000,
  debt: 7500,
  history: 'No late payments',
  stability: 'Stable',
  amount: 100000,
  tenure: 12,
  purpose: 'Working capital',
}

function getFreePort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const srv = createServer()
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address()
      const port = addr && typeof addr === 'object' ? addr.port : 0
      srv.close(err => (err ? reject(err) : resolvePort(port)))
    })
  })
}

async function startHardhatNode(port: number): Promise<ChildProcess> {
  const contractsDir = resolve(import.meta.dirname, '../../contracts')
  const hardhatBin = resolve(contractsDir, 'node_modules/.bin/hardhat')
  const child = spawn(hardhatBin, ['node', '--hostname', '127.0.0.1', '--port', String(port)], {
    cwd: contractsDir,
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  await new Promise<void>((resolveReady, rejectReady) => {
    const timer = setTimeout(() => rejectReady(new Error('Timed out waiting for Hardhat node')), 20_000)
    let output = ''
    child.stdout?.on('data', chunk => {
      output += String(chunk)
      if (output.includes('Started HTTP and WebSocket JSON-RPC server')) {
        clearTimeout(timer)
        resolveReady()
      }
    })
    child.stderr?.on('data', chunk => {
      output += String(chunk)
    })
    child.once('exit', code => {
      clearTimeout(timer)
      rejectReady(new Error(`Hardhat node exited early (${code}): ${output}`))
    })
  })
  return child
}

let mongo: MongoMemoryServer
let hhProc: ChildProcess
let server: Server
let apiBase: string
let rpcUrl: string
let contractAddress: string
let operatorKey: string
let setupProvider: JsonRpcProvider | undefined

before(async () => {
  const port = await getFreePort()
  rpcUrl = `http://127.0.0.1:${port}`
  hhProc = await startHardhatNode(port)

  setupProvider = new JsonRpcProvider(rpcUrl, undefined, { cacheTimeout: -1, staticNetwork: true })
  const provider = setupProvider
  const accounts = await provider.send('eth_accounts', []) as string[]
  const operator = Wallet.createRandom().connect(provider)
  operatorKey = operator.privateKey

  // Fund ephemeral operator wallet from Hardhat's local unlocked account #0
  const fundTx = await provider.send('eth_sendTransaction', [{
    from: accounts[0],
    to: operator.address,
    value: '0x8ac7230489e80000',
  }])
  await provider.waitForTransaction(fundTx)

  const artifactPath = resolve(import.meta.dirname, '../../contracts/artifacts/contracts/FinTrustLoan.sol/FinTrustLoan.json')
  const artifact = JSON.parse(readFileSync(artifactPath, 'utf8')) as { abi: unknown[]; bytecode: string }
  const factory = new ContractFactory(artifact.abi as ConstructorParameters<typeof ContractFactory>[0], artifact.bytecode, operator)
  const contract = await factory.deploy()
  await contract.waitForDeployment()
  contractAddress = await contract.getAddress()

  mongo = await MongoMemoryServer.create()
  await connectDatabase(mongo.getUri())

  server = createApp({
    MONGODB_URI: mongo.getUri(),
    JWT_SECRET: secret,
    HOST: '127.0.0.1',
    PORT: 4000,
    WEB_ORIGIN: 'http://localhost:3000',
    TRUST_PROXY_HOPS: 0,
    BLOCKCHAIN_RPC_URL: rpcUrl,
    LOAN_CONTRACT_ADDRESS: contractAddress,
    BLOCKCHAIN_PRIVATE_KEY: operatorKey,
  }).listen(0, '127.0.0.1')
  await new Promise<void>(resolveListen => server.once('listening', resolveListen))
  const addr = server.address()
  assert(addr && typeof addr === 'object')
  apiBase = `http://127.0.0.1:${addr.port}/api/v1`
})

after(async () => {
  setupProvider?.destroy()
  if (server) await new Promise<void>((res, rej) => server.close(err => (err ? rej(err) : res())))
  await mongoose.disconnect()
  await mongo?.stop()
  if (hhProc && !hhProc.killed) hhProc.kill('SIGTERM')
})

test('End-to-end FinTrustLoan smart contract lifecycle via Express API and local Hardhat node', async () => {
  const tokenFor = async (role: 'Borrower' | 'Lender' | 'Auditor' | 'Admin', tag: string) => {
    const user = await User.create({
      name: `Chain ${tag}`,
      email: `chain-${tag}@sample.test`,
      passwordHash: await bcrypt.hash('synthetic-pass-1234', 4),
      role,
    })
    return { id: user.id, token: jwt.sign({}, secret, { subject: user.id, issuer: 'smartlend-api', audience: 'smartlend-web', expiresIn: '15m' }) }
  }

  const [borrowerObj, lenderObj, auditorObj, adminObj] = await Promise.all([
    tokenFor('Borrower', 'borrower'),
    tokenFor('Lender', 'lender'),
    tokenFor('Auditor', 'auditor'),
    tokenFor('Admin', 'admin'),
  ])
  const borrowerToken = borrowerObj.token
  const lenderToken = lenderObj.token
  const auditorToken = auditorObj.token
  const adminToken = adminObj.token

  const req = async (path: string, { method = 'GET', token, body }: { method?: string; token?: string; body?: object } = {}) => {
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

  // 1. Verify blockchain status endpoint reports live Hardhat network and deployed contract
  const statusRes = await req('/blockchain/status', { token: lenderToken })
  assert.equal(statusRes.status, 200)
  assert.equal(statusRes.data.enabled, true)
  assert.equal(statusRes.data.connected, true)
  assert.equal(statusRes.data.chainId, 31337)
  assert.equal(statusRes.data.contractAddress, contractAddress)

  // 2. Borrower submits loan -> registered on FinTrustLoan contract
  const submitted = await req('/loans', { method: 'POST', token: borrowerToken, body: financials })
  assert.equal(submitted.status, 201)
  const loanId = submitted.data.loan.id as string
  assert.equal(submitted.data.loan.blockchain.onChainStatus, 'Registered')
  assert.equal(submitted.data.loan.blockchain.syncStatus, 'Synced')
  assert.equal(submitted.data.loan.blockchain.contractAddress, contractAddress)
  assert.match(submitted.data.loan.blockchain.transactionHash, /^0x[a-fA-F0-9]{64}$/)
  assert(submitted.data.loan.blockchain.blockNumber > 0)
  assert.equal((await req(`/loans/${loanId}/assign`, { method: 'PATCH', token: adminToken, body: { lenderId: lenderObj.id } })).status, 200)

  // 3. Disbursement before approval is rejected
  assert.equal((await req(`/loans/${loanId}/disburse`, { method: 'POST', token: lenderToken })).status, 409)

  // 4. Lender approves loan -> approved on-chain
  const approved = await req(`/loans/${loanId}/decision`, {
    method: 'PATCH',
    token: lenderToken,
    body: { status: 'Approved', reason: 'Verified income and local collateral check' },
  })
  assert.equal(approved.status, 200, JSON.stringify(approved.data))
  assert.equal(approved.data.loan.blockchain.onChainStatus, 'Approved')

  // 5. Borrower cannot disburse on-chain
  assert.equal((await req(`/loans/${loanId}/disburse`, { method: 'POST', token: borrowerToken })).status, 403)

  // 6. Lender disburses loan -> Disbursed on-chain with LoanDisbursed event
  const disbursed = await req(`/loans/${loanId}/disburse`, { method: 'POST', token: lenderToken })
  assert.equal(disbursed.status, 200)
  assert.equal(disbursed.data.loan.blockchain.onChainStatus, 'Disbursed')
  assert.equal(disbursed.data.loan.outstanding, 100000)

  // Duplicate disbursement blocked
  assert.equal((await req(`/loans/${loanId}/disburse`, { method: 'POST', token: lenderToken })).status, 409)

  // 7. Partial repayment -> updates both MongoDB and FinTrustLoan contract
  const partial = await req(`/loans/${loanId}/repayments`, {
    method: 'POST',
    token: borrowerToken,
    body: { amount: 40000, requestId: crypto.randomUUID() },
  })
  assert.equal(partial.status, 200)
  assert.equal(partial.data.loan.outstanding, 60000)
  assert.equal(partial.data.loan.blockchain.amountRepaid, 40000)
  assert.equal(partial.data.loan.blockchain.onChainStatus, 'Disbursed')
  assert.match(partial.data.loan.repayments[0].transactionHash, /^0x[a-fA-F0-9]{64}$/)

  // Excess repayment rejected
  assert.equal(
    (await req(`/loans/${loanId}/repayments`, {
      method: 'POST',
      token: borrowerToken,
      body: { amount: 60001, requestId: crypto.randomUUID() },
    })).status,
    409,
  )

  // 8. Final repayment marks contract status as Repaid
  const finalPay = await req(`/loans/${loanId}/repayments`, {
    method: 'POST',
    token: borrowerToken,
    body: { amount: 60000, requestId: crypto.randomUUID() },
  })
  assert.equal(finalPay.status, 200)
  assert.equal(finalPay.data.loan.outstanding, 0)
  assert.equal(finalPay.data.loan.blockchain.amountRepaid, 100000)
  assert.equal(finalPay.data.loan.blockchain.onChainStatus, 'Repaid')

  // 9. Auditor inspects live on-chain state & parsed events without borrower PII
  const auditChain = await req(`/loans/${loanId}/blockchain`, { token: auditorToken })
  assert.equal(auditChain.status, 200)
  assert.equal(auditChain.data.stored.borrowerAddress, undefined)
  assert.equal(auditChain.data.onChain.onChainStatus, 'Repaid')
  assert.equal(auditChain.data.onChain.outstandingBalance, 0)
  assert.deepEqual(
    auditChain.data.events.map((e: { event: string }) => e.event),
    ['LoanRegistered', 'LoanApproved', 'LoanDisbursed', 'RepaymentMade', 'RepaymentMade', 'LoanCompleted'],
  )

  // 10. Rejected loan stays Rejected on-chain and cannot be disbursed
  const second = await req('/loans', { method: 'POST', token: borrowerToken, body: financials })
  const secondId = second.data.loan.id as string
  assert.equal((await req(`/loans/${secondId}/assign`, { method: 'PATCH', token: adminToken, body: { lenderId: lenderObj.id } })).status, 200)
  const rejected = await req(`/loans/${secondId}/decision`, {
    method: 'PATCH',
    token: lenderToken,
    body: { status: 'Rejected', reason: 'Insufficient cash buffer' },
  })
  assert.equal(rejected.status, 200)
  assert.equal(rejected.data.loan.blockchain.onChainStatus, 'Rejected')
  assert.equal((await req(`/loans/${secondId}/disburse`, { method: 'POST', token: lenderToken })).status, 409)

  // 11. Failed blockchain RPC leaves MongoDB Pending (atomic consistency)
  const third = await req('/loans', { method: 'POST', token: borrowerToken, body: financials })
  const thirdId = third.data.loan.id as string
  assert.equal((await req(`/loans/${thirdId}/assign`, { method: 'PATCH', token: adminToken, body: { lenderId: lenderObj.id } })).status, 200)
  const brokenPort = await getFreePort()
  const brokenServer = createApp({
    MONGODB_URI: mongo.getUri(),
    JWT_SECRET: secret,
    HOST: '127.0.0.1',
    PORT: 4000,
    WEB_ORIGIN: 'http://localhost:3000',
    TRUST_PROXY_HOPS: 0,
    BLOCKCHAIN_RPC_URL: `http://127.0.0.1:${brokenPort}`,
    LOAN_CONTRACT_ADDRESS: contractAddress,
    BLOCKCHAIN_PRIVATE_KEY: operatorKey,
  }).listen(0, '127.0.0.1')
  await new Promise<void>(r => brokenServer.once('listening', r))
  const brokenAddr = brokenServer.address()
  assert(brokenAddr && typeof brokenAddr === 'object')
  try {
    const failedApprove = await fetch(`http://127.0.0.1:${brokenAddr.port}/api/v1/loans/${thirdId}/decision`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${lenderToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'Approved', reason: 'Should fail safely' }),
    })
    assert.equal(failedApprove.status, 502)
    const dbLoan = await Loan.findById(thirdId).orFail()
    assert.equal(dbLoan.status, 'Pending')

    // Verify blockchain and repayment audit records were written and hash-chain intact
    const logsRes = await req('/audit-logs?limit=50', { token: auditorToken })
    assert.equal(logsRes.status, 200)
    const actions = new Set(logsRes.data.logs.map((l: { action: string }) => l.action))
    for (const expectedAction of [
      'LOAN_SUBMITTED',
      'BLOCKCHAIN_LOAN_REGISTERED',
      'LOAN_APPROVED',
      'BLOCKCHAIN_LOAN_DECISION',
      'LOAN_DISBURSED',
      'BLOCKCHAIN_LOAN_DISBURSED',
      'REPAYMENT_INITIATED',
      'REPAYMENT_COMPLETED',
      'BLOCKCHAIN_REPAYMENT_RECORDED',
      'REPAYMENT_FAILED',
      'BLOCKCHAIN_SYNC_FAILED',
    ]) {
      assert.ok(actions.has(expectedAction), `Missing expected audit action: ${expectedAction}`)
    }
    const verifyRes = await req('/audit-logs/verify', { token: auditorToken })
    assert.equal(verifyRes.status, 200)
    assert.equal(verifyRes.data.valid, true)
    assert.equal(verifyRes.data.status, 'Verified')
  } finally {
    await new Promise<void>((res, rej) => brokenServer.close(err => (err ? rej(err) : res())))
  }
})

