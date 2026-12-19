import type { ErrorRequestHandler, Request, RequestHandler } from 'express'
import { ipKeyGenerator, rateLimit } from 'express-rate-limit'
import { ZodError } from 'zod'
import { expandAllowedOrigins } from '../config/env.js'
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
function readCookie(header: string | undefined, name: string) {
  if (!header) return undefined
  for (const part of header.split(';')) {
    const idx = part.indexOf('=')
    if (idx > 0 && part.slice(0, idx).trim() === name) return decodeURIComponent(part.slice(idx + 1).trim())
  }
  return undefined
}
function extractTrustedForwardedIp(header: string | string[] | undefined, trustProxySetting: unknown): string | null {
  const hops = typeof trustProxySetting === 'number' && Number.isInteger(trustProxySetting) && trustProxySetting > 0
    ? trustProxySetting
    : 0
  if (!hops || !header) return null
  const entries = (Array.isArray(header) ? header.join(',') : header)
    .split(',')
    .map(part => part.trim())
    .filter(Boolean)
  if (entries.length === 0) return null
  const target = entries[Math.max(0, entries.length - hops)]
  const match = /\bfor=(?:"?\[?([a-fA-F0-9:.]+)\]?(?::\d+)?"?)/i.exec(target)
  return match?.[1] ?? null
}
function authRateLimitKey(req: Request): string {
  const trustProxy = req.app.get('trust proxy')
  const expressIp = req.ip || req.socket.remoteAddress
  if (expressIp && (!trustProxy || (expressIp !== '127.0.0.1' && expressIp !== '::1' && expressIp !== '::ffff:127.0.0.1'))) {
    return ipKeyGenerator(expressIp)
  }
  const forwardedIp = extractTrustedForwardedIp(req.headers.forwarded, trustProxy)
  if (forwardedIp) return ipKeyGenerator(forwardedIp)
  return ipKeyGenerator(expressIp || '127.0.0.1')
}
export const authenticate = (auth: ReturnType<typeof createAuth>, webOrigin?: string): RequestHandler => {
  const allowedOrigins = webOrigin ? expandAllowedOrigins(webOrigin) : []
  return async (req, _res, next) => {
    const match = /^Bearer ([A-Za-z0-9_.-]+)$/i.exec(req.get('authorization') ?? '')
    if (match) {
      req.account = await auth.authenticate(match[1])
      next()
      return
    }
    const cookieToken = readCookie(req.headers.cookie, 'fintrust_session')
    if (!cookieToken || !/^[A-Za-z0-9_.-]+$/.test(cookieToken)) throw unauthorized()
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const origin = req.get('origin')
      const hasCustomHeader = req.get('x-requested-with') === 'XMLHttpRequest'
      if (!hasCustomHeader && (!origin || !allowedOrigins.includes(origin))) throw unauthorized()
    }
    req.account = await auth.authenticate(cookieToken)
    next()
  }
}
export const allow = (...roles: Role[]): RequestHandler => (req, _res, next) => {
  if (!roles.includes(account(req).role as Role)) throw forbidden()
  next()
}
export const requirePasswordChanged: RequestHandler = (req, _res, next) => {
  if (account(req).mustChangePassword) {
    throw new ApiError(
      403,
      'PASSWORD_CHANGE_REQUIRED',
      'You must change your temporary password before accessing this resource.',
    )
  }
  next()
}
export const authLimit = () => rateLimit({
  windowMs: 15 * 60_000,
  limit: 20,
  keyGenerator: authRateLimitKey,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, _res, next) => next(new ApiError(429, 'RATE_LIMIT', 'Too many authentication requests. Try again later.')),
})
export const errors: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) { next(err); return }
  if (err instanceof ApiError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, ...(err.meta ?? {}) } })
    return
  }
  if (err instanceof ZodError) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Check the submitted data.', fields: err.issues.map(issue => ({ field: issue.path.join('.'), message: issue.code === 'unrecognized_keys' ? 'Unexpected fields.' : issue.message })) } })
    return
  }
  if (err?.code === 11000) {
    const isEmailConflict = Boolean(err?.keyPattern && 'email' in err.keyPattern)
    res.status(409).json({
      error: {
        code: isEmailConflict ? 'EMAIL_EXISTS' : 'CONFLICT',
        message: isEmailConflict
          ? 'An account with this email address already exists. Please sign in instead.'
          : 'Account details or wallet are already in use.',
      },
    })
    return
  }
  if (err?.type === 'entity.parse.failed' || err?.type === 'entity.too.large' || err?.type === 'encoding.unsupported' || err?.type === 'charset.unsupported') {
    res.status(err.status).json({ error: { code: 'INVALID_BODY', message: 'Send a valid JSON body within the size limit.' } })
    return
  }
  console.error('Unhandled API error:', err instanceof Error ? err.name : 'UnknownError')
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'The request could not be completed.' } })
}
