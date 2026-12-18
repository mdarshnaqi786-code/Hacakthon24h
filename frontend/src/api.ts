import type { Application, Form, Role } from './demo'

const env = (import.meta as ImportMeta & { env: Record<string, string | undefined> }).env
const base = env.VITE_API_BASE_URL?.trim().replace(/\/+$/, '')
export const connected = Boolean(base)
export type Session = { accessToken: string; user: { name: string; email: string; role: Role; walletAddress: string | null } }
export type Ticket = { id: string; subject: string; message: string; reply: string | null; createdAt: string }
export class RequestError extends Error {
  constructor(public status: number, message: string) { super(message) }
}
export async function api<T>(path: string, token?: string, method = 'GET', body?: object): Promise<T> {
  try {
    const response = await fetch(`${base}${path}`, {
      method, credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(15_000),
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    })
    const data = await response.json()
    if (!response.ok) throw new RequestError(response.status, data.error?.fields?.map((f: { field: string; message: string }) => `${f.field ? f.field + ': ' : ''}${f.message}`).join(' ') || data.error?.message || 'The request was unsuccessful.')
    return data as T
  } catch (error) {
    if (error instanceof RequestError) throw error
    throw new Error('Could not reach the SmartLend API. Check the connection and try again.')
  }
}
export const errorText = (e: unknown) => e instanceof Error ? e.message : 'The request was unsuccessful.'
export const appPayload = ({ occupation, employment, income, expense, debt, history, stability, amount, tenure, purpose }: Form) => ({ occupation, employment, income, expense, debt, history, stability, amount, tenure, purpose })
export const toApp = (a: Application): Application => ({
  ...a,
  risk: a.risk ?? (a.riskAssessment?.status === 'Completed' ? a.riskAssessment.risk ?? undefined : undefined),
  docs: [],
  verified: false,
})
export async function reassessLoan(id: string, token: string) {
  return api<{ loan: Application }>(`/loans/${encodeURIComponent(id)}/assess`, token, 'POST')
}
export async function loadLoans(token: string) {
  const rows: Application[] = []
  let before: string | null = null
  do {
    const page: { loans: Application[]; nextBefore: string | null } = await api(`/loans?limit=100${before ? `&before=${encodeURIComponent(before)}` : ''}`, token)
    rows.push(...page.loans.map(toApp))
    before = page.nextBefore
  } while (before)
  return rows
}
export async function walletAuth(purpose: 'link' | 'login', token?: string) {
  const provider = (window as Window & { ethereum?: { request: (input: { method: string; params?: string[] }) => Promise<unknown> } }).ethereum
  if (!provider) throw new Error('Open SmartLend in a browser with MetaMask available.')
  const accounts = await provider.request({ method: 'eth_requestAccounts' }) as string[]
  const address = accounts[0]
  if (!address) throw new Error('No wallet account was selected.')
  const { nonce, message } = await api<{ nonce: string; message: string }>(`/auth/wallet/${purpose}/challenge`, token, 'POST', { address })
  const hex = Array.from(new TextEncoder().encode(message), b => b.toString(16).padStart(2, '0')).join('')
  const signature = await provider.request({ method: 'personal_sign', params: [`0x${hex}`, address] })
  return api<Session>(`/auth/wallet/${purpose}/verify`, token, 'POST', { nonce, signature })
}
