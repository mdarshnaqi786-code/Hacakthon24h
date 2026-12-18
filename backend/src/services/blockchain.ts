import { Contract, Interface, JsonRpcProvider, Network, NonceManager, Wallet, getAddress, isAddress, keccak256, toUtf8Bytes } from 'ethers'
import type { Config } from '../config/env.js'
import { ApiError } from '../utils/errors.js'

export const FINTRUST_LOAN_ABI = [
  'function admin() view returns (address)',
  'function authorizedLenders(address account) view returns (bool)',
  'function setLenderAuthorization(address account, bool authorized)',
  'function registerLoan(string loanId, address borrower, uint256 approvedAmount, uint256 repaymentAmount, uint256 durationMonths)',
  'function approveLoan(string loanId, uint256 approvedAmount, uint256 repaymentAmount, string reason)',
  'function rejectLoan(string loanId, string reason)',
  'function disburseLoan(string loanId)',
  'function makeRepayment(string loanId, uint256 amount) payable',
  'function recordDocumentReference(string loanId, string documentId, string ipfsCid, bytes32 contentHash)',
  'function getLoanDocuments(string loanId) view returns (tuple(string documentId, string ipfsCid, bytes32 contentHash, address recordedBy, uint256 timestamp)[])',
  'function isLoanRegistered(string loanId) view returns (bool)',
  'function totalLoans() view returns (uint256)',
  'function getLoan(string loanId) view returns (tuple(string loanId, address borrower, uint256 approvedAmount, uint256 repaymentAmount, uint256 durationMonths, uint256 amountRepaid, uint256 outstandingBalance, uint8 status, address decisionBy, uint256 createdAt, uint256 decidedAt, uint256 disbursedAt, string decisionReason))',
  'function getLoanTransactions(string loanId) view returns (tuple(string action, address actor, uint256 amount, uint256 timestamp)[])',
  'event LoanRegistered(string indexed loanIdIndex, string loanId, address indexed borrower, uint256 approvedAmount, uint256 repaymentAmount, uint256 durationMonths)',
  'event LoanApproved(string indexed loanIdIndex, string loanId, address indexed approver, uint256 approvedAmount, uint256 repaymentAmount, string reason)',
  'event LoanRejected(string indexed loanIdIndex, string loanId, address indexed reviewer, string reason)',
  'event LoanDisbursed(string indexed loanIdIndex, string loanId, address indexed borrower, uint256 amount, uint256 timestamp)',
  'event RepaymentMade(string indexed loanIdIndex, string loanId, address indexed payer, uint256 amount, uint256 totalRepaid, uint256 outstandingBalance, uint256 timestamp)',
  'event LoanCompleted(string indexed loanIdIndex, string loanId, uint256 timestamp)',
  'event DocumentReferenced(string indexed loanIdIndex, string loanId, string documentId, string ipfsCid, bytes32 contentHash, address indexed recordedBy, uint256 timestamp)',
  'error UnauthorizedAdmin(address caller)',
  'error UnauthorizedLender(address caller)',
  'error UnauthorizedBorrower(address caller)',
  'error InvalidLoanParameters()',
  'error LoanAlreadyExists(string loanId)',
  'error LoanNotFound(string loanId)',
  'error LoanNotPending(string loanId, uint8 currentStatus)',
  'error LoanNotApproved(string loanId, uint8 currentStatus)',
  'error LoanAlreadyDisbursed(string loanId)',
  'error LoanNotDisbursed(string loanId, uint8 currentStatus)',
  'error ZeroAmount()',
  'error RepaymentExceedsOutstanding(uint256 attempted, uint256 outstanding)',
] as const

const statusNames = ['NotRegistered', 'Registered', 'Approved', 'Rejected', 'Disbursed', 'Repaid'] as const
export type OnChainStatus = typeof statusNames[number]

export type BlockchainTxEntry = {
  action: string
  transactionHash: string
  blockNumber: number
  amount: number
  actor?: string
  timestamp: Date
}

export type BlockchainSyncResult = {
  contractAddress: string
  transactionHash: string
  chainId: number
  blockNumber: number
  networkName: string
  borrowerAddress?: string
  onChainStatus: OnChainStatus
  amountRepaid: number
  syncStatus: 'Synced'
  txEntries: BlockchainTxEntry[]
}

export function deriveBorrowerAddress(linkedWallet?: string | null, userId?: string): string {
  if (linkedWallet && isAddress(linkedWallet)) return getAddress(linkedWallet)
  const seed = keccak256(toUtf8Bytes(`fintrust-local-borrower:${userId || 'default'}`))
  return getAddress(`0x${seed.slice(-40)}`)
}

function formatContractError(iface: Interface, err: unknown): string {
  if (err && typeof err === 'object') {
    const anyErr = err as { data?: string; info?: { error?: { data?: string } }; shortMessage?: string; reason?: string; message?: string }
    const revertData = anyErr.data || anyErr.info?.error?.data
    if (typeof revertData === 'string' && revertData.startsWith('0x')) {
      try {
        const parsed = iface.parseError(revertData)
        if (parsed) return `Smart contract rejected transaction: ${parsed.name}`
      } catch {
        // Fallback to shortMessage below
      }
    }
    if (anyErr.reason) return `Smart contract rejected transaction: ${anyErr.reason}`
    if (anyErr.shortMessage) return anyErr.shortMessage
    if (anyErr.message) return anyErr.message
  }
  return 'Blockchain transaction failed.'
}

export function createBlockchainService(config: Config) {
  const rpcUrl = config.BLOCKCHAIN_RPC_URL?.trim()
  const rawAddress = config.LOAN_CONTRACT_ADDRESS?.trim()
  const privateKey = config.BLOCKCHAIN_PRIVATE_KEY?.trim()
  const enabled = Boolean(rpcUrl && rawAddress && privateKey)

  const iface = new Interface(FINTRUST_LOAN_ABI)
  const contractAddress = rawAddress ? getAddress(rawAddress) : ''
  const staticNet = Network.from(31337)
  const provider = enabled ? new JsonRpcProvider(rpcUrl, staticNet, { cacheTimeout: -1, staticNetwork: staticNet }) : null
  const signer = enabled && provider && privateKey ? new NonceManager(new Wallet(privateKey, provider)) : null
  const contract = enabled && signer ? new Contract(contractAddress, FINTRUST_LOAN_ABI, signer) : null
  let txQueue: Promise<void> = Promise.resolve()

  async function networkInfo() {
    if (!provider) throw new ApiError(503, 'BLOCKCHAIN_DISABLED', 'Local blockchain integration is not configured.')
    const chainHex = await provider.send('eth_chainId', []) as string
    const chainId = Number.parseInt(chainHex, 16)
    const networkName = chainId === 31337 ? 'Hardhat Local (31337)' : `Chain ${chainId}`
    return { chainId, networkName }
  }

  function exec(fn: () => Promise<{ hash: string; wait: () => Promise<{ hash: string; blockNumber: number; status: number | null; logs: readonly unknown[] } | null> }>, action: string, amount: number) {
    if (!contract || !signer) throw new ApiError(503, 'BLOCKCHAIN_DISABLED', 'Local blockchain integration is not configured.')
    const run = async () => {
      try {
        const tx = await fn()
        const receipt = await tx.wait()
        if (!receipt || receipt.status !== 1) {
          throw new ApiError(502, 'BLOCKCHAIN_TX_FAILED', 'Blockchain transaction did not succeed.')
        }
        const { chainId, networkName } = await networkInfo()
        const txEntry: BlockchainTxEntry = {
          action,
          transactionHash: receipt.hash,
          blockNumber: receipt.blockNumber,
          amount,
          actor: await signer.getAddress(),
          timestamp: new Date(),
        }
        return { receipt, chainId, networkName, txEntry }
      } catch (error) {
        signer.reset()
        if (error instanceof ApiError) throw error
        throw new ApiError(502, 'BLOCKCHAIN_TX_FAILED', formatContractError(iface, error))
      }
    }
    const result = txQueue.then(run, run)
    txQueue = result.then(() => undefined, () => undefined)
    return result
  }

  async function readLoanRecord(loanId: string) {
    if (!contract) return null
    const registered = await contract.isLoanRegistered(loanId) as boolean
    if (!registered) return null
    const raw = await contract.getLoan(loanId) as {
      loanId: string
      borrower: string
      approvedAmount: bigint
      repaymentAmount: bigint
      durationMonths: bigint
      amountRepaid: bigint
      outstandingBalance: bigint
      status: bigint
      decisionBy: string
      createdAt: bigint
      decidedAt: bigint
      disbursedAt: bigint
      decisionReason: string
    }
    const rawTxs = await contract.getLoanTransactions(loanId) as Array<{
      action: string
      actor: string
      amount: bigint
      timestamp: bigint
    }>
    const statusIdx = Number(raw.status)
    return {
      loanId: raw.loanId,
      borrower: raw.borrower,
      approvedAmount: Number(raw.approvedAmount),
      repaymentAmount: Number(raw.repaymentAmount),
      durationMonths: Number(raw.durationMonths),
      amountRepaid: Number(raw.amountRepaid),
      outstandingBalance: Number(raw.outstandingBalance),
      onChainStatus: statusNames[statusIdx] ?? 'NotRegistered',
      decisionBy: raw.decisionBy,
      createdAt: raw.createdAt > 0n ? new Date(Number(raw.createdAt) * 1000).toISOString() : null,
      decidedAt: raw.decidedAt > 0n ? new Date(Number(raw.decidedAt) * 1000).toISOString() : null,
      disbursedAt: raw.disbursedAt > 0n ? new Date(Number(raw.disbursedAt) * 1000).toISOString() : null,
      decisionReason: raw.decisionReason,
      onChainTransactions: rawTxs.map(t => ({
        action: t.action,
        actor: t.actor,
        amount: Number(t.amount),
        timestamp: new Date(Number(t.timestamp) * 1000).toISOString(),
      })),
    }
  }

  return {
    enabled,
    contractAddress: enabled ? contractAddress : null,

    async getStatus() {
      if (!enabled || !provider || !contract) {
        return {
          enabled: false,
          connected: false,
          contractAddress: null,
          chainId: null,
          networkName: null,
          blockNumber: null,
          totalLoans: 0,
        }
      }
      try {
        const [{ chainId, networkName }, blockNumber, totalLoans] = await Promise.all([
          networkInfo(),
          provider.getBlockNumber(),
          contract.totalLoans() as Promise<bigint>,
        ])
        return {
          enabled: true,
          connected: true,
          contractAddress,
          chainId,
          networkName,
          blockNumber,
          totalLoans: Number(totalLoans),
        }
      } catch (err) {
        return {
          enabled: true,
          connected: false,
          contractAddress,
          chainId: null,
          networkName: null,
          blockNumber: null,
          totalLoans: 0,
          error: formatContractError(iface, err),
        }
      }
    },

    async registerLoan(loanId: string, borrowerAddress: string, amount: number, durationMonths: number): Promise<BlockchainSyncResult> {
      const { receipt, chainId, networkName, txEntry } = await exec(
        () => contract!.registerLoan(loanId, borrowerAddress, BigInt(amount), BigInt(amount), BigInt(durationMonths)),
        'LoanRegistered',
        amount,
      )
      return {
        contractAddress,
        transactionHash: receipt.hash,
        chainId,
        blockNumber: receipt.blockNumber,
        networkName,
        borrowerAddress,
        onChainStatus: 'Registered',
        amountRepaid: 0,
        syncStatus: 'Synced',
        txEntries: [txEntry],
      }
    },

    async decideLoan(
      loanId: string,
      borrowerAddress: string,
      requestedAmount: number,
      durationMonths: number,
      decision: 'Approved' | 'Rejected',
      reason: string,
    ): Promise<BlockchainSyncResult> {
      const txEntries: BlockchainTxEntry[] = []
      let alreadyRegistered = false
      try {
        alreadyRegistered = await contract!.isLoanRegistered(loanId) as boolean
      } catch (error) {
        throw new ApiError(502, 'BLOCKCHAIN_TX_FAILED', formatContractError(iface, error))
      }
      if (!alreadyRegistered) {
        const reg = await exec(
          () => contract!.registerLoan(loanId, borrowerAddress, BigInt(requestedAmount), BigInt(requestedAmount), BigInt(durationMonths)),
          'LoanRegistered',
          requestedAmount,
        )
        txEntries.push(reg.txEntry)
      }

      const decided = decision === 'Approved'
        ? await exec(
          () => contract!.approveLoan(loanId, BigInt(requestedAmount), BigInt(requestedAmount), reason),
          'LoanApproved',
          requestedAmount,
        )
        : await exec(
          () => contract!.rejectLoan(loanId, reason),
          'LoanRejected',
          0,
        )
      txEntries.push(decided.txEntry)

      return {
        contractAddress,
        transactionHash: decided.receipt.hash,
        chainId: decided.chainId,
        blockNumber: decided.receipt.blockNumber,
        networkName: decided.networkName,
        borrowerAddress,
        onChainStatus: decision,
        amountRepaid: 0,
        syncStatus: 'Synced',
        txEntries,
      }
    },

    async disburseLoan(loanId: string, approvedAmount: number): Promise<BlockchainSyncResult> {
      const { receipt, chainId, networkName, txEntry } = await exec(
        () => contract!.disburseLoan(loanId),
        'LoanDisbursed',
        approvedAmount,
      )
      return {
        contractAddress,
        transactionHash: receipt.hash,
        chainId,
        blockNumber: receipt.blockNumber,
        networkName,
        onChainStatus: 'Disbursed',
        amountRepaid: 0,
        syncStatus: 'Synced',
        txEntries: [txEntry],
      }
    },

    async makeRepayment(loanId: string, amount: number): Promise<BlockchainSyncResult> {
      const { receipt, chainId, networkName, txEntry } = await exec(
        () => contract!.makeRepayment(loanId, BigInt(amount)),
        'RepaymentMade',
        amount,
      )
      const onChain = await readLoanRecord(loanId)
      const txEntries: BlockchainTxEntry[] = [txEntry]
      if (onChain?.onChainStatus === 'Repaid') {
        txEntries.push({
          action: 'LoanCompleted',
          transactionHash: receipt.hash,
          blockNumber: receipt.blockNumber,
          amount: 0,
          actor: txEntry.actor,
          timestamp: new Date(),
        })
      }
      return {
        contractAddress,
        transactionHash: receipt.hash,
        chainId,
        blockNumber: receipt.blockNumber,
        networkName,
        onChainStatus: onChain?.onChainStatus ?? 'Disbursed',
        amountRepaid: onChain?.amountRepaid ?? amount,
        syncStatus: 'Synced',
        txEntries,
      }
    },

    async recordDocumentReference(
      loanId: string,
      documentId: string,
      ipfsCid: string,
      originalFileHashHex: string,
    ): Promise<{ transactionHash: string; blockNumber: number } | null> {
      if (!enabled || !contract) return null
      const normalizedHash = originalFileHashHex.startsWith('0x')
        ? originalFileHashHex
        : `0x${originalFileHashHex}`
      if (!/^0x[a-fA-F0-9]{64}$/.test(normalizedHash)) return null
      const registered = await contract.isLoanRegistered(loanId) as boolean
      if (!registered) return null
      const { receipt } = await exec(
        () => contract!.recordDocumentReference(loanId, documentId, ipfsCid, normalizedHash),
        'DocumentReferenced',
        0,
      )
      return { transactionHash: receipt.hash, blockNumber: receipt.blockNumber }
    },

    async inspectLoan(loanId: string) {
      if (!enabled || !provider || !contract) {
        return { enabled: false, contractAddress: null, networkName: null, chainId: null, onChain: null, events: [] }
      }
      try {
        const [{ chainId, networkName }, onChain] = await Promise.all([networkInfo(), readLoanRecord(loanId)])
        const eventNames = ['LoanRegistered', 'LoanApproved', 'LoanRejected', 'LoanDisbursed', 'RepaymentMade', 'LoanCompleted'] as const
        const logsArrays = await Promise.all(
          eventNames.map(name => contract.queryFilter(contract.filters[name](loanId), 0, 'latest')),
        )
        const events = logsArrays
          .flat()
          .map(log => {
            const parsed = iface.parseLog({ topics: [...log.topics], data: log.data })
            return {
              event: parsed?.name ?? 'ContractEvent',
              transactionHash: log.transactionHash,
              blockNumber: log.blockNumber,
              args: parsed ? Object.fromEntries(
                parsed.fragment.inputs
                  .filter(inp => inp.name && inp.name !== 'loanIdIndex')
                  .map((inp, idx) => {
                    const val = parsed.args[idx]
                    return [inp.name, typeof val === 'bigint' ? Number(val) : String(val)]
                  }),
              ) : {},
            }
          })
          .sort((a, b) => a.blockNumber - b.blockNumber)

        return {
          enabled: true,
          contractAddress,
          networkName,
          chainId,
          onChain,
          events,
        }
      } catch (err) {
        return {
          enabled: true,
          contractAddress,
          networkName: null,
          chainId: null,
          onChain: null,
          events: [],
          error: formatContractError(iface, err),
        }
      }
    },
  }
}
