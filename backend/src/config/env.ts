import { z } from 'zod'

export const configSchema = z.object({
  MONGODB_URI: z.string().min(1),
  JWT_SECRET: z.string().min(64),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  HOST: z.string().default('127.0.0.1'),
  WEB_ORIGIN: z.url().refine(value => {
    const url = new URL(value)
    return ['https:', 'http:'].includes(url.protocol) && value === url.origin
  }),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  AI_SERVICE_URL: z.url().refine(value => {
    const url = new URL(value)
    return ['https:', 'http:'].includes(url.protocol)
  }).optional(),
})
export type Config = z.infer<typeof configSchema>
export function loadConfig() {
  const result = configSchema.safeParse(process.env)
  if (!result.success) throw new Error(`Invalid environment: ${result.error.issues.map(issue => issue.path.join('.')).join(', ')}`)
  return result.data
}
