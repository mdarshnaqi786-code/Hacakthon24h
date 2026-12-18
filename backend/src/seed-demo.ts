import mongoose from 'mongoose'
import { connectDatabase } from './config/database.js'
import { LoanProduct, User, type Role } from './models/index.js'
import { hashPassword } from './services/auth.js'

const demoAccounts: Array<{ name: string; email: string; phone: string; role: Role }> = [
  { name: 'Aarav Demo Borrower', email: 'borrower@fintrust.test', phone: '+91 90000 10001', role: 'Borrower' },
  { name: 'Meera Demo Lender', email: 'lender@fintrust.test', phone: '+91 90000 10002', role: 'Lender' },
  { name: 'Rohan Demo Admin', email: 'admin@fintrust.test', phone: '+91 90000 10003', role: 'Admin' },
  { name: 'Kavya Demo Auditor', email: 'auditor@fintrust.test', phone: '+91 90000 10004', role: 'Auditor' },
]

const defaultProducts = [
  {
    name: 'Personal Flex Loan',
    description: 'Short-term unsecured personal credit with transparent monthly installments.',
    minAmount: 10_000,
    maxAmount: 500_000,
    maxTenureMonths: 36,
    indicativeApr: 12,
    active: true,
  },
  {
    name: 'Micro Business Credit',
    description: 'Working capital support for small merchants and self-employed founders.',
    minAmount: 25_000,
    maxAmount: 1_500_000,
    maxTenureMonths: 48,
    indicativeApr: 13.5,
    active: true,
  },
  {
    name: 'Education Bridge Loan',
    description: 'Skill certification and tuition financing with flexible tenure options.',
    minAmount: 15_000,
    maxAmount: 800_000,
    maxTenureMonths: 60,
    indicativeApr: 10.5,
    active: true,
  },
]

async function readSeedPassword(): Promise<string> {
  const fromEnv = process.env.DEMO_SEED_PASSWORD?.trim()
  if (fromEnv) return fromEnv
  if (!process.stdin.isTTY) {
    let raw = ''
    for await (const chunk of process.stdin.setEncoding('utf8')) {
      raw += chunk
      if (Buffer.byteLength(raw) > 74) throw new Error('Password input exceeds 72 bytes.')
    }
    const trimmed = raw.replace(/\r?\n$/, '')
    if (trimmed) return trimmed
  }
  throw new Error('Set DEMO_SEED_PASSWORD (>= 12 chars) or pipe a password via stdin to seed demo users.')
}

async function run() {
  const mongoUri = process.env.MONGODB_URI?.trim()
  if (!mongoUri) throw new Error('MONGODB_URI must be set in backend/.env.')
  const secret = await readSeedPassword()
  if (secret.length < 12 || Buffer.byteLength(secret, 'utf8') > 72) {
    throw new Error('DEMO_SEED_PASSWORD must be 12 to 72 UTF-8 bytes.')
  }
  await connectDatabase(mongoUri)
  const passwordHash = await hashPassword(secret)

  for (const account of demoAccounts) {
    await User.findOneAndUpdate(
      { email: account.email },
      { $set: { name: account.name, phone: account.phone, role: account.role, status: 'Active', passwordHash } },
      { upsert: true, returnDocument: 'after', runValidators: true },
    )
    console.info(`Seeded ${account.role}: ${account.email}`)
  }

  for (const product of defaultProducts) {
    await LoanProduct.findOneAndUpdate(
      { name: product.name },
      { $setOnInsert: product },
      { upsert: true, returnDocument: 'after', runValidators: true },
    )
  }
  console.info(`Ensured ${defaultProducts.length} demo loan products exist.`)
}

run().catch(err => {
  console.error('Demo seeding failed:', err instanceof Error ? err.message : 'UnknownError')
  process.exitCode = 1
}).finally(() => mongoose.disconnect())
