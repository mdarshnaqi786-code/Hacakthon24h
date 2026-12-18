import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import mongoose from 'mongoose'
import { expandAllowedOrigins, type Config } from './config/env.js'
import { errors } from './middleware/security.js'
import { routes } from './routes/index.js'
import { notFound } from './utils/errors.js'

export function createApp(config: Config) {
  const app = express()
  const allowedOrigins = expandAllowedOrigins(config.WEB_ORIGIN)
  app.disable('x-powered-by')
  app.set('trust proxy', config.TRUST_PROXY_HOPS || false)
  app.use(helmet())
  app.use(cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, origin || false)
        return
      }
      callback(null, false)
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
    maxAge: 600,
  }))
  app.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next() })
  app.get('/healthz', (_req, res) => { res.json({ ok: true }) })
  app.get('/readyz', async (_req, res) => {
    try { await mongoose.connection.db?.admin().ping(); res.status(mongoose.connection.readyState === 1 ? 200 : 503).json({ ready: mongoose.connection.readyState === 1 }) }
    catch { res.status(503).json({ ready: false }) }
  })
  app.use('/api/v1', express.json({ limit: '16kb' }), routes(config))
  app.use(() => { throw notFound() })
  app.use(errors)
  return app
}
