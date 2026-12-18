import { z } from 'zod'
import type { Config } from '../config/env.js'

const explanationSchema = z.object({
  feature: z.string(),
  label: z.string(),
  value: z.number(),
  effect_pp: z.number(),
  importance: z.number(),
  direction: z.enum(['increases_risk', 'decreases_risk', 'neutral']),
})

const aiPredictResponseSchema = z.object({
  probability: z.number().min(0).max(1),
  probability_percent: z.number().min(0).max(100),
  risk: z.enum(['Low', 'Medium', 'High']),
  prediction: z.number().int().min(0).max(1),
  model: z.string(),
  explanations: z.array(explanationSchema),
  note: z.string(),
})

export type RiskAssessmentResult = {
  status: 'Pending' | 'Completed' | 'Failed'
  risk?: 'Low' | 'Medium' | 'High'
  probability?: number
  probabilityPercent?: number
  prediction?: number
  model?: string
  explanations: z.infer<typeof explanationSchema>[]
  note?: string
  error?: string
  assessedAt: Date
}

type LoanFinancialInput = {
  income: number
  expense: number
  debt: number
  history: string
  stability: string
  amount: number
  tenure: number
  purpose: string
}

/**
 * Deterministically maps submitted borrower financial & repayment-history fields
 * into the 8 model features expected by the Scikit-learn pipeline.
 * Excludes age and NumberOfDependents.
 */
export function buildAiFeaturePayload(input: LoanFinancialInput) {
  const income = Math.max(input.income, 1)
  const monthlyObligations = Math.max(0, input.expense + input.debt)
  const debtRatio = Number((monthlyObligations / income).toFixed(4))

  // Estimate revolving credit utilization from existing debt burden & requested credit vs annual capacity
  const estimatedInstallment = input.amount / Math.max(input.tenure, 1)
  const utilization = Number(
    Math.min(1.5, Math.max(0.01, (input.debt + estimatedInstallment * 0.35) / income)).toFixed(4),
  )

  const historyText = input.history.toLowerCase()
  const stabilityText = input.stability.toLowerCase()
  const purposeText = input.purpose.toLowerCase()

  const late90 = /90\s*\+?|default|severe|serious|write[-\s]?off/.test(historyText)
    ? (historyText.match(/(\d+)\s*(?:times?|x)?\s*(?:90|severe)/)?.[1] ? Number(historyText.match(/(\d+)\s*(?:times?|x)?\s*(?:90|severe)/)![1]) : 1)
    : 0
  const late60 = /60[\s–-]+89/.test(historyText) ? 1 : 0
  const late30 = /30[\s–-]+59|late|missed|delay|one sample/.test(historyText) && !late90 && !late60
    ? 1
    : /30[\s–-]+59/.test(historyText)
      ? 1
      : 0

  const realEstateLoans = /home|mortgage|house|property|real estate/.test(purposeText) ? 1 : 0
  const openCreditLines = Math.max(
    1,
    Math.min(15, 2 + (input.debt > 0 ? 2 : 0) + realEstateLoans + (/variable|freelance|unstable/.test(stabilityText) ? 1 : 0)),
  )

  return {
    RevolvingUtilizationOfUnsecuredLines: utilization,
    'NumberOfTime30-59DaysPastDueNotWorse': late30,
    DebtRatio: debtRatio,
    MonthlyIncome: input.income,
    NumberOfTimes90DaysLate: late90,
    'NumberOfTime60-89DaysPastDueNotWorse': late60,
    NumberOfOpenCreditLinesAndLoans: openCreditLines,
    NumberRealEstateLoansOrLines: realEstateLoans,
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
          signal: AbortSignal.timeout(6000),
        })

        const payload = await response.json().catch(() => null)
        if (!response.ok) {
          const detail =
            payload && typeof payload === 'object' && 'detail' in payload
              ? String((payload as { detail: unknown }).detail)
              : `AI service returned HTTP ${response.status}.`
          return {
            status: 'Failed',
            explanations: [],
            error: detail,
            assessedAt,
          }
        }

        const parsed = aiPredictResponseSchema.parse(payload)
        return {
          status: 'Completed',
          risk: parsed.risk,
          probability: parsed.probability,
          probabilityPercent: parsed.probability_percent,
          prediction: parsed.prediction,
          model: parsed.model,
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
          signal: AbortSignal.timeout(4000),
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
  }
}
