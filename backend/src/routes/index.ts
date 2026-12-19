import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import type { Config } from '../config/env.js'
import { createAiController } from '../controllers/ai.js'
import { getAuditLogById, getAuditStatus, listAuditLogs, verifyAuditLogs } from '../controllers/auditLogs.js'
import { createBlockchainController } from '../controllers/blockchain.js'
import { createDocumentController, handleDocumentUploadMiddleware } from '../controllers/documents.js'
import { createLoanController } from '../controllers/loans.js'
import { createProduct, listProducts, updateProduct } from '../controllers/products.js'
import { createTicket, listTickets, replyToTicket } from '../controllers/support.js'
import { createLenderAccount, createStaffUser, createUser, listUsers, resetLenderPassword, updateUser } from '../controllers/users.js'
import { account, allow, authenticate, authLimit, requirePasswordChanged } from '../middleware/security.js'
import { User, type Role } from '../models/index.js'
import { recordAuditEvent } from '../services/auditLedger.js'
import { clearSessionCookie, createAuth, hashPassword, publicUser, SESSION_COOKIE, setSessionCookie, verifyPassword } from '../services/auth.js'
import { ApiError } from '../utils/errors.js'
import { challengeInput, changePasswordInput, loginInput, registerInput, signatureInput } from '../validators/index.js'

function readSessionToken(header: string | undefined, cookieHeader: string | undefined) {
  const bearer = /^Bearer ([A-Za-z0-9_.-]+)$/i.exec(header ?? '')
  if (bearer) return bearer[1]
  if (!cookieHeader) return undefined
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=')
    if (idx > 0 && part.slice(0, idx).trim() === SESSION_COOKIE) {
      return decodeURIComponent(part.slice(idx + 1).trim())
    }
  }
  return undefined
}

export function routes(config: Config) {
  const router = Router()
  const auth = createAuth(config)
  const loans = createLoanController(config)
  const ai = createAiController(config)
  const blockchain = createBlockchainController(config)
  const documents = createDocumentController(config)
  const requireAuth = authenticate(auth, config.WEB_ORIGIN)
  router.use('/auth', authLimit())

  router.post('/auth/register', async (req, res) => {
    const { password, role: _requestedRole, ...profile } = registerInput.parse(req.body)
    const user = await User.create({ ...profile, passwordHash: await hashPassword(password), role: 'Borrower' })
    const session = auth.session(user)
    await recordAuditEvent({
      actorId: user.id,
      actorRole: user.role as Role,
      action: 'USER_REGISTERED',
      entityType: 'User',
      entityId: user.id,
      details: { role: user.role, method: 'password' },
    })
    setSessionCookie(res, req, session.accessToken)
    res.status(201).json(session)
  })
  router.post('/auth/login', async (req, res) => {
    const input = loginInput.parse(req.body)
    try {
      const session = await auth.passwordLogin(input.email, input.password, input.role)
      await recordAuditEvent({
        actorId: session.user.id,
        actorRole: session.user.role as Role,
        action: 'USER_LOGIN',
        entityType: 'User',
        entityId: session.user.id,
        details: { method: 'password', role: session.user.role },
      })
      setSessionCookie(res, req, session.accessToken)
      res.json(session)
    } catch (err) {
      const matched = await User.findOne({ email: input.email }).select('_id role status').lean()
      await recordAuditEvent({
        actorId: matched ? String(matched._id) : 'anonymous',
        actorRole: input.role,
        action: 'USER_LOGIN_FAILED',
        entityType: 'User',
        entityId: matched ? String(matched._id) : 'anonymous',
        details: {
          method: 'password',
          selectedRole: input.role,
          accountMatched: Boolean(matched),
          reason: matched && matched.status !== 'Active'
            ? 'ACCOUNT_DISABLED'
            : matched && matched.role !== input.role
              ? 'ROLE_MISMATCH'
              : 'INVALID_CREDENTIALS',
        },
      })
      throw err
    }
  })
  router.post('/auth/logout', async (req, res) => {
    const token = readSessionToken(req.get('authorization'), req.headers.cookie)
    if (token && /^[A-Za-z0-9_.-]+$/.test(token)) {
      try {
        const actor = await auth.authenticate(token)
        await recordAuditEvent({
          actorId: actor.id,
          actorRole: actor.role as Role,
          action: 'USER_LOGOUT',
          entityType: 'User',
          entityId: actor.id,
          details: { role: actor.role },
        })
      } catch {
        // Expired or invalid tokens still clear cookies without failing logout.
      }
    }
    clearSessionCookie(res, req)
    res.json({ ok: true })
  })
  router.post('/auth/change-password', requireAuth, async (req, res) => {
    const input = changePasswordInput.parse(req.body)
    const caller = account(req)
    const user = await User.findById(caller._id).select('+passwordHash')
    if (!user) throw new ApiError(401, 'UNAUTHORIZED', 'Authentication required.')
    const match = await verifyPassword(input.currentPassword, user.passwordHash)
    if (!match) {
      throw new ApiError(400, 'INVALID_CURRENT_PASSWORD', 'Current temporary password is incorrect.')
    }
    user.passwordHash = await hashPassword(input.newPassword)
    user.mustChangePassword = false
    user.passwordChangedAt = new Date()
    await user.save()
    const session = auth.session(user)
    await recordAuditEvent({
      actorId: user.id,
      actorRole: user.role as Role,
      action: 'PASSWORD_CHANGED',
      entityType: 'User',
      entityId: user.id,
      details: { role: user.role, forcedFirstLogin: Boolean(caller.mustChangePassword) },
    })
    setSessionCookie(res, req, session.accessToken)
    res.json({ ...session, message: 'Password updated successfully.' })
  })
  router.get('/me', requireAuth, (req, res) => {
    const session = auth.session(account(req))
    setSessionCookie(res, req, session.accessToken)
    res.json(session)
  })
  router.post('/auth/wallet/link/challenge', requireAuth, async (req, res) => {
    res.json(await auth.challenge(challengeInput.parse(req.body).address, 'link', account(req)))
  })
  router.post('/auth/wallet/link/verify', requireAuth, async (req, res) => {
    const { nonce, signature } = signatureInput.parse(req.body)
    const updated = await auth.consume(nonce, signature, 'link', account(req))
    await recordAuditEvent({
      actorId: updated.id,
      actorRole: updated.role as Role,
      action: 'WALLET_LINKED',
      entityType: 'User',
      entityId: updated.id,
      details: { walletAddress: updated.walletAddress ?? null },
    })
    res.json({ user: publicUser(updated) })
  })
  router.post('/auth/wallet/login/challenge', async (req, res) => {
    res.json(await auth.challenge(challengeInput.parse(req.body).address, 'login'))
  })
  router.post('/auth/wallet/login/verify', async (req, res) => {
    const { nonce, signature } = signatureInput.parse(req.body)
    const user = await auth.consume(nonce, signature, 'login')
    const session = auth.session(user)
    await recordAuditEvent({
      actorId: user.id,
      actorRole: user.role as Role,
      action: 'USER_LOGIN',
      entityType: 'User',
      entityId: user.id,
      details: { method: 'wallet', role: user.role },
    })
    setSessionCookie(res, req, session.accessToken)
    res.json(session)
  })

  router.get('/ai/health', requireAuth, requirePasswordChanged, allow('Lender', 'Admin', 'Auditor'), ai.checkHealth)
  router.get('/ai/metrics', requireAuth, requirePasswordChanged, allow('Borrower', 'Lender', 'Admin', 'Auditor'), ai.getMetrics)
  router.get('/blockchain/status', requireAuth, requirePasswordChanged, allow('Borrower', 'Lender', 'Admin', 'Auditor'), blockchain.getStatus)

  router.use('/audit-logs', requireAuth, requirePasswordChanged)
  router.get('/audit-logs/status', allow('Borrower', 'Lender', 'Admin', 'Auditor'), getAuditStatus)
  router.get('/audit-logs/verify', allow('Admin', 'Auditor'), verifyAuditLogs)
  router.get('/audit-logs', allow('Borrower', 'Lender', 'Admin', 'Auditor'), listAuditLogs)
  router.get('/audit-logs/:id', allow('Borrower', 'Lender', 'Admin', 'Auditor'), getAuditLogById)

  router.use('/users', requireAuth, requirePasswordChanged, allow('Admin'))
  router.get('/users', listUsers)
  router.post('/users', createUser)
  router.patch('/users/:id', updateUser)
  router.post('/admin/users', requireAuth, requirePasswordChanged, allow('Admin'), createStaffUser)
  router.post('/admin/lenders', requireAuth, requirePasswordChanged, allow('Admin'), createLenderAccount)
  router.post('/admin/lenders/:id/reset-password', requireAuth, requirePasswordChanged, allow('Admin'), resetLenderPassword)

  router.use('/products', requireAuth, requirePasswordChanged)
  router.get('/products', allow('Borrower', 'Lender', 'Admin', 'Auditor'), listProducts)
  router.post('/products', allow('Admin'), createProduct)
  router.patch('/products/:id', allow('Admin'), updateProduct)

  router.use('/loans', requireAuth, requirePasswordChanged)
  router.post('/loans', allow('Borrower'), loans.submitLoan)
  router.get('/loans', allow('Borrower', 'Lender', 'Admin', 'Auditor'), loans.listLoans)
  router.get('/loans/:id', allow('Borrower', 'Lender', 'Admin', 'Auditor'), loans.getLoan)
  router.get('/loans/:id/blockchain', allow('Borrower', 'Lender', 'Admin', 'Auditor'), loans.getLoanBlockchain)
  router.post('/loans/:id/blockchain/register', allow('Lender', 'Admin'), loans.registerLoanOnChain)
  router.post('/loans/:id/assess', allow('Borrower', 'Lender', 'Admin'), loans.assessLoan)
  router.patch('/loans/:id/assign', allow('Admin'), loans.assignLoan)
  router.patch('/loans/:id/decision', allow('Lender'), loans.decideLoan)
  router.post('/loans/:id/disburse', allow('Lender'), loans.disburseLoan)
  router.post('/loans/:id/repayments', allow('Borrower'), loans.repayLoan)
  router.use('/documents', requireAuth, requirePasswordChanged)
  router.get('/documents/status', allow('Borrower', 'Lender', 'Admin', 'Auditor'), documents.getStorageStatus)
  router.post('/documents/upload', allow('Borrower', 'Admin'), handleDocumentUploadMiddleware, documents.uploadDocument)
  router.get('/documents', allow('Borrower', 'Lender', 'Admin', 'Auditor'), documents.listDocuments)
  router.get('/documents/:id/download', allow('Borrower', 'Lender', 'Admin'), documents.downloadDocument)
  router.get('/documents/:id/verify', allow('Borrower', 'Lender', 'Admin', 'Auditor'), documents.verifyDocument)
  router.get('/documents/:id', allow('Borrower', 'Lender', 'Admin', 'Auditor'), documents.getDocument)
  router.delete('/documents/:id', allow('Borrower', 'Admin'), documents.archiveDocument)

  router.use('/support', requireAuth, requirePasswordChanged)
  router.get('/support', allow('Borrower', 'Admin'), listTickets)
  router.post('/support', allow('Borrower'), rateLimit({
    windowMs: 60 * 60_000, limit: 10, keyGenerator: req => account(req).id, standardHeaders: 'draft-8', legacyHeaders: false,
    handler: (_req, _res, next) => next(new ApiError(429, 'RATE_LIMIT', 'Too many support requests. Try again later.')),
  }), createTicket)
  router.patch('/support/:id/reply', allow('Admin'), replyToTicket)
  return router
}

