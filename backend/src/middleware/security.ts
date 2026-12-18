import type { ErrorRequestHandler, Request, RequestHandler } from 'express'
import { rateLimit } from 'express-rate-limit'
import { ZodError } from 'zod'
import type { Role } from '../models/index.js'
import type { Account, createAuth } from '../services/auth.js'
import { ApiError, forbidden, unauthorized } from '../utils/errors.js'

declare global {
  namespace Express { interface Request { account?: Account } }
}
export function account(req: Request) {
  if (!req.account) throw unauthorized()
  return req.account
}
export const authenticate = (auth: ReturnType<typeof createAuth>): RequestHandler => async (req, _res, next) => {
  const match = /^Bearer ([A-Za-z0-9_.-]+)$/i.exec(req.get('authorization') ?? '')
  if (!match) throw unauthorized()
  req.account = await auth.authenticate(match[1])
  next()
}
export const allow = (...roles: Role[]): RequestHandler => (req, _res, next) => {
  if (!roles.includes(account(req).role as Role)) throw forbidden()
  next()
}
export const authLimit = () => rateLimit({
  windowMs: 15 * 60_000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false,
  handler: (_req, _res, next) => next(new ApiError(429, 'RATE_LIMIT', 'Too many authentication requests. Try again later.')),
})
export const errors: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) { next(err); return }
  if (err instanceof ApiError) { res.status(err.status).json({ error: { code: err.code, message: err.message } }); return }
  if (err instanceof ZodError) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Check the submitted data.', fields: err.issues.map(issue => ({ field: issue.path.join('.'), message: issue.code === 'unrecognized_keys' ? 'Unexpected fields.' : issue.message })) } })
    return
  }
  if (err?.code === 11000) { res.status(409).json({ error: { code: 'CONFLICT', message: 'Account details or wallet are already in use.' } }); return }
  if (err?.type === 'entity.parse.failed' || err?.type === 'entity.too.large' || err?.type === 'encoding.unsupported' || err?.type === 'charset.unsupported') {
    res.status(err.status).json({ error: { code: 'INVALID_BODY', message: 'Send a valid JSON body within the size limit.' } })
    return
  }
  console.error('Unhandled API error:', err instanceof Error ? err.name : 'UnknownError')
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'The request could not be completed.' } })
}
