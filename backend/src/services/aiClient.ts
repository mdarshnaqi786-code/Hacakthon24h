import { z } from 'zod'
import type { Config } from '../config/env.js'
import {
  DEFAULT_BENCHMARK_APR_PERCENT,
  RISK_CLASSES,
  type DerivedFinancialMetrics,
  type IncomeStabilityOption,
  type PreviousDefaultOption,
  type RepaymentHistoryOption,
} from './repayments.js'

const explanationSchema = z.object({
  feature: z.string(),
  label: z.string(),
  value: z.union([z.number(), z.string()]),
  effect_pp: z.number(),
  importance: z.number(),
  direction: z.enum(['increases_risk', 'decreases_risk', 'neutral']),
})

const derivedMetricsResponseSchema = z.object({
  estimated_new_emi_inr: z.number(),
  debt_to_income_ratio: z.number(),
  expense_to_income_ratio: z.number(),
  loan_to_annual_income_ratio: z.number(),
  savings_to_loan_ratio: z.number(),
  benchmark_apr_percent: z.number(),
})

const aiPredictResponseSchema = z.object({
  risk: z.enum(RISK_CLASSES),
  predicted_class: z.number().int().min(0).max(2),
  class_order: z.array(z.enum(RISK_CLASSES)).length(3),
  class_probabilities: z.object({
    Low: z.number().min(0).max(1),
    Medium: z.number().min(0).max(1),
    High: z.number().min(0).max(1),
  }),
  confidence: z.number().min(0).max(1),
  high_risk_probability: z.number().min(0).max(1),
  probability: z.number().min(0).max(1),
  probability_percent: z.number().min(0).max(100),
  prediction: z.number().int().min(0).max(2),
  model: z.string(),
  model_version: z.string(),
  dataset_version: z.string(),
  derived_metrics: derivedMetricsResponseSchema,
  explanations: z.array(explanationSchema),
  note: z.string(),
})

export type RiskAssessmentResult = {
  status: 'Pending' | 'Completed' | 'Failed'
  risk?: 'Low' | 'Medium' | 'High'
  predictedClass?: number
  classOrder: ('Low' | 'Medium' | 'High')[]
  classProbabilities?: { Low: number; Medium: number; High: number }
  confidence?: number
  highRiskProbability?: number
  probability?: number
  probabilityPercent?: number
  prediction?: number
  model?: string
  modelVersion?: string
  datasetVersion?: string
  derivedMetrics?: DerivedFinancialMetrics
  explanations: z.infer<typeof explanationSchema>[]
  note?: string
  error?: string
  assessedAt: Date
}

type LoanFinancialInput = {
  income: number
  expense: number
  debt: number
  existingLoanCount?: number
  history: string
  latePaymentsLast12Months?: number
  previousDefault?: PreviousDefaultOption
  stability: string
  employmentDurationMonths?: number
  savingsBalance?: number
  amount: number
  tenure: number
  benchmarkAprPercent?: number
}

export function normalizeRepaymentHistory(raw: string): RepaymentHistoryOption {
  const s = raw.trim().toLowerCase()
  if (s === 'excellent' || /no late|on[- ]time|always|clean|zero/.test(s)) return 'Excellent'
  if (s === 'good' || /mostly/.test(s)) return 'Good'
  if (s === 'poor' || /90|default|severe|multiple|missed|write[-\s]?off/.test(s)) return 'Poor'
  if (s === 'fair' || /late|delay|30|60|one /.test(s)) return 'Fair'
  return 'Fair'
}

export function normalizeIncomeStability(raw: string): IncomeStabilityOption {
  const s = raw.trim().toLowerCase()
  if (s === 'stable' || /steady|fixed|salaried|regular/.test(s)) return 'Stable'
  if (s === 'irregular' || /unstable|volatile|seasonal|gig/.test(s)) return 'Irregular'
  return 'Moderately Stable'
}

/**
 * Maps stored loan application fields strictly to the 12 raw pre-decision features
 * plus the fixed benchmark APR. Never sends client-submitted derived ratios or
 * risk-priced annual_interest_rate_percent.
 */
export function buildAiFeaturePayload(input: LoanFinancialInput) {
  return {
    monthly_income_inr: Math.max(1, Number(input.income)),
    monthly_expenses_inr: Math.max(0, Number(input.expense)),
    existing_monthly_emi_inr: Math.max(0, Number(input.debt)),
    existing_loan_count: Math.max(0, Math.round(input.existingLoanCount ?? 0)),
    repayment_history: normalizeRepaymentHistory(input.history),
    late_payments_last_12_months: Math.max(0, Math.round(input.latePaymentsLast12Months ?? 0)),
    previous_default: input.previousDefault === 'Yes' ? 'Yes' : 'No',
    income_stability: normalizeIncomeStability(input.stability),
    employment_duration_months: Math.max(0, Math.round(input.employmentDurationMonths ?? 0)),
    savings_balance_inr: Math.max(0, Number(input.savingsBalance ?? 0)),
    requested_loan_amount_inr: Math.max(1, Number(input.amount)),
    loan_tenure_months: Math.max(1, Math.round(input.tenure)),
    benchmark_apr_percent: input.benchmarkAprPercent ?? DEFAULT_BENCHMARK_APR_PERCENT,
  }
}

export function createAiClient(config: Config) {
  const baseUrl = (config.AI_SERVICE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '')

  return {
    async assessLoan(input: LoanFinancialInput): Promise<RiskAssessmentResult> {
      const assessedAt = new Date()
      try {
        const response = await fetch(`${baseUrl}/predict`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(buildAiFeaturePayload(input)),
          signal: AbortSignal.timeout(25_000),
        })

        const payload = await response.json().catch(() => null)
        if (!response.ok) {
          const detail =
            payload && typeof payload === 'object' && 'detail' in payload
              ? String((payload as { detail: unknown }).detail)
              : `AI service returned HTTP ${response.status}.`
          return {
            status: 'Failed',
            classOrder: [...RISK_CLASSES],
            explanations: [],
            error: detail,
            assessedAt,
          }
        }

        const parsed = aiPredictResponseSchema.parse(payload)
        return {
          status: 'Completed',
          risk: parsed.risk,
          predictedClass: parsed.predicted_class,
          classOrder: [...RISK_CLASSES],
          classProbabilities: parsed.class_probabilities,
          confidence: parsed.confidence,
          highRiskProbability: parsed.high_risk_probability,
          probability: parsed.probability,
          probabilityPercent: parsed.probability_percent,
          prediction: parsed.prediction,
          model: parsed.model,
          modelVersion: parsed.model_version,
          datasetVersion: parsed.dataset_version,
          derivedMetrics: {
            estimatedNewEmiInr: parsed.derived_metrics.estimated_new_emi_inr,
            debtToIncomeRatio: parsed.derived_metrics.debt_to_income_ratio,
            expenseToIncomeRatio: parsed.derived_metrics.expense_to_income_ratio,
            loanToAnnualIncomeRatio: parsed.derived_metrics.loan_to_annual_income_ratio,
            savingsToLoanRatio: parsed.derived_metrics.savings_to_loan_ratio,
            benchmarkAprPercent: parsed.derived_metrics.benchmark_apr_percent,
          },
          explanations: parsed.explanations,
          note: parsed.note,
          assessedAt,
        }
      } catch (error) {
        const message =
          error instanceof Error && error.message
            ? `AI service unavailable (${error.message}).`
            : 'AI service unavailable.'
        return {
          status: 'Failed',
          classOrder: [...RISK_CLASSES],
          explanations: [],
          error: message,
          assessedAt,
        }
      }
    },

    async health(): Promise<{ ok: boolean; status: number; data: unknown }> {
      try {
        const response = await fetch(`${baseUrl}/health`, {
          method: 'GET',
          signal: AbortSignal.timeout(10_000),
        })
        const data = await response.json().catch(() => ({}))
        return { ok: response.ok, status: response.status, data }
      } catch {
        return {
          ok: false,
          status: 503,
          data: { status: 'unreachable', model_loaded: false, error: 'AI service could not be reached.' },
        }
      }
    },

    async metrics(): Promise<{ ok: boolean; data: unknown; error?: string }> {
      try {
        const response = await fetch(`${baseUrl}/metrics`, {
          method: 'GET',
          signal: AbortSignal.timeout(10_000),
        })
        const data = await response.json().catch(() => null)
        if (!response.ok) {
          const detail =
            data && typeof data === 'object' && 'detail' in data
              ? String((data as { detail: unknown }).detail)
              : `AI metrics endpoint returned HTTP ${response.status}.`
          return { ok: false, data: null, error: detail }
        }
        return { ok: true, data }
      } catch {
        return { ok: false, data: null, error: 'Trained AI model service is not reachable.' }
      }
    },
  }
}
