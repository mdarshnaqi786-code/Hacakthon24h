import { z } from 'zod'

export function parseWebOrigins(value: string): string[] {
  return value.split(',').map(v => v.trim()).filter(Boolean)
}

export function expandAllowedOrigins(value: string): string[] {
  const allowed = new Set<string>()
  for (const entry of parseWebOrigins(value)) {
    const url = new URL(entry)
    allowed.add(url.origin)
    if (url.hostname === 'localhost') {
      allowed.add(`${url.protocol}//127.0.0.1${url.port ? `:${url.port}` : ''}`)
    } else if (url.hostname === '127.0.0.1') {
      allowed.add(`${url.protocol}//localhost${url.port ? `:${url.port}` : ''}`)
    }
  }
  return [...allowed]
}

function emptyToUndefined(value: unknown) {
  if (typeof value === 'string' && value.trim() === '') return undefined
  return value
}

function normalizeGatewayUrl(value: unknown) {
  if (typeof value !== 'string') return value
  const trimmed = value.trim()
  if (!trimmed) return undefined
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  if (/^[a-z0-9.-]+\.[a-z]{2,}(:\d+)?(\/.*)?$/i.test(trimmed)) return `https://${trimmed}`
  return trimmed
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return ['https:', 'http:'].includes(url.protocol)
  } catch {
    return false
  }
}

export function isValidDocumentEncryptionKey(value: string): boolean {
  const trimmed = value.trim()
  if (/^[a-fA-F0-9]{64}$/.test(trimmed)) return true
  if (/^[A-Za-z0-9+/]{43}=$/.test(trimmed)) {
    return Buffer.from(trimmed, 'base64').length === 32
  }
  return false
}

export const configSchema = z.object({
  MONGODB_URI: z.string().min(1),
  JWT_SECRET: z.string().min(64),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  HOST: z.string().default('127.0.0.1'),
  WEB_ORIGIN: z.string().min(1).refine(value => {
    const origins = parseWebOrigins(value)
    return origins.length > 0 && origins.every(item => {
      try {
        const url = new URL(item)
        return ['https:', 'http:'].includes(url.protocol) && item === url.origin
      } catch {
        return false
      }
    })
  }),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  AI_SERVICE_URL: z.preprocess(emptyToUndefined, z.string().refine(isHttpUrl, 'Must be a valid http(s) URL.').optional()),
  BLOCKCHAIN_RPC_URL: z.preprocess(emptyToUndefined, z.string().refine(isHttpUrl, 'Must be a valid http(s) URL.').optional()),
  LOAN_CONTRACT_ADDRESS: z.preprocess(emptyToUndefined, z.string().regex(/^0x[a-fA-F0-9]{40}$/).optional()),
  BLOCKCHAIN_PRIVATE_KEY: z.preprocess(emptyToUndefined, z.string().regex(/^0x[a-fA-F0-9]{64}$/).optional()),
  PINATA_JWT: z.preprocess(emptyToUndefined, z.string().trim().min(1).optional()),
  PINATA_GATEWAY_URL: z.preprocess(normalizeGatewayUrl, z.string().refine(isHttpUrl, 'Must be a valid http(s) URL or gateway domain.').optional()),
  PINATA_API_URL: z.preprocess(emptyToUndefined, z.string().refine(isHttpUrl, 'Must be a valid http(s) URL.').optional()),
  DOCUMENT_ENCRYPTION_KEY: z.preprocess(
    emptyToUndefined,
    z.string().trim().refine(
      isValidDocumentEncryptionKey,
      'Must be a 32-byte key encoded as 64 hex characters or 44-character base64.',
    ).optional(),
  ),
  BOOTSTRAP_ADMIN_EMAIL: z.preprocess(emptyToUndefined, z.string().trim().email().optional()),
  BOOTSTRAP_ADMIN_NAME: z.preprocess(emptyToUndefined, z.string().trim().min(1).max(100).optional()),
  BOOTSTRAP_ADMIN_PASSWORD: z.preprocess(emptyToUndefined, z.string().min(12).max(72).optional()),
})
export type Config = z.infer<typeof configSchema>
export function loadConfig() {
  const result = configSchema.safeParse(process.env)
  if (!result.success) throw new Error(`Invalid environment: ${result.error.issues.map(issue => issue.path.join('.')).join(', ')}`)
  return result.data
}
