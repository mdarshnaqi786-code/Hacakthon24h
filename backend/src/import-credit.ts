import { createReadStream } from 'node:fs'
import mongoose from 'mongoose'
import { parse } from 'csv-parse'
import { loadConfig } from './config/env.js'
import { connectDatabase } from './config/database.js'

const fields = ['MonthlyIncome', 'DebtRatio', 'RevolvingUtilizationOfUnsecuredLines', 'NumberOfTime30-59DaysPastDueNotWorse', 'NumberOfTime60-89DaysPastDueNotWorse', 'NumberOfTimes90DaysLate', 'NumberOfOpenCreditLinesAndLoans', 'NumberRealEstateLoansOrLines', 'SeriousDlqin2yrs'] as const
async function run() {
  const path = process.argv[2]
  if (!path) throw new Error('Pass the Kaggle cs-training.csv path.')
  await connectDatabase(loadConfig().MONGODB_URI)
  const collectionName = process.env.COLLECTION_NAME?.trim() || 'credit_risk_training'
  const records = mongoose.connection.db!.collection<{ _id: string }>(collectionName)
  const input = createReadStream(path)
  const csv = parse({ bom: true, columns(headers: string[]) {
    if (!fields.every(f => headers.includes(f))) throw new Error('CSV does not contain the expected training headers.')
    return headers.map((h, i) => i === 0 && !h ? 'sourceRow' : h)
  }, skip_empty_lines: true, max_record_size: 8192 })
  input.on('error', error => csv.destroy(error))
  input.pipe(csv)
  let row = 0
  let batch: { updateOne: { filter: { _id: string }; update: { $set: Record<string, unknown> }; upsert: true } }[] = []
  try {
    for await (const record of csv) {
      row++
      const values = Object.fromEntries(fields.map(field => {
        const raw = String(record[field] ?? '').trim()
        const value = !raw || raw.toUpperCase() === 'NA' ? null : Number(raw)
        if ((value !== null && !Number.isFinite(value)) || (field === 'SeriousDlqin2yrs' && value !== 0 && value !== 1)) {
          throw new Error(`Invalid ${field} at CSV row ${row + 1}.`)
        }
        return [field, value]
      }))
      batch.push({ updateOne: { filter: { _id: `gmsc-train-${row}` }, update: { $set: { ...values, source: 'Give Me Some Credit', sourceRow: row } }, upsert: true } })
      if (batch.length >= 1000) { await records.bulkWrite(batch); batch = [] }
    }
    if (batch.length) await records.bulkWrite(batch)
    if (!row) throw new Error('No training rows found.')
    console.info(`Imported ${row} training rows to kaggle_credit_training.`)
  } finally { input.destroy(); csv.destroy() }
}
run().catch(err => { console.error('Import failed. Verify the Atlas configuration and official training CSV. Completed batches can be safely retried.', err?.name ?? 'Error'); process.exitCode = 1 }).finally(() => mongoose.disconnect())
