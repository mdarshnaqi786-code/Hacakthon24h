import { Router } from 'express'
import { account, allow, authenticate, authLimit } from '../middleware/security.js'
import { rateLimit } from 'express-rate-limit'
import { User } from '../models/index.js'
import { createAuth, hashPassword, publicUser } from '../services/auth.js'
import { challengeInput, loginInput, registerInput, signatureInput } from '../validators/index.js'
import { decideLoan, disburseLoan, getLoan, listLoans, repayLoan, submitLoan } from '../controllers/loans.js'
import { createTicket, listTickets, replyToTicket } from '../controllers/support.js'
import { ApiError } from '../utils/errors.js'
import type { Config } from '../config/env.js'

export function routes(config: Config) {
  const router = Router()
  const auth = createAuth(config)
  const requireAuth = authenticate(auth)
  router.use('/auth', authLimit())

  router.post('/auth/register', async (req, res) => {
    const { password, ...profile } = registerInput.parse(req.body)
    const user = await User.create({ ...profile, passwordHash: await hashPassword(password), role: 'Borrower' })
    res.status(201).json(auth.session(user))
  })
  router.post('/auth/login', async (req, res) => {
    const input = loginInput.parse(req.body)
    res.json(await auth.passwordLogin(input.email, input.password))
  })
  router.get('/me', requireAuth, (req, res) => { res.json({ user: publicUser(account(req)) }) })
  router.post('/auth/wallet/link/challenge', requireAuth, async (req, res) => {
    res.json(await auth.challenge(challengeInput.parse(req.body).address, 'link', account(req)))
  })
  router.post('/auth/wallet/link/verify', requireAuth, async (req, res) => {
    const { nonce, signature } = signatureInput.parse(req.body)
    res.json({ user: publicUser(await auth.consume(nonce, signature, 'link', account(req))) })
  })
  router.post('/auth/wallet/login/challenge', async (req, res) => {
    res.json(await auth.challenge(challengeInput.parse(req.body).address, 'login'))
  })
  router.post('/auth/wallet/login/verify', async (req, res) => {
    const { nonce, signature } = signatureInput.parse(req.body)
    res.json(auth.session(await auth.consume(nonce, signature, 'login')))
  })

  router.use('/loans', requireAuth)
  router.post('/loans', allow('Borrower'), submitLoan)
  router.get('/loans', allow('Borrower', 'Lender', 'Admin', 'Auditor'), listLoans)
  router.get('/loans/:id', allow('Borrower', 'Lender', 'Admin', 'Auditor'), getLoan)
  router.patch('/loans/:id/decision', allow('Lender'), decideLoan)
  router.post('/loans/:id/disburse', allow('Lender'), disburseLoan)
  router.post('/loans/:id/repayments', allow('Borrower'), repayLoan)
  router.use('/support', requireAuth)
  router.get('/support', allow('Borrower', 'Admin'), listTickets)
  router.post('/support', allow('Borrower'), rateLimit({
    windowMs: 60 * 60_000, limit: 10, keyGenerator: req => account(req).id, standardHeaders: 'draft-8', legacyHeaders: false,
    handler: (_req, _res, next) => next(new ApiError(429, 'RATE_LIMIT', 'Too many support requests. Try again later.')),
  }), createTicket)
  router.patch('/support/:id/reply', allow('Admin'), replyToTicket)
  return router
}
