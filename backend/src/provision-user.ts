import mongoose from 'mongoose'
import { connectDatabase } from './config/database.js'
import { loadConfig } from './config/env.js'
import { User } from './models/index.js'
import { registerInput } from './validators/index.js'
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
  const { password: secret, ...profile } = registerInput.parse({ name, email, password: password.replace(/\r?\n$/, '') })
  await connectDatabase(loadConfig().MONGODB_URI)
  const user = await User.create({ ...profile, role, passwordHash: await hashPassword(secret) })
  console.info(`Created ${role} user: ${user.id}`)
}
run().catch(err => {
  console.error('Provisioning failed. Check the role, unique demo email, password length, and environment configuration.', err?.name ?? '')
  process.exitCode = 1
}).finally(() => mongoose.disconnect())
