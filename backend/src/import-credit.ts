import { createReadStream } from 'node:fs'
import mongoose from 'mongoose'
import { parse } from 'csv-parse'
import { loadConfig } from './config/env.js'
import { connectDatabase } from './config/database.js'
import { DATASET_VERSION } from './services/repayments.js'

const numericFields = [
  'monthly_income_inr',
  'monthly_expenses_inr',
  'existing_monthly_emi_inr',
  'existing_loan_count',
  'late_payments_last_12_months',
  'employment_duration_months',
  'savings_balance_inr',
  'requested_loan_amount_inr',
  'loan_tenure_months',
  'annual_interest_rate_percent',
  'estimated_new_emi_inr',
  'debt_to_income_ratio',
  'expense_to_income_ratio',
  'loan_to_annual_income_ratio',
  'savings_to_loan_ratio',
] as const

const categoricalRules: Record<string, readonly string[]> = {
  repayment_history: ['Poor', 'Fair', 'Good', 'Excellent'],
  previous_default: ['No', 'Yes'],
  income_stability: ['Irregular', 'Moderately Stable', 'Stable'],
  risk_category: ['Low', 'Medium', 'High'],
}

const requiredHeaders = ['application_id', ...numericFields, ...Object.keys(categoricalRules)]

async function run() {
  const filePath = process.argv[2]
  if (!filePath) throw new Error('Pass the SmartLend_AI_Synthetic_Training_Dataset_10000 CSV path.')
  await connectDatabase(loadConfig().MONGODB_URI)
  const collectionName = process.env.COLLECTION_NAME?.trim() || 'credit_risk_training'
  const records = mongoose.connection.db!.collection<{ _id: string }>(collectionName)

  const input = createReadStream(filePath)
  const csv = parse({
    bom: true,
    columns(headers: string[]) {
      const missing = requiredHeaders.filter(h => !headers.includes(h))
      if (missing.length > 0) {
        throw new Error(`CSV is missing expected SmartLend columns: ${missing.join(', ')}`)
      }
      return headers
    },
    skip_empty_lines: true,
    max_record_size: 16384,
  })
  input.on('error', error => csv.destroy(error))
  input.pipe(csv)

  let row = 0
  let batch: { updateOne: { filter: { _id: string }; update: { $set: Record<string, unknown> }; upsert: true } }[] = []
  try {
    for await (const record of csv as AsyncIterable<Record<string, string>>) {
      row++
      const applicationId = String(record.application_id ?? '').trim()
      if (!applicationId) throw new Error(`Missing application_id at CSV row ${row + 1}.`)

      const doc: Record<string, unknown> = {
        application_id: applicationId,
        dataset_version: DATASET_VERSION,
        source: 'SmartLend Synthetic INR Dataset',
        source_row: row,
        // Note: borrower_name is intentionally omitted from training records.
        // annual_interest_rate_percent is stored as metadata only and excluded from ML training.
      }

      for (const field of numericFields) {
        const raw = String(record[field] ?? '').trim()
        const value = raw === '' ? null : Number(raw)
        if (value === null || !Number.isFinite(value) || value < 0) {
          throw new Error(`Invalid numeric value for ${field} at CSV row ${row + 1}.`)
        }
        doc[field] = value
      }

      for (const [field, allowed] of Object.entries(categoricalRules)) {
        const value = String(record[field] ?? '').trim()
        if (!allowed.includes(value)) {
          throw new Error(`Invalid category for ${field} ('${value}') at CSV row ${row + 1}.`)
        }
        doc[field] = value
      }

      batch.push({
        updateOne: {
          filter: { _id: `smartlend-v1-${applicationId}` },
          update: { $set: doc },
          upsert: true,
        },
      })

      if (batch.length >= 1000) {
        await records.bulkWrite(batch)
        batch = []
      }
    }
    if (batch.length) await records.bulkWrite(batch)
    if (!row) throw new Error('No training rows found.')
    console.info(`Imported ${row} rows into '${collectionName}' (${DATASET_VERSION}).`)
  } finally {
    input.destroy()
    csv.destroy()
  }
}

run()
  .catch(err => {
    console.error('Import failed:', err instanceof Error ? err.message : 'UnknownError')
    process.exitCode = 1
  })
  .finally(() => mongoose.disconnect())
