import type { Request, Response } from 'express'
import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken'
import { randomBytes } from 'node:crypto'
import { verifyMessage } from 'ethers'
import { User, WalletChallenge, type Role } from '../models/index.js'
import type { Config } from '../config/env.js'
import { ApiError, unauthorized } from '../utils/errors.js'
import { objectId } from '../validators/index.js'

export type Account = InstanceType<typeof User>
const issuer = 'smartlend-api'
const audience = 'smartlend-web'
const rounds = 12
// A valid bcrypt hash is generated at startup so missing accounts still perform a comparison.
export function createAuth(config: Config) {
  const dummyHash = bcrypt.hash(randomBytes(24).toString('hex'), rounds)
  const sign = (user: Account) => jwt.sign({}, config.JWT_SECRET, { algorithm: 'HS256', subject: user.id, issuer, audience, expiresIn: 15 * 60 })
  return {
    async verifyPasswordLogin(email: string, password: string, selectedRole: Role): Promise<Account> {
      const user = await User.findOne({ email }).select('+passwordHash')
      const match = await bcrypt.compare(password, user?.passwordHash ?? await dummyHash)
      if (!match || !user || user.status !== 'Active' || user.role !== selectedRole) {
        throw new ApiError(
          401,
          'INVALID_CREDENTIALS',
          'Invalid email, password, or selected role. Please verify your credentials and try again.',
        )
      }
      return user
    },
    async passwordLogin(email: string, password: string, selectedRole: Role) {
      const user = await this.verifyPasswordLogin(email, password, selectedRole)
      return this.session(user)
    },
    session(user: Account) { return { accessToken: sign(user), tokenType: 'Bearer', expiresIn: 900, user: publicUser(user) } },
    async authenticate(token: string) {
      let id: string
      try {
        const decoded = jwt.verify(token, config.JWT_SECRET, { algorithms: ['HS256'], issuer, audience, maxAge: '15m' })
        id = objectId.parse(typeof decoded === 'string' ? undefined : decoded.sub)
      } catch { throw unauthorized() }
      const user = await User.findOne({ _id: id, status: 'Active' })
      if (!user) throw unauthorized()
      return user
    },
    async challenge(address: string, purpose: 'link' | 'login', user?: Account) {
      const nonce = randomBytes(32).toString('hex')
      const expiresAt = new Date(Date.now() + 5 * 60_000)
      const message = [
        'SmartLend AI — sign a demo authentication request',
        `Origin: ${config.WEB_ORIGIN}`, `Action: ${purpose === 'link' ? 'Link wallet to account' : 'Sign in with linked wallet'}`,
        `Address: ${address}`, ...(user ? [`Account ID: ${user.id}`] : []),
        `Nonce: ${nonce}`, `Expires: ${expiresAt.toISOString()}`,
        'This signature does not authorize a transaction or move funds.',
      ].join('\n')
      await WalletChallenge.create({ nonce, user: user?._id, message, purpose, address, expiresAt })
      return { nonce, message, expiresAt }
    },
    async consume(nonce: string, signature: string, purpose: 'link' | 'login', user?: Account) {
      const filter = { nonce, purpose, ...(user ? { user: user._id } : {}), expiresAt: { $gt: new Date() } }
      const challenge = await WalletChallenge.findOne(filter)
      if (!challenge) throw unauthorized()
      let signer: string
      try { signer = verifyMessage(challenge.message, signature).toLowerCase() } catch { throw unauthorized() }
      if (signer !== challenge.address) throw unauthorized()
      const consumed = await WalletChallenge.findOneAndDelete({ ...filter, _id: challenge._id, expiresAt: { $gt: new Date() } })
      if (!consumed) throw unauthorized()
      if (purpose === 'link' && user) {
        const updated = await User.findOneAndUpdate({ _id: user._id, status: 'Active', $or: [{ walletAddress: { $exists: false } }, { walletAddress: signer }] }, { $set: { walletAddress: signer } }, { returnDocument: 'after' })
        if (!updated) throw new ApiError(409, 'WALLET_ALREADY_LINKED', 'This account already has a linked wallet.')
        return updated
      }
      const account = await User.findOne({ walletAddress: signer, status: 'Active' })
      if (!account) throw unauthorized()
      return account
    },
  }
}
export const SESSION_COOKIE = 'fintrust_session'

function cookieOptions(req: Request, maxAge?: number) {
  const isHttps = req.secure || req.get('x-forwarded-proto') === 'https'
  return {
    httpOnly: true,
    secure: isHttps,
    sameSite: (isHttps ? 'none' : 'lax') as 'none' | 'lax',
    ...(isHttps ? { partitioned: true } : {}),
    path: '/api/v1',
    ...(maxAge !== undefined ? { maxAge } : {}),
  }
}

export function setSessionCookie(res: Response, req: Request, token: string) {
  res.cookie(SESSION_COOKIE, token, cookieOptions(req, 15 * 60_000))
}

export function clearSessionCookie(res: Response, req: Request) {
  res.clearCookie(SESSION_COOKIE, cookieOptions(req))
}

export const hashPassword = (password: string) => bcrypt.hash(password, rounds)
export const verifyPassword = (password: string, passwordHash: string) => bcrypt.compare(password, passwordHash)
export function publicUser(user: Account) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone ?? null,
    role: user.role,
    status: user.status,
    mustChangePassword: Boolean(user.mustChangePassword),
    walletAddress: user.walletAddress ?? null,
    createdAt: user.createdAt,
  }
}
