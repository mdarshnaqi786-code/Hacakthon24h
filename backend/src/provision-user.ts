import mongoose from 'mongoose'
import { connectDatabase } from './config/database.js'
import { loadConfig } from './config/env.js'
import { User } from './models/index.js'
import { adminCreateStaffInput } from './validators/index.js'
import { hashPassword } from './services/auth.js'

async function run() {
  const [role, email, name] = process.argv.slice(2)
  if (role !== 'Lender' && role !== 'Admin' && role !== 'Auditor') throw new Error('Provision Lender, Admin or Auditor only.')
  if (process.stdin.isTTY) throw new Error('Supply the password on stdin using a secret manager or a hidden shell prompt.')
  let password = ''
  for await (const chunk of process.stdin.setEncoding('utf8')) {
    password += chunk
    if (Buffer.byteLength(password) > 74) throw new Error('Password input is too long.')
  }
  const { password: secret, ...profile } = adminCreateStaffInput.parse({
    name,
    email,
    role,
    password: password.replace(/\r?\n$/, ''),
  })
  await connectDatabase(loadConfig().MONGODB_URI)

  const existing = await User.findOne({ email: profile.email })
  if (existing) {
    console.info(`Account already exists: id=${existing.id} role=${existing.role} status=${existing.status}`)
    if (existing.role !== profile.role || existing.status !== 'Active') {
      throw new Error(`Existing account role/status mismatch: expected role=${profile.role} status=Active, found role=${existing.role} status=${existing.status}`)
    }
    return
  }

  const user = await User.create({ ...profile, passwordHash: await hashPassword(secret) })
  console.info(`Created ${user.role} user: id=${user.id} email=${user.email} status=${user.status}`)
}
run().catch(err => {
  console.error('Provisioning failed:', err instanceof Error ? err.message : 'UnknownError')
  process.exitCode = 1
}).finally(() => mongoose.disconnect())
