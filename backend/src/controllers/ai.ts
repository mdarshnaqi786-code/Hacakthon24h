import type { Request, Response } from 'express'
import type { Config } from '../config/env.js'
import { createAiClient } from '../services/aiClient.js'
import { getDatasetAnalytics } from '../services/datasetStats.js'

export function createAiController(config: Config) {
  const ai = createAiClient(config)
  return {
    async checkHealth(_req: Request, res: Response) {
      const result = await ai.health()
      res.status(result.ok ? 200 : 503).json(result.data)
    },
    async getMetrics(_req: Request, res: Response) {
      const [modelResult, datasetStats] = await Promise.all([
        ai.metrics(),
        getDatasetAnalytics().catch(() => null),
      ])
      res.json({
        modelAvailable: modelResult.ok,
        modelMetrics: modelResult.ok ? modelResult.data : null,
        modelError: modelResult.ok ? null : (modelResult.error ?? 'Trained model metrics unavailable.'),
        datasetStats,
      })
    },
  }
}
