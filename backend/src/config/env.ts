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
  AI_SERVICE_URL: z.url().refine(value => {
    const url = new URL(value)
    return ['https:', 'http:'].includes(url.protocol)
  }).optional(),
  BLOCKCHAIN_RPC_URL: z.url().refine(value => {
    const url = new URL(value)
    return ['https:', 'http:'].includes(url.protocol)
  }).optional(),
  LOAN_CONTRACT_ADDRESS: z.string().regex(/^0x[a-fA-F0-9]{40}$/).optional(),
  BLOCKCHAIN_PRIVATE_KEY: z.string().regex(/^0x[a-fA-F0-9]{64}$/).optional(),
})
export type Config = z.infer<typeof configSchema>
export function loadConfig() {
  const result = configSchema.safeParse(process.env)
  if (!result.success) throw new Error(`Invalid environment: ${result.error.issues.map(issue => issue.path.join('.')).join(', ')}`)
  return result.data
}
