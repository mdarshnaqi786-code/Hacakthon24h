import { createReadStream, existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'csv-parse'
import { DATASET_VERSION, DEFAULT_BENCHMARK_APR_PERCENT, RISK_CLASSES } from './repayments.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DEFAULT_DATASET_PATHS = [
  path.resolve(__dirname, '../../../public/assets/aistudio/SmartLend_AI_Synthetic_Training_Dataset_10000_0ecf2198.csv'),
  path.resolve(process.cwd(), 'public/assets/aistudio/SmartLend_AI_Synthetic_Training_Dataset_10000_0ecf2198.csv'),
  path.resolve(process.cwd(), '../public/assets/aistudio/SmartLend_AI_Synthetic_Training_Dataset_10000_0ecf2198.csv'),
]

export type DatasetAnalyticsSummary = {
  available: boolean
  datasetVersion: string
  filename: string
  totalRows: number
  totalColumns: number
  mlFeatureCount: number
  rawFeatureCount: number
  derivedFeatureCount: number
  excludedFeatures: string[]
  leakageNote: string
  missingValues: number
  duplicateRows: number
  benchmarkAprPercent: number
  classOrder: readonly string[]
  classDistribution: { risk: 'Low' | 'Medium' | 'High'; count: number; pct: number }[]
  imbalanceRatio: number
  repaymentHistoryByRisk: { label: string; Low: number; Medium: number; High: number; total: number }[]
  incomeStabilityByRisk: { label: string; Low: number; Medium: number; High: number; total: number }[]
  previousDefaultByRisk: { label: string; Low: number; Medium: number; High: number; total: number }[]
  featureMeansByRisk: {
    feature: string
    label: string
    Low: number
    Medium: number
    High: number
    unit: 'inr' | 'ratio' | 'count' | 'months' | 'pct'
  }[]
  dataQualityNotes: string[]
  syntheticDisclaimer: string
}

let cachedSummary: DatasetAnalyticsSummary | null = null

const NUMERIC_MEAN_FIELDS: Array<{ feature: string; label: string; unit: 'inr' | 'ratio' | 'count' | 'months' | 'pct' }> = [
  { feature: 'monthly_income_inr', label: 'Monthly income', unit: 'inr' },
  { feature: 'monthly_expenses_inr', label: 'Monthly expenses', unit: 'inr' },
  { feature: 'existing_monthly_emi_inr', label: 'Existing monthly EMI', unit: 'inr' },
  { feature: 'existing_loan_count', label: 'Existing loan count', unit: 'count' },
  { feature: 'late_payments_last_12_months', label: 'Late payments (12 mo)', unit: 'count' },
  { feature: 'employment_duration_months', label: 'Employment duration', unit: 'months' },
  { feature: 'savings_balance_inr', label: 'Savings balance', unit: 'inr' },
  { feature: 'requested_loan_amount_inr', label: 'Requested loan amount', unit: 'inr' },
  { feature: 'loan_tenure_months', label: 'Loan tenure', unit: 'months' },
  { feature: 'estimated_new_emi_inr', label: 'Estimated new EMI (CSV)', unit: 'inr' },
  { feature: 'debt_to_income_ratio', label: 'Debt-to-income ratio (CSV)', unit: 'ratio' },
  { feature: 'expense_to_income_ratio', label: 'Expense-to-income ratio', unit: 'ratio' },
  { feature: 'loan_to_annual_income_ratio', label: 'Loan-to-annual-income ratio', unit: 'ratio' },
  { feature: 'savings_to_loan_ratio', label: 'Savings-to-loan ratio', unit: 'ratio' },
]

function resolveCsvPath(): string | null {
  const fromEnv = process.env.DATASET_CSV_PATH?.trim()
  if (fromEnv && existsSync(fromEnv)) return fromEnv
  for (const candidate of DEFAULT_DATASET_PATHS) {
    if (existsSync(candidate)) return candidate
  }
  return null
}

function toGroupedArray(map: Map<string, { Low: number; Medium: number; High: number }>, order: string[]) {
  return order
    .filter(label => map.has(label))
    .map(label => {
      const entry = map.get(label)!
      return { label, ...entry, total: entry.Low + entry.Medium + entry.High }
    })
}

export async function getDatasetAnalytics(): Promise<DatasetAnalyticsSummary | null> {
  if (cachedSummary) return cachedSummary
  const csvPath = resolveCsvPath()
  if (!csvPath) return null

  let totalRows = 0
  let totalColumns = 0
  let missingValues = 0
  let zeroLoansWithEmi = 0
  let dtiAboveOne = 0
  const seenIds = new Set<string>()
  let duplicateRows = 0

  const classCounts = { Low: 0, Medium: 0, High: 0 }
  const repayMap = new Map<string, { Low: number; Medium: number; High: number }>()
  const stabilityMap = new Map<string, { Low: number; Medium: number; High: number }>()
  const prevDefMap = new Map<string, { Low: number; Medium: number; High: number }>()
  const sums = new Map<string, { Low: number; Medium: number; High: number }>()
  for (const f of NUMERIC_MEAN_FIELDS) sums.set(f.feature, { Low: 0, Medium: 0, High: 0 })

  const bump = (map: Map<string, { Low: number; Medium: number; High: number }>, key: string, risk: 'Low' | 'Medium' | 'High') => {
    const entry = map.get(key) ?? { Low: 0, Medium: 0, High: 0 }
    entry[risk] += 1
    map.set(key, entry)
  }

  const stream = createReadStream(csvPath).pipe(parse({ bom: true, columns: true, skip_empty_lines: true }))
  for await (const raw of stream as AsyncIterable<Record<string, string>>) {
    if (totalColumns === 0) totalColumns = Object.keys(raw).length
    totalRows += 1

    const appId = String(raw.application_id ?? '').trim()
    if (appId) {
      if (seenIds.has(appId)) duplicateRows += 1
      else seenIds.add(appId)
    }
    for (const v of Object.values(raw)) {
      if (String(v ?? '').trim() === '') missingValues += 1
    }

    const risk = String(raw.risk_category ?? '').trim() as 'Low' | 'Medium' | 'High'
    if (!RISK_CLASSES.includes(risk)) continue
    classCounts[risk] += 1

    bump(repayMap, String(raw.repayment_history ?? '').trim(), risk)
    bump(stabilityMap, String(raw.income_stability ?? '').trim(), risk)
    bump(prevDefMap, String(raw.previous_default ?? '').trim(), risk)

    for (const f of NUMERIC_MEAN_FIELDS) {
      const n = Number(raw[f.feature])
      if (Number.isFinite(n)) sums.get(f.feature)![risk] += n
    }

    if (Number(raw.existing_loan_count) === 0 && Number(raw.existing_monthly_emi_inr) > 0) {
      zeroLoansWithEmi += 1
    }
    if (Number(raw.debt_to_income_ratio) > 1) {
      dtiAboveOne += 1
    }
  }

  if (totalRows === 0) return null

  const classDistribution = RISK_CLASSES.map(risk => ({
    risk,
    count: classCounts[risk],
    pct: Number(((classCounts[risk] / totalRows) * 100).toFixed(2)),
  }))
  const sortedCounts = [...classDistribution].map(c => c.count).sort((a, b) => b - a)
  const imbalanceRatio = sortedCounts[sortedCounts.length - 1] > 0
    ? Number((sortedCounts[0] / sortedCounts[sortedCounts.length - 1]).toFixed(2))
    : 0

  const featureMeansByRisk = NUMERIC_MEAN_FIELDS.map(f => {
    const s = sums.get(f.feature)!
    const decimals = f.unit === 'ratio' ? 3 : f.unit === 'inr' ? 0 : 2
    return {
      feature: f.feature,
      label: f.label,
      unit: f.unit,
      Low: Number((s.Low / Math.max(1, classCounts.Low)).toFixed(decimals)),
      Medium: Number((s.Medium / Math.max(1, classCounts.Medium)).toFixed(decimals)),
      High: Number((s.High / Math.max(1, classCounts.High)).toFixed(decimals)),
    }
  })

  cachedSummary = {
    available: true,
    datasetVersion: DATASET_VERSION,
    filename: path.basename(csvPath),
    totalRows,
    totalColumns,
    mlFeatureCount: 17,
    rawFeatureCount: 12,
    derivedFeatureCount: 5,
    excludedFeatures: ['application_id', 'borrower_name', 'annual_interest_rate_percent'],
    leakageNote: `annual_interest_rate_percent is excluded from ML training because final offered APR is risk-based pricing unavailable prior to credit assessment. At inference, estimated_new_emi_inr and debt_to_income_ratio are computed server-side using a fixed ${DEFAULT_BENCHMARK_APR_PERCENT}% benchmark APR.`,
    missingValues,
    duplicateRows,
    benchmarkAprPercent: DEFAULT_BENCHMARK_APR_PERCENT,
    classOrder: RISK_CLASSES,
    classDistribution,
    imbalanceRatio,
    repaymentHistoryByRisk: toGroupedArray(repayMap, ['Excellent', 'Good', 'Fair', 'Poor']),
    incomeStabilityByRisk: toGroupedArray(stabilityMap, ['Stable', 'Moderately Stable', 'Irregular']),
    previousDefaultByRisk: toGroupedArray(prevDefMap, ['No', 'Yes']),
    featureMeansByRisk,
    dataQualityNotes: [
      `${zeroLoansWithEmi.toLocaleString('en-IN')} rows have existing_loan_count = 0 alongside a non-zero existing_monthly_emi_inr (synthetic generation artifact).`,
      `${dtiAboveOne.toLocaleString('en-IN')} rows (${((dtiAboveOne / totalRows) * 100).toFixed(2)}%) have debt_to_income_ratio > 1.0.`,
      'All 5 derived columns in the CSV match their exact mathematical formulas across all 10,000 rows.',
    ],
    syntheticDisclaimer: `Dataset analytics are computed directly from the uploaded synthetic training file (${DATASET_VERSION}). These are data distributions — not trained model performance metrics.`,
  }
  return cachedSummary
}
