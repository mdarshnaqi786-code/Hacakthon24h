import type { Request, Response } from 'express'
import type { Config } from '../config/env.js'
import { createBlockchainService } from '../services/blockchain.js'

export function createBlockchainController(config: Config) {
  const blockchain = createBlockchainService(config)

  async function getStatus(_req: Request, res: Response) {
    res.json(await blockchain.getStatus())
  }

  return { getStatus }
}
