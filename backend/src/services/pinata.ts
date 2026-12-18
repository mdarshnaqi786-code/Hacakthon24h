import type { Config } from '../config/env.js'
import { ApiError } from '../utils/errors.js'
import { MAX_DOCUMENT_SIZE_BYTES } from './documentCrypto.js'

const DEFAULT_PINATA_API_URL = 'https://api.pinata.cloud'
const DEFAULT_PINATA_UPLOAD_URL = 'https://uploads.pinata.cloud'
const DEFAULT_PINATA_GATEWAY_URL = 'https://gateway.pinata.cloud'
const MAX_ENCRYPTED_DOWNLOAD_BYTES = MAX_DOCUMENT_SIZE_BYTES + 1024 * 1024 // Allow small GCM/framing overhead

const CID_PATTERN = /^(Qm[1-9A-HJ-NP-Za-km-z]{44}|b[a-z2-7]{58,})$/

export function isValidIpfsCid(cid: string): boolean {
  return CID_PATTERN.test(cid)
}

function normalizeGatewayBase(raw?: string): string {
  const trimmed = (raw || DEFAULT_PINATA_GATEWAY_URL).trim().replace(/\/+$/, '')
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  return withScheme.endsWith('/ipfs') ? withScheme.slice(0, -5) : withScheme
}

export type PinataUploadResult = {
  cid: string
  pinSize: number
  timestamp: string
}

function extractPinataErrorReason(raw: string): { reason: string; code: string } {
  if (!raw) return { reason: '', code: '' }
  try {
    const data = JSON.parse(raw) as { error?: string | { reason?: string; details?: string } }
    if (typeof data.error === 'string') return { reason: data.error, code: data.error }
    return {
      code: data.error?.reason || '',
      reason: data.error?.details || data.error?.reason || '',
    }
  } catch {
    return { reason: '', code: '' }
  }
}

export function createPinataService(config: Config) {
  const jwt = config.PINATA_JWT?.trim()
  const apiBase = (config.PINATA_API_URL || DEFAULT_PINATA_API_URL).trim().replace(/\/+$/, '')
  const isDefaultPinataApi = apiBase === DEFAULT_PINATA_API_URL
  const gatewayBase = normalizeGatewayBase(config.PINATA_GATEWAY_URL)
  const configured = Boolean(jwt)

  function ensureConfigured(): string {
    if (!jwt) {
      throw new ApiError(
        503,
        'IPFS_NOT_CONFIGURED',
        'Pinata IPFS storage is not configured on the server. Set PINATA_JWT in the backend environment.',
      )
    }
    return jwt
  }

  async function uploadViaV3Files(
    token: string,
    params: { encryptedBuffer: Buffer; documentId: string; documentType: string },
  ): Promise<PinataUploadResult> {
    const form = new FormData()
    const blob = new Blob([new Uint8Array(params.encryptedBuffer)], { type: 'application/octet-stream' })
    form.append('file', blob, `${params.documentId}.enc`)
    form.append('network', 'public')
    form.append('name', `${params.documentId}.enc`)
    form.append('keyvalues', JSON.stringify({
      app: 'fintrust',
      documentId: params.documentId,
      documentType: params.documentType,
      encrypted: 'aes-256-gcm',
    }))

    let response: Response
    try {
      response = await fetch(`${DEFAULT_PINATA_UPLOAD_URL}/v3/files`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: form,
        signal: AbortSignal.timeout(30_000),
      })
    } catch (err) {
      const isTimeout = err instanceof DOMException && (err.name === 'TimeoutError' || err.name === 'AbortError')
      throw new ApiError(
        502,
        'IPFS_UPLOAD_FAILED',
        isTimeout
          ? 'Pinata upload timed out. Please try again.'
          : 'Could not reach Pinata IPFS service. Check network connectivity and try again.',
      )
    }

    const raw = await response.text()
    let payload: { data?: { cid?: string; size?: number; created_at?: string } } = {}
    if (raw) {
      try { payload = JSON.parse(raw) as typeof payload } catch { payload = {} }
    }

    if (!response.ok) {
      const parsed = extractPinataErrorReason(raw)
      if (response.status === 401 || response.status === 403) {
        throw new ApiError(502, 'IPFS_AUTH_FAILED', 'Pinata rejected the API credentials. Verify PINATA_JWT permissions on the backend.')
      }
      if (response.status === 429) {
        throw new ApiError(503, 'IPFS_RATE_LIMITED', 'Pinata rate limit reached. Please retry in a moment.')
      }
      throw new ApiError(502, 'IPFS_UPLOAD_FAILED', `Pinata upload failed (${parsed.reason || `HTTP ${response.status}`}).`)
    }

    const cid = payload.data?.cid?.trim() ?? ''
    if (!isValidIpfsCid(cid)) {
      throw new ApiError(502, 'IPFS_INVALID_CID', 'Pinata did not return a valid IPFS CID.')
    }

    return {
      cid,
      pinSize: typeof payload.data?.size === 'number' ? payload.data.size : params.encryptedBuffer.length,
      timestamp: typeof payload.data?.created_at === 'string' ? payload.data.created_at : new Date().toISOString(),
    }
  }

  async function deleteViaV3Files(token: string, cid: string): Promise<{ unpinned: boolean; message: string }> {
    let listRes: Response
    try {
      listRes = await fetch(`${apiBase}/v3/files/public?cid=${encodeURIComponent(cid)}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(15_000),
      })
    } catch {
      return { unpinned: false, message: 'Could not reach Pinata to locate file for removal.' }
    }
    if (!listRes.ok) {
      return { unpinned: false, message: `Pinata lookup failed with HTTP ${listRes.status}.` }
    }
    const listData = await listRes.json() as { data?: { files?: { id?: string; cid?: string }[] } }
    const match = listData.data?.files?.find(file => file.cid === cid && file.id)
    if (!match?.id) {
      return { unpinned: true, message: 'CID was already removed from Pinata.' }
    }

    let delRes: Response
    try {
      delRes = await fetch(`${apiBase}/v3/files/public/${encodeURIComponent(match.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(15_000),
      })
    } catch {
      return { unpinned: false, message: 'Could not reach Pinata to remove the document.' }
    }
    if (delRes.ok || delRes.status === 404) {
      return { unpinned: true, message: delRes.status === 404 ? 'CID was already removed from Pinata.' : 'Unpinned from Pinata.' }
    }
    return { unpinned: false, message: `Pinata unpin failed with HTTP ${delRes.status}.` }
  }

  return {
    configured,
    gatewayUrl: gatewayBase,

    async uploadEncryptedBuffer(params: {
      encryptedBuffer: Buffer
      documentId: string
      documentType: string
    }): Promise<PinataUploadResult> {
      const token = ensureConfigured()
      const form = new FormData()
      // Only encrypted bytes and opaque identifiers are sent to Pinata — no original filename or PII.
      const blob = new Blob([new Uint8Array(params.encryptedBuffer)], { type: 'application/octet-stream' })
      form.append('file', blob, `${params.documentId}.enc`)
      form.append('pinataMetadata', JSON.stringify({
        name: params.documentId,
        keyvalues: {
          app: 'fintrust',
          documentId: params.documentId,
          documentType: params.documentType,
          encrypted: 'aes-256-gcm',
        },
      }))
      form.append('pinataOptions', JSON.stringify({ cidVersion: 1 }))

      let response: Response
      try {
        response = await fetch(`${apiBase}/pinning/pinFileToIPFS`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
          },
          body: form,
          signal: AbortSignal.timeout(30_000),
        })
      } catch (err) {
        const isTimeout = err instanceof DOMException && (err.name === 'TimeoutError' || err.name === 'AbortError')
        throw new ApiError(
          502,
          'IPFS_UPLOAD_FAILED',
          isTimeout
            ? 'Pinata upload timed out. Please try again.'
            : 'Could not reach Pinata IPFS service. Check network connectivity and try again.',
        )
      }

      const raw = await response.text()
      let data: { IpfsHash?: string; PinSize?: number; Timestamp?: string } = {}
      if (raw) {
        try {
          data = JSON.parse(raw) as typeof data
        } catch {
          data = {}
        }
      }

      if (!response.ok) {
        const parsed = extractPinataErrorReason(raw)
        if (response.status === 403 && parsed.code === 'NO_SCOPES_FOUND' && isDefaultPinataApi) {
          return uploadViaV3Files(token, params)
        }
        if (response.status === 401 || response.status === 403) {
          throw new ApiError(502, 'IPFS_AUTH_FAILED', 'Pinata rejected the API credentials. Verify PINATA_JWT on the backend.')
        }
        if (response.status === 429) {
          throw new ApiError(503, 'IPFS_RATE_LIMITED', 'Pinata rate limit reached. Please retry in a moment.')
        }
        throw new ApiError(502, 'IPFS_UPLOAD_FAILED', `Pinata upload failed (${parsed.reason || `HTTP ${response.status}`}).`)
      }

      const cid = data.IpfsHash?.trim() ?? ''
      if (!isValidIpfsCid(cid)) {
        throw new ApiError(502, 'IPFS_INVALID_CID', 'Pinata did not return a valid IPFS CID.')
      }

      return {
        cid,
        pinSize: typeof data.PinSize === 'number' ? data.PinSize : params.encryptedBuffer.length,
        timestamp: typeof data.Timestamp === 'string' ? data.Timestamp : new Date().toISOString(),
      }
    },

    async fetchEncryptedBuffer(cid: string): Promise<Buffer> {
      if (!isValidIpfsCid(cid)) {
        throw new ApiError(400, 'INVALID_CID', 'Stored IPFS CID is invalid.')
      }

      let response: Response
      try {
        response = await fetch(`${gatewayBase}/ipfs/${cid}`, {
          method: 'GET',
          signal: AbortSignal.timeout(20_000),
          headers: { Accept: 'application/octet-stream, */*' },
        })
      } catch (err) {
        const isTimeout = err instanceof DOMException && (err.name === 'TimeoutError' || err.name === 'AbortError')
        throw new ApiError(
          502,
          'IPFS_GATEWAY_ERROR',
          isTimeout
            ? 'IPFS gateway request timed out.'
            : 'IPFS gateway is currently unavailable. Please try again later.',
        )
      }

      if (!response.ok) {
        if (response.status === 404) {
          throw new ApiError(502, 'IPFS_CONTENT_NOT_FOUND', 'Encrypted document could not be found on the IPFS gateway.')
        }
        if (response.status === 429) {
          throw new ApiError(503, 'IPFS_RATE_LIMITED', 'IPFS gateway rate limit reached. Please retry shortly.')
        }
        throw new ApiError(502, 'IPFS_GATEWAY_ERROR', `IPFS gateway returned HTTP ${response.status}.`)
      }

      const contentLength = Number(response.headers.get('content-length') || '0')
      if (contentLength > MAX_ENCRYPTED_DOWNLOAD_BYTES) {
        throw new ApiError(502, 'IPFS_RESPONSE_TOO_LARGE', 'Retrieved IPFS payload exceeded maximum permitted size.')
      }

      const arrayBuffer = await response.arrayBuffer()
      if (arrayBuffer.byteLength > MAX_ENCRYPTED_DOWNLOAD_BYTES) {
        throw new ApiError(502, 'IPFS_RESPONSE_TOO_LARGE', 'Retrieved IPFS payload exceeded maximum permitted size.')
      }
      if (arrayBuffer.byteLength === 0) {
        throw new ApiError(502, 'IPFS_EMPTY_RESPONSE', 'IPFS gateway returned an empty document payload.')
      }

      return Buffer.from(arrayBuffer)
    },

    async unpinCid(cid: string): Promise<{ unpinned: boolean; message: string }> {
      if (!isValidIpfsCid(cid)) {
        return { unpinned: false, message: 'Skipped unpin: invalid CID.' }
      }
      const token = ensureConfigured()
      let response: Response
      try {
        response = await fetch(`${apiBase}/pinning/unpin/${cid}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(15_000),
        })
      } catch {
        return { unpinned: false, message: 'Could not reach Pinata to unpin the document.' }
      }

      if (response.status === 403 && isDefaultPinataApi) {
        const raw = await response.text().catch(() => '')
        if (extractPinataErrorReason(raw).code === 'NO_SCOPES_FOUND') {
          return deleteViaV3Files(token, cid)
        }
      }

      if (response.ok || response.status === 404) {
        return { unpinned: true, message: response.status === 404 ? 'CID was already unpinned on Pinata.' : 'Unpinned from Pinata.' }
      }
      return { unpinned: false, message: `Pinata unpin failed with HTTP ${response.status}.` }
    },
  }
}
