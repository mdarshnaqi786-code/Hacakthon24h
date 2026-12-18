import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const backendDir = path.join(rootDir, 'backend')
const frontendDir = path.join(rootDir, 'frontend')

const BACKEND_PORT = process.env.BACKEND_PORT || '4000'
const BACKEND_HOST = '127.0.0.1'
const FRONTEND_PORT = process.env.PORT || '3000'

const BACKEND_ONLY_SECRETS = [
  'PINATA_JWT',
  'PINATA_GATEWAY_URL',
  'PINATA_API_URL',
  'DOCUMENT_ENCRYPTION_KEY',
  'MONGODB_URI',
  'JWT_SECRET',
  'BLOCKCHAIN_PRIVATE_KEY',
  'LOAN_CONTRACT_ADDRESS',
  'BLOCKCHAIN_RPC_URL',
  'HARDHAT_RPC_URL',
  'AI_SERVICE_URL',
  'GEMINI_API_KEY',
  'BOOTSTRAP_ADMIN_EMAIL',
  'BOOTSTRAP_ADMIN_NAME',
  'BOOTSTRAP_ADMIN_PASSWORD',
]

function isPresent(value) {
  return typeof value === 'string' && value.trim().length > 0
}

function getOrigin(raw) {
  if (!isPresent(raw)) return null
  try {
    return new URL(raw.trim()).origin
  } catch {
    return null
  }
}

function buildBackendEnv() {
  const env = { ...process.env }
  // Never inherit the Preview's PORT=3000 or HOST=0.0.0.0 into the Express backend.
  env.PORT = BACKEND_PORT
  env.HOST = BACKEND_HOST
  // Express sits behind the local Vite proxy (and Preview ingress), so trust 1 proxy hop by default.
  if (!isPresent(env.TRUST_PROXY_HOPS)) {
    env.TRUST_PROXY_HOPS = '1'
  }

  // Ensure the active Preview origin is permitted by CORS and CSRF origin checks.
  const appOrigin = getOrigin(env.APP_URL)
  if (appOrigin) {
    const origins = (env.WEB_ORIGIN || '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean)
    if (!origins.includes(appOrigin)) {
      origins.push(appOrigin)
    }
    env.WEB_ORIGIN = origins.join(',')
  }

  // Guard optional blockchain fields so malformed placeholders do not prevent API startup.
  if (isPresent(env.LOAN_CONTRACT_ADDRESS) && !/^0x[a-fA-F0-9]{40}$/.test(env.LOAN_CONTRACT_ADDRESS.trim())) {
    console.warn('[dev] Ignoring malformed optional LOAN_CONTRACT_ADDRESS (expected 0x + 40 hex chars). Blockchain remains disabled.')
    delete env.LOAN_CONTRACT_ADDRESS
  }
  if (isPresent(env.BLOCKCHAIN_PRIVATE_KEY) && !/^0x[a-fA-F0-9]{64}$/.test(env.BLOCKCHAIN_PRIVATE_KEY.trim())) {
    console.warn('[dev] Ignoring malformed optional BLOCKCHAIN_PRIVATE_KEY (expected 0x + 64 hex chars). Blockchain remains disabled.')
    delete env.BLOCKCHAIN_PRIVATE_KEY
  }

  return env
}

function buildFrontendEnv() {
  const env = { ...process.env }
  for (const key of BACKEND_ONLY_SECRETS) {
    delete env[key]
  }
  env.PORT = FRONTEND_PORT
  env.VITE_DEV_PROXY_TARGET = `http://${BACKEND_HOST}:${BACKEND_PORT}`

  // Inside remote Preview environments, route browser API calls through Vite's same-origin proxy
  // instead of a browser-unreachable localhost URL.
  const appOrigin = getOrigin(process.env.APP_URL)
  const rawApiBase = (env.VITE_API_BASE_URL || '').trim()
  const pointsToLocalhost = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(rawApiBase)
  if (appOrigin && (!rawApiBase || pointsToLocalhost)) {
    env.VITE_API_BASE_URL = '/api/v1'
  }

  return env
}

function logEnvPresence(env) {
  const required = [
    'MONGODB_URI',
    'JWT_SECRET',
    'WEB_ORIGIN',
    'PINATA_JWT',
    'PINATA_GATEWAY_URL',
    'DOCUMENT_ENCRYPTION_KEY',
    'AI_SERVICE_URL',
  ]
  const summary = required.map(k => `${k}=${isPresent(env[k]) ? 'PRESENT' : 'MISSING'}`).join(' ')
  console.info(`[dev] Backend env check: ${summary}`)
}

function prefixStream(stream, label, target) {
  let buffer = ''
  stream.on('data', chunk => {
    buffer += chunk.toString('utf8')
    const lines = buffer.split(/\r?\n/)
    buffer = lines.pop() ?? ''
    for (const line of lines) {
      if (line.length > 0) target.write(`[${label}] ${line}\n`)
    }
  })
  stream.on('end', () => {
    if (buffer.length > 0) target.write(`[${label}] ${buffer}\n`)
  })
}

const backendEnv = buildBackendEnv()
const frontendEnv = buildFrontendEnv()
logEnvPresence(backendEnv)

const backendNodeArgs = [
  ...(existsSync(path.join(backendDir, '.env')) ? ['--env-file=.env'] : []),
  '--watch',
  '--import',
  'tsx',
  'src/server.ts',
]

console.info(`[dev] Starting Express backend on http://${BACKEND_HOST}:${BACKEND_PORT} and Vite frontend on port ${FRONTEND_PORT}...`)

const children = new Map()
let shuttingDown = false
let exitCode = 0

function killChild(child, signal) {
  if (!child.pid) return
  try {
    child.kill(signal)
  } catch {
    // Process already exited.
  }
}

function shutdown(signal, code = 0) {
  if (shuttingDown) return
  shuttingDown = true
  exitCode = code
  for (const [, child] of children) {
    killChild(child, signal)
  }
  const forceTimer = setTimeout(() => {
    for (const [, child] of children) {
      killChild(child, 'SIGKILL')
    }
    process.exit(exitCode)
  }, 3_000)
  forceTimer.unref()
}

function startService(name, command, args, cwd, env) {
  const child = spawn(command, args, {
    cwd,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: false,
  })
  children.set(name, child)
  prefixStream(child.stdout, name, process.stdout)
  prefixStream(child.stderr, name, process.stderr)

  child.on('exit', (code, signal) => {
    children.delete(name)
    if (!shuttingDown) {
      console.error(`[dev] ${name} exited unexpectedly (code=${code ?? 'null'}, signal=${signal ?? 'null'}). Shutting down both services.`)
      shutdown('SIGTERM', typeof code === 'number' && code !== 0 ? code : 1)
    }
    if (children.size === 0) {
      process.exit(exitCode)
    }
  })

  child.on('error', err => {
    console.error(`[dev] Failed to spawn ${name}: ${err.message}`)
    shutdown('SIGTERM', 1)
  })
}

async function waitForBackend(timeoutMs = 20_000) {
  const url = `http://${BACKEND_HOST}:${BACKEND_PORT}/healthz`
  const deadline = Date.now() + timeoutMs
  while (!shuttingDown && Date.now() < deadline) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(1_500) })
      if (res.ok) return true
    } catch {
      // Backend still starting up / connecting to MongoDB Atlas.
    }
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  return false
}

process.once('SIGTERM', () => shutdown('SIGTERM', 0))
process.once('SIGINT', () => shutdown('SIGINT', 0))
process.once('exit', () => {
  for (const [, child] of children) {
    killChild(child, 'SIGTERM')
  }
})

startService('backend', process.execPath, backendNodeArgs, backendDir, backendEnv)

const backendReady = await waitForBackend()
if (shuttingDown) {
  process.exit(exitCode)
}
if (!backendReady) {
  console.warn(`[dev] Backend did not answer ${BACKEND_HOST}:${BACKEND_PORT}/healthz within 20s; starting frontend anyway.`)
} else {
  console.info(`[dev] Backend ready on http://${BACKEND_HOST}:${BACKEND_PORT}; starting Vite frontend...`)
}
startService('frontend', 'npm', ['run', 'dev'], frontendDir, frontendEnv)
