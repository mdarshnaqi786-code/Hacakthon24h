import type { Request, Response } from 'express'
import type { Config } from '../config/env.js'
import { createAiClient } from '../services/aiClient.js'

export function createAiController(config: Config) {
  const ai = createAiClient(config)
  return {
    async checkHealth(_req: Request, res: Response) {
      const result = await ai.health()
      res.status(result.ok ? 200 : 503).json(result.data)
    },
  }
}
