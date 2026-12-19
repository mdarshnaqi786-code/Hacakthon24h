import mongoose from 'mongoose'
import { AuditLog, Document, Loan, User, WalletChallenge } from '../models/index.js'

export async function connectDatabase(uri: string) {
  mongoose.set('bufferCommands', false)
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 })
  // Ensure unique and TTL indexes exist before accepting requests.
  await Promise.all([
    User.createIndexes(),
    Loan.createIndexes(),
    WalletChallenge.createIndexes(),
    Document.createIndexes(),
    AuditLog.createIndexes(),
  ])
  return { databaseName: mongoose.connection.name }
}
