import type { Application, Form, Role } from './demo'

const env = (import.meta as ImportMeta & { env: Record<string, string | undefined> }).env
function normalizeApiBase(raw?: string) {
  const trimmed = raw?.trim().replace(/\/+$/, '')
  if (!trimmed) return undefined
  if (/^https?:\/\/[^/]+$/i.test(trimmed)) return `${trimmed}/api/v1`
  return trimmed
}
const base = normalizeApiBase(env.VITE_API_BASE_URL)
export const connected = Boolean(base)

export type SessionUser = {
  id?: string
  name: string
  email: string
  phone?: string | null
  role: Role
  status?: 'Active' | 'Disabled'
  walletAddress: string | null
  createdAt?: string
}

export type Session = { accessToken: string; user: SessionUser }
export type Ticket = { id: string; subject: string; message: string; reply: string | null; createdAt: string }
export type LoanProduct = {
  id: string
  name: string
  description: string
  minAmount: number
  maxAmount: number
  maxTenureMonths: number
  indicativeApr: number
  active: boolean
  createdAt?: string
}

export class RequestError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

export async function api<T>(path: string, token?: string, method = 'GET', body?: object): Promise<T> {
  try {
    const response = await fetch(`${base}${path}`, {
      method,
      credentials: 'include',
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    })
    const raw = await response.text()
    let data: { error?: { message?: string; fields?: { field: string; message: string }[] } } = {}
    if (raw) {
      try {
        data = JSON.parse(raw) as typeof data
      } catch {
        if (!response.ok) {
          throw new RequestError(response.status, `API returned HTTP ${response.status} (${response.statusText || 'Error'}).`)
        }
        throw new RequestError(response.status, 'API returned an unexpected non-JSON response.')
      }
    }
    if (!response.ok) {
      throw new RequestError(
        response.status,
        data.error?.fields?.map(f => `${f.field ? f.field + ': ' : ''}${f.message}`).join(' ')
          || data.error?.message
          || `The request was unsuccessful (HTTP ${response.status}).`,
      )
    }
    return data as T
  } catch (error) {
    if (error instanceof RequestError) throw error
    if (error instanceof DOMException && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      throw new Error('The SmartLend API request timed out. Check that the backend and database are responding.')
    }
    throw new Error('Could not reach the SmartLend API. Check the connection and try again.')
  }
}

export const errorText = (e: unknown) => e instanceof Error ? e.message : 'The request was unsuccessful.'
export const appPayload = ({ occupation, employment, income, expense, debt, history, stability, amount, tenure, purpose }: Form) => ({
  occupation, employment, income, expense, debt, history, stability, amount, tenure, purpose,
})
export const toApp = (a: Application): Application => ({
  ...a,
  risk: a.risk ?? (a.riskAssessment?.status === 'Completed' ? a.riskAssessment.risk ?? undefined : undefined),
  docs: [],
  verified: false,
})

export async function restoreSession() {
  return api<Session>('/me')
}

export async function logoutSession(token?: string) {
  return api<{ ok: boolean }>('/auth/logout', token, 'POST')
}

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

export async function listUsers(token: string) {
  return api<{ users: SessionUser[] }>('/users', token)
}

export async function createUserAccount(token: string, body: { name: string; email: string; phone?: string; role: Role; password: string }) {
  return api<{ user: SessionUser }>('/users', token, 'POST', body)
}

export async function updateUserAccount(token: string, id: string, body: { role?: Role; status?: 'Active' | 'Disabled' }) {
  return api<{ user: SessionUser }>(`/users/${encodeURIComponent(id)}`, token, 'PATCH', body)
}

export async function listProducts(token: string) {
  return api<{ products: LoanProduct[] }>('/products', token)
}

export async function createLoanProduct(token: string, body: Omit<LoanProduct, 'id' | 'createdAt'>) {
  return api<{ product: LoanProduct }>('/products', token, 'POST', body)
}

export async function updateLoanProduct(token: string, id: string, body: { active?: boolean; indicativeApr?: number; maxAmount?: number }) {
  return api<{ product: LoanProduct }>(`/products/${encodeURIComponent(id)}`, token, 'PATCH', body)
}

export type BlockchainStatusResponse = {
  enabled: boolean
  connected: boolean
  contractAddress: string | null
  chainId: number | null
  networkName: string | null
  blockNumber: number | null
  totalLoans: number
  error?: string
}

export type LoanBlockchainResponse = {
  loanId: string
  enabled: boolean
  contractAddress: string | null
  networkName: string | null
  chainId: number | null
  error?: string
  stored: NonNullable<Application['blockchain']>
  onChain: {
    loanId: string
    borrower: string
    approvedAmount: number
    repaymentAmount: number
    durationMonths: number
    amountRepaid: number
    outstandingBalance: number
    onChainStatus: NonNullable<Application['blockchain']>['onChainStatus']
    decisionBy: string
    createdAt: string | null
    decidedAt: string | null
    disbursedAt: string | null
    decisionReason: string
    onChainTransactions: { action: string; actor: string; amount: number; timestamp: string }[]
  } | null
  events: { event: string; transactionHash: string; blockNumber: number; args: Record<string, string | number> }[]
}

export async function getBlockchainStatus(token: string) {
  return api<BlockchainStatusResponse>('/blockchain/status', token)
}

export async function getLoanBlockchain(id: string, token: string) {
  return api<LoanBlockchainResponse>(`/loans/${encodeURIComponent(id)}/blockchain`, token)
}

export async function registerLoanOnChain(id: string, token: string) {
  return api<{ loan: Application }>(`/loans/${encodeURIComponent(id)}/blockchain/register`, token, 'POST')
}

export type AuditLogEntry = {
  id: string
  sequenceNumber: number
  eventId: string
  actorId: string
  actorRole: Role
  action: string
  entityType: string
  entityId: string
  borrowerId: string | null
  details: Record<string, unknown>
  timestamp: string
  previousHash: string
  currentHash: string
  transactionHash: string | null
  blockNumber: number | null
}

export type AuditListResponse = {
  logs: AuditLogEntry[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
    hasMore: boolean
  }
}

export type AuditVerificationIssue = {
  sequenceNumber: number
  eventId: string | null
  type: 'MISSING_RECORD' | 'DUPLICATE_SEQUENCE' | 'GENESIS_HASH_MISMATCH' | 'PREVIOUS_HASH_MISMATCH' | 'CURRENT_HASH_MISMATCH'
  message: string
  expected?: string | number | null
  actual?: string | number | null
}

export type AuditVerificationResponse = {
  valid: boolean
  status: 'Empty' | 'Verified' | 'Tampered'
  totalRecords: number
  checkedRecords: number
  verifiedAt: string
  genesisHash: string
  latestSequenceNumber: number | null
  latestHash: string | null
  firstInvalidSequence: number | null
  issues: AuditVerificationIssue[]
  message: string
}

export type AuditStatusResponse = {
  totalRecords: number
  latestSequenceNumber: number | null
  latestHash: string | null
  genesisHash: string
  ledgerStatus: 'Empty' | 'Verified' | 'Tampered'
  verificationStatus: 'Empty' | 'Verified' | 'Intact' | 'Tampered'
  lastVerification: AuditVerificationResponse | null
}

export async function listAuditLogs(
  token: string,
  params: { page?: number; limit?: number; entityType?: string; action?: string; search?: string } = {},
) {
  const qs = new URLSearchParams()
  if (params.page) qs.set('page', String(params.page))
  if (params.limit) qs.set('limit', String(params.limit))
  if (params.entityType) qs.set('entityType', params.entityType)
  if (params.action) qs.set('action', params.action)
  if (params.search) qs.set('search', params.search)
  const suffix = qs.toString() ? `?${qs.toString()}` : ''
  return api<AuditListResponse>(`/audit-logs${suffix}`, token)
}

export async function getAuditLog(id: string, token: string) {
  return api<{ log: AuditLogEntry }>(`/audit-logs/${encodeURIComponent(id)}`, token)
}

export async function verifyAuditLedger(token: string) {
  return api<AuditVerificationResponse>('/audit-logs/verify', token)
}

export async function getAuditLedgerStatus(token: string) {
  return api<AuditStatusResponse>('/audit-logs/status', token)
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

