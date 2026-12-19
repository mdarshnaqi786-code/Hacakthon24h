import mongoose from 'mongoose'
import { createApp } from './app.js'
import { connectDatabase } from './config/database.js'
import { loadConfig } from './config/env.js'
import { bootstrapInitialAdmin } from './services/bootstrapAdmin.js'

async function main() {
  const config = loadConfig()
  const { databaseName } = await connectDatabase(config.MONGODB_URI)
  console.info(`MongoDB connected (database=${databaseName})`)
  const bootstrap = await bootstrapInitialAdmin(config)
  if (bootstrap.created) {
    console.info(`Bootstrapped initial Admin account (id=${bootstrap.userId}, email=${bootstrap.email}). Remove BOOTSTRAP_ADMIN_* secrets after setup.`)
  }
  const server = createApp(config).listen(config.PORT, config.HOST, () => console.info(`SmartLend API listening on ${config.HOST}:${config.PORT}`))
  server.on('error', (err: NodeJS.ErrnoException) => {
    console.error('API listener failed:', err.code ?? err.name)
    process.exitCode = 1
    void mongoose.disconnect().catch(() => console.error('Database disconnect failed.'))
  })
  function shutdown() {
    const deadline = setTimeout(() => { server.closeAllConnections(); process.exit(1) }, 10_000).unref()
    server.close(() => { void mongoose.disconnect().then(() => clearTimeout(deadline), () => { process.exitCode = 1 }) })
  }
  process.once('SIGTERM', shutdown)
  process.once('SIGINT', shutdown)
}
main().catch(async err => {
  console.error('SmartLend API could not start:', err instanceof Error && err.message.startsWith('Invalid environment:') ? err.message : err?.name ?? 'UnknownError')
  process.exitCode = 1
  await mongoose.disconnect()
})
