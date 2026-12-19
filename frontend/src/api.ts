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
  mustChangePassword?: boolean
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
  constructor(
    public status: number,
    message: string,
    public code?: string,
    public remainingAttempts?: number,
    public retryAfter?: number,
  ) { super(message) }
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
    let data: { error?: { code?: string; message?: string; remainingAttempts?: number; retryAfter?: number; fields?: { field: string; message: string }[] } } = {}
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
        data.error?.code,
        data.error?.remainingAttempts,
        data.error?.retryAfter,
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
export const appPayload = (
  {
    occupation,
    employment,
    income,
    expense,
    debt,
    existingLoanCount,
    history,
    latePaymentsLast12Months,
    previousDefault,
    stability,
    employmentDurationMonths,
    savingsBalance,
    amount,
    tenure,
    purpose,
  }: Form,
  documentIds?: string[],
) => ({
  occupation,
  employment,
  income,
  expense,
  debt,
  existingLoanCount,
  history,
  latePaymentsLast12Months,
  previousDefault,
  stability,
  employmentDurationMonths,
  savingsBalance,
  amount,
  tenure,
  purpose,
  ...(documentIds && documentIds.length ? { documentIds } : {}),
})
export const toApp = (a: Application): Application => ({
  ...a,
  risk: a.risk ?? (a.riskAssessment?.status === 'Completed' ? a.riskAssessment.risk ?? undefined : undefined),
  docs: a.documentIds ?? [],
  assignedLenderId: a.assignedLenderId ?? null,
  verified: false,
})

export const assignLoan = async (id: string, lenderId: string | null, token: string): Promise<Application> => {
  const data = await api<{ loan: Application }>(`/loans/${id}/assign`, token, 'PATCH', { lenderId })
  return toApp(data.loan)
}

export type RiskCounts = { Low: number; Medium: number; High: number }

export type DatasetAnalyticsSummary = {
  available: boolean
  datasetVersion: string
  filename: string
  totalRows: number
  totalColumns: number
  mlFeatureCount: number
  rawFeatureCount: number
  derivedFeatureCount: number
  excludedFeatures: string[]
  leakageNote: string
  missingValues: number
  duplicateRows: number
  benchmarkAprPercent: number
  classOrder: ('Low' | 'Medium' | 'High')[]
  classDistribution: { risk: 'Low' | 'Medium' | 'High'; count: number; pct: number }[]
  imbalanceRatio: number
  repaymentHistoryByRisk: { label: string; Low: number; Medium: number; High: number; total: number }[]
  incomeStabilityByRisk: { label: string; Low: number; Medium: number; High: number; total: number }[]
  previousDefaultByRisk: { label: string; Low: number; Medium: number; High: number; total: number }[]
  featureMeansByRisk: {
    feature: string
    label: string
    unit: 'inr' | 'ratio' | 'count' | 'months' | 'pct'
    Low: number
    Medium: number
    High: number
  }[]
  dataQualityNotes: string[]
  syntheticDisclaimer: string
}

export type ModelPerClassMetric = {
  precision: number
  recall: number
  f1_score: number
  f1?: number
  support: number
}

export type ModelAblationMetric = {
  accuracy?: number
  macro_precision?: number
  macro_recall?: number
  macro_f1: number
  weighted_f1: number
  roc_auc_ovr_macro: number | null
  roc_auc_ovr_weighted?: number | null
}

export type ModelMetricsData = {
  model_name?: string
  model_version?: string
  dataset_version?: string
  feature_set?: string
  class_order?: ('Low' | 'Medium' | 'High')[]
  synthetic_disclaimer?: string
  benchmark_apr_percent?: number
  training_rows?: number
  validation_rows?: number
  metrics?: {
    macro_precision?: number
    macro_recall?: number
    macro_f1?: number
    weighted_f1?: number
    accuracy?: number
    roc_auc_ovr_macro?: number | null
    roc_auc_ovr_weighted?: number | null
    per_class?: Partial<Record<'Low' | 'Medium' | 'High', ModelPerClassMetric>>
    confusion_matrix?: number[][]
  }
  ablation_results?: Record<string, Record<string, ModelAblationMetric>>
  excluded_features?: string[]
  trained_at?: string
}

export type AiMetricsResponse = {
  modelAvailable: boolean
  modelMetrics: ModelMetricsData | null
  modelError: string | null
  datasetStats: DatasetAnalyticsSummary | null
}

export async function getAiMetrics(token: string) {
  return api<AiMetricsResponse>('/ai/metrics', token)
}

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

export async function createLenderAccount(token: string, body: { name: string; email: string; phone: string; password?: string; role: 'Lender' }) {
  return api<{ user: SessionUser; temporaryPassword?: string }>('/admin/lenders', token, 'POST', body)
}

export async function resetLenderPassword(token: string, id: string, body: { password?: string } = {}) {
  return api<{ user: SessionUser; temporaryPassword?: string; message: string }>(`/admin/lenders/${encodeURIComponent(id)}/reset-password`, token, 'POST', body)
}

export async function changePassword(token: string, body: { currentPassword: string; newPassword: string }) {
  return api<Session & { message: string }>('/auth/change-password', token, 'POST', body)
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

export const DOCUMENT_CATEGORIES = [
  'Aadhaar Card',
  'PAN Card',
  'Bank Statement',
] as const
export type DocumentCategory = typeof DOCUMENT_CATEGORIES[number]

export const ALLOWED_DOCUMENT_EXTENSIONS = ['.pdf', '.png', '.jpg', '.jpeg', '.webp'] as const
export const MAX_DOCUMENT_SIZE_BYTES = 10 * 1024 * 1024

export type DocumentRecord = {
  id: string
  documentId: string
  ownerId?: string
  borrowerId?: string
  loanId: string | null
  documentName: string
  documentType: DocumentCategory
  mimeType: string
  fileSize: number
  ipfsCid: string
  gatewayUrl?: string | null
  encryptedFileHash: string
  originalFileHash: string
  encryptionAlgorithm: string
  encryptionStatus?: string
  uploadedAt: string
  uploadedBy?: string
  verificationStatus: 'Pending' | 'Verified' | 'Failed'
  lastVerifiedAt: string | null
  lastVerificationError: string | null
  blockchainTransactionHash: string | null
  archived: boolean
  archivedAt: string | null
  archiveReason: string | null
}

export type DocumentStorageStatus = {
  pinataConfigured: boolean
  encryptionConfigured: boolean
  storageReady: boolean
  maxFileSizeBytes: number
  allowedExtensions: string[]
  allowedMimeTypes: string[]
  encryptionAlgorithm: string
}

export type DocumentVerificationResult = {
  valid: boolean
  documentId: string
  ipfsCid: string
  gatewayUrl?: string | null
  originalFileHash: string
  retrievedFileHash: string | null
  encryptedFileHash: string
  retrievedEncryptedHash: string | null
  encryptedHashMatch: boolean
  authTagValid: boolean
  originalHashMatch: boolean
  verificationStatus: 'Verified' | 'Failed'
  verifiedAt: string
  identityAuthenticityVerified?: boolean
  message: string
}

export type DocumentArchiveResult = {
  document: DocumentRecord
  unpinned: boolean
  message: string
}

export function safeGatewayHref(url?: string | null): string | null {
  if (!url) return null
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null
    return parsed.toString()
  } catch {
    return null
  }
}

export function validateClientDocumentFile(file: File): string | null {
  if (file.size === 0) return 'Selected file is empty.'
  if (file.size > MAX_DOCUMENT_SIZE_BYTES) return 'File exceeds the 10 MB maximum upload limit.'
  const lower = file.name.toLowerCase()
  const okExt = ALLOWED_DOCUMENT_EXTENSIONS.some(ext => lower.endsWith(ext))
  if (!okExt) return `Unsupported file format. Allowed: ${ALLOWED_DOCUMENT_EXTENSIONS.join(', ')}.`
  return null
}

export async function getDocumentStorageStatus(token: string) {
  return api<DocumentStorageStatus>('/documents/status', token)
}

export async function listDocuments(
  token: string,
  params: { loanId?: string; documentType?: string; verificationStatus?: string; includeArchived?: boolean } = {},
) {
  const qs = new URLSearchParams()
  if (params.loanId) qs.set('loanId', params.loanId)
  if (params.documentType) qs.set('documentType', params.documentType)
  if (params.verificationStatus) qs.set('verificationStatus', params.verificationStatus)
  if (params.includeArchived) qs.set('includeArchived', 'true')
  const suffix = qs.toString() ? `?${qs.toString()}` : ''
  return api<{ documents: DocumentRecord[] }>(`/documents${suffix}`, token)
}

export async function getDocument(token: string, id: string) {
  return api<{ document: DocumentRecord }>(`/documents/${encodeURIComponent(id)}`, token)
}

export function uploadDocument(
  token: string,
  file: File,
  options: { documentType: DocumentCategory; loanId?: string; onProgress?: (percent: number) => void },
): Promise<{ document: DocumentRecord }> {
  return new Promise((resolve, reject) => {
    const formData = new FormData()
    formData.append('file', file)
    formData.append('documentType', options.documentType)
    if (options.loanId) formData.append('loanId', options.loanId)

    const xhr = new XMLHttpRequest()
    xhr.open('POST', `${base}/documents/upload`)
    xhr.withCredentials = true
    xhr.timeout = 45_000
    xhr.setRequestHeader('X-Requested-With', 'XMLHttpRequest')
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`)

    xhr.upload.onprogress = event => {
      if (event.lengthComputable && options.onProgress) {
        options.onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)))
      }
    }

    xhr.onload = () => {
      let data: { document?: DocumentRecord; error?: { message?: string; fields?: { field: string; message: string }[] } } = {}
      try {
        data = xhr.responseText ? JSON.parse(xhr.responseText) : {}
      } catch {
        reject(new RequestError(xhr.status, `Upload returned HTTP ${xhr.status}.`))
        return
      }
      if (xhr.status >= 200 && xhr.status < 300 && data.document) {
        options.onProgress?.(100)
        resolve({ document: data.document })
        return
      }
      const message = data.error?.fields?.map(f => `${f.field ? f.field + ': ' : ''}${f.message}`).join(' ')
        || data.error?.message
        || `Upload failed (HTTP ${xhr.status}).`
      reject(new RequestError(xhr.status, message))
    }

    xhr.onerror = () => reject(new Error('Network error while uploading document. Check backend connectivity.'))
    xhr.ontimeout = () => reject(new Error('Document upload timed out. Please try again.'))
    xhr.send(formData)
  })
}

export async function downloadDocument(token: string, id: string, fallbackName: string) {
  const response = await fetch(`${base}/documents/${encodeURIComponent(id)}/download`, {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
    signal: AbortSignal.timeout(30_000),
    headers: {
      'X-Requested-With': 'XMLHttpRequest',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  })
  if (!response.ok) {
    let message = `Could not retrieve document (HTTP ${response.status}).`
    try {
      const data = await response.json() as { error?: { message?: string } }
      if (data.error?.message) message = data.error.message
    } catch {
      // Keep fallback message
    }
    throw new RequestError(response.status, message)
  }
  const blob = await response.blob()
  const disposition = response.headers.get('content-disposition') ?? ''
  const match = /filename="?([^";\n]+)"?/i.exec(disposition)
  const fileName = match?.[1] || fallbackName
  return {
    blob,
    fileName,
    cid: response.headers.get('x-document-cid'),
    originalHash: response.headers.get('x-original-sha256'),
  }
}

export async function verifyDocument(token: string, id: string) {
  return api<DocumentVerificationResult>(`/documents/${encodeURIComponent(id)}/verify`, token)
}

export async function archiveDocument(token: string, id: string, options: { reason?: string; unpin?: boolean } = {}) {
  return api<DocumentArchiveResult>(`/documents/${encodeURIComponent(id)}`, token, 'DELETE', options)
}

