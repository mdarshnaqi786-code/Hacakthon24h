import type { Request, Response } from 'express'
import { z } from 'zod'
import type { Config } from '../config/env.js'
import { account } from '../middleware/security.js'
import { Document, Loan, User, type Role } from '../models/index.js'
import { createAiClient } from '../services/aiClient.js'
import { recordAuditEvent } from '../services/auditLedger.js'
import { createBlockchainService, deriveBorrowerAddress } from '../services/blockchain.js'
import {
  computeFinancialRatios,
  DEFAULT_BENCHMARK_APR_PERCENT,
  recommendLoan,
  repaymentSummary,
  RISK_CLASSES,
} from '../services/repayments.js'
import { ApiError, forbidden, notFound } from '../utils/errors.js'
import { applicationInput, decisionInput, listInput, loanAssignInput, objectId } from '../validators/index.js'

function blockchainView(loan: InstanceType<typeof Loan>, summary = false) {
  const bc = loan.blockchain
  return {
    contractAddress: bc?.contractAddress ?? null,
    transactionHash: bc?.transactionHash ?? null,
    chainId: bc?.chainId ?? null,
    blockNumber: bc?.blockNumber ?? null,
    networkName: bc?.networkName ?? null,
    ...(!summary ? { borrowerAddress: bc?.borrowerAddress ?? null } : {}),
    onChainStatus: bc?.onChainStatus ?? 'NotRegistered',
    amountRepaid: bc?.amountRepaid ?? 0,
    syncStatus: bc?.syncStatus ?? 'NotSynced',
    syncError: bc?.syncError ?? null,
    transactions: (bc?.transactions ?? []).map(tx => ({
      action: tx.action,
      transactionHash: tx.transactionHash,
      blockNumber: tx.blockNumber,
      amount: tx.amount,
      actor: tx.actor ?? null,
      timestamp: tx.timestamp,
    })),
  }
}

function view(loan: InstanceType<typeof Loan>, summary = false) {
  const assessment = loan.riskAssessment
  const risk = assessment?.status === 'Completed' ? assessment.risk : undefined
  const base = {
    id: loan.id,
    status: loan.status,
    date: loan.createdAt,
    amount: loan.amount,
    tenure: loan.tenure,
    approved: loan.approved,
    decidedAt: loan.decidedAt ?? null,
    disbursedAt: loan.disbursedAt ?? null,
    disbursed: loan.disbursedAt ? loan.approved : 0,
    outstanding: loan.outstanding,
    repayments: loan.repayments.map(p => ({
      amount: p.amount,
      date: p.date,
      transactionHash: p.transactionHash ?? null,
      blockNumber: p.blockNumber ?? null,
    })),
    documentIds: loan.documentIds ?? [],
    assignedLenderId: loan.assignedLenderId ? String(loan.assignedLenderId) : null,
    blockchain: blockchainView(loan, summary),
    ...(risk ? { risk } : {}),
  }

  return summary
    ? {
        ...base,
        riskAssessment: assessment
          ? {
              status: assessment.status,
              risk: assessment.risk ?? null,
              model: assessment.model ?? null,
              modelVersion: assessment.modelVersion ?? null,
              datasetVersion: assessment.datasetVersion ?? null,
              classOrder: assessment.classOrder ?? RISK_CLASSES,
              classProbabilities: assessment.classProbabilities ?? null,
              assessedAt: assessment.assessedAt ?? null,
              explanations: [],
            }
          : { status: 'Pending', classOrder: RISK_CLASSES, explanations: [] },
      }
    : {
        ...base,
        name: loan.name,
        email: loan.email,
        occupation: loan.occupation,
        employment: loan.employment,
        income: loan.income,
        expense: loan.expense,
        debt: loan.debt,
        existingLoanCount: loan.existingLoanCount ?? 0,
        latePaymentsLast12Months: loan.latePaymentsLast12Months ?? 0,
        previousDefault: loan.previousDefault ?? 'No',
        employmentDurationMonths: loan.employmentDurationMonths ?? 0,
        savingsBalance: loan.savingsBalance ?? 0,
        benchmarkAprPercent: loan.benchmarkAprPercent ?? DEFAULT_BENCHMARK_APR_PERCENT,
        derivedMetrics: loan.derivedMetrics ?? computeFinancialRatios({
          income: loan.income,
          expense: loan.expense,
          debt: loan.debt,
          savingsBalance: loan.savingsBalance ?? 0,
          amount: loan.amount,
          tenure: loan.tenure,
          benchmarkAprPercent: loan.benchmarkAprPercent ?? DEFAULT_BENCHMARK_APR_PERCENT,
        }),
        history: loan.history,
        stability: loan.stability,
        purpose: loan.purpose,
        reason: loan.reason ?? null,
        recommendation: recommendLoan({
          income: loan.income,
          expense: loan.expense,
          debt: loan.debt,
          amount: loan.amount,
          tenure: loan.tenure,
          benchmarkAprPercent: loan.benchmarkAprPercent ?? DEFAULT_BENCHMARK_APR_PERCENT,
        }),
        riskAssessment: assessment
          ? {
              status: assessment.status,
              risk: assessment.risk ?? null,
              predictedClass: assessment.predictedClass ?? null,
              classOrder: assessment.classOrder ?? RISK_CLASSES,
              classProbabilities: assessment.classProbabilities ?? null,
              confidence: assessment.confidence ?? null,
              highRiskProbability: assessment.highRiskProbability ?? null,
              probability: assessment.probability ?? null,
              probabilityPercent: assessment.probabilityPercent ?? null,
              prediction: assessment.prediction ?? null,
              model: assessment.model ?? null,
              modelVersion: assessment.modelVersion ?? null,
              datasetVersion: assessment.datasetVersion ?? null,
              derivedMetrics: assessment.derivedMetrics ?? null,
              explanations: assessment.explanations ?? [],
              note: assessment.note ?? null,
              error: assessment.error ?? null,
              assessedAt: assessment.assessedAt ?? null,
            }
          : { status: 'Pending', classOrder: RISK_CLASSES, explanations: [] },
        schedule: loan.disbursedAt
          ? repaymentSummary(loan.disbursedAt, loan.approved, loan.tenure, loan.outstanding, loan.repayments)
          : null,
      }
}

function loanAccessFilter(id: string, user: ReturnType<typeof account>) {
  if (user.role === 'Borrower') return { _id: id, borrower: user._id }
  if (user.role === 'Lender') return { _id: id, assignedLenderId: user._id }
  return { _id: id }
}

export function createLoanController(config: Config) {
  const ai = createAiClient(config)
  const blockchain = createBlockchainService(config)

  async function submitLoan(req: Request, res: Response) {
    const user = account(req)
    const { documentIds = [], ...input } = applicationInput.parse(req.body)
    const uniqueDocumentIds = [...new Set(documentIds)]

    let matchedDocs: Array<{ _id: unknown; documentId: string; ipfsCid: string; originalFileHash: string }> = []
    if (uniqueDocumentIds.length > 0) {
      matchedDocs = await Document.find({
        documentId: { $in: uniqueDocumentIds },
        borrowerId: user._id,
        archived: false,
        loanId: null,
      }).select('_id documentId ipfsCid originalFileHash').lean()

      if (matchedDocs.length !== uniqueDocumentIds.length) {
        throw new ApiError(
          400,
          'INVALID_DOCUMENTS',
          'One or more attached document references are invalid, archived, unauthorized, or already linked to another loan.',
        )
      }
    }

    const derivedMetrics = computeFinancialRatios({
      income: input.income,
      expense: input.expense,
      debt: input.debt,
      savingsBalance: input.savingsBalance,
      amount: input.amount,
      tenure: input.tenure,
      benchmarkAprPercent: DEFAULT_BENCHMARK_APR_PERCENT,
    })

    const riskAssessment = await ai.assessLoan({
      ...input,
      benchmarkAprPercent: DEFAULT_BENCHMARK_APR_PERCENT,
    })
    let loan = await Loan.create({
      ...input,
      benchmarkAprPercent: DEFAULT_BENCHMARK_APR_PERCENT,
      derivedMetrics,
      documentIds: uniqueDocumentIds,
      borrower: user._id,
      name: user.name,
      email: user.email,
      riskAssessment,
    })

    if (matchedDocs.length > 0) {
      await Document.updateMany(
        { _id: { $in: matchedDocs.map(d => d._id) } },
        { $set: { loanId: loan._id } },
      )
    }

    await recordAuditEvent({
      actorId: user.id,
      actorRole: user.role as Role,
      action: 'LOAN_SUBMITTED',
      entityType: 'Loan',
      entityId: loan.id,
      borrowerId: user.id,
      details: {
        amount: loan.amount,
        tenure: loan.tenure,
        purpose: loan.purpose,
        aiStatus: riskAssessment.status,
      },
    })

    if (riskAssessment.status === 'Completed' || riskAssessment.status === 'Failed') {
      await recordAuditEvent({
        actorId: user.id,
        actorRole: user.role as Role,
        action: riskAssessment.status === 'Completed' ? 'AI_ASSESSMENT_COMPLETED' : 'AI_ASSESSMENT_FAILED',
        entityType: 'Loan',
        entityId: loan.id,
        borrowerId: user.id,
        details: {
          status: riskAssessment.status,
          risk: riskAssessment.risk ?? null,
          classProbabilities: riskAssessment.classProbabilities ?? null,
          probabilityPercent: riskAssessment.probabilityPercent ?? null,
          model: riskAssessment.model ?? null,
          modelVersion: riskAssessment.modelVersion ?? null,
          datasetVersion: riskAssessment.datasetVersion ?? null,
          error: riskAssessment.error ?? null,
        },
      })
    }

    if (blockchain.enabled) {
      const borrowerAddress = deriveBorrowerAddress(user.walletAddress, user.id)
      try {
        const synced = await blockchain.registerLoan(loan.id, borrowerAddress, input.amount, input.tenure)
        loan = await Loan.findByIdAndUpdate(
          loan._id,
          {
            $set: {
              'blockchain.contractAddress': synced.contractAddress,
              'blockchain.transactionHash': synced.transactionHash,
              'blockchain.chainId': synced.chainId,
              'blockchain.blockNumber': synced.blockNumber,
              'blockchain.networkName': synced.networkName,
              'blockchain.borrowerAddress': synced.borrowerAddress,
              'blockchain.onChainStatus': synced.onChainStatus,
              'blockchain.amountRepaid': synced.amountRepaid,
              'blockchain.syncStatus': 'Synced',
              'blockchain.syncError': undefined,
            },
            $push: { 'blockchain.transactions': { $each: synced.txEntries } },
          },
          { returnDocument: 'after' },
        ) ?? loan
        await recordAuditEvent({
          actorId: user.id,
          actorRole: user.role as Role,
          action: 'BLOCKCHAIN_LOAN_REGISTERED',
          entityType: 'Blockchain',
          entityId: loan.id,
          borrowerId: user.id,
          transactionHash: synced.transactionHash,
          blockNumber: synced.blockNumber,
          details: {
            contractAddress: synced.contractAddress,
            networkName: synced.networkName,
            chainId: synced.chainId,
            onChainStatus: synced.onChainStatus,
            amount: loan.amount,
          },
        })

        // Optional on-chain document CID/hash anchoring (non-blocking)
        for (const docItem of matchedDocs) {
          try {
            const refTx = await blockchain.recordDocumentReference(
              loan.id,
              docItem.documentId,
              docItem.ipfsCid,
              docItem.originalFileHash,
            )
            if (refTx) {
              await Document.updateOne(
                { _id: docItem._id },
                { $set: { blockchainTransactionHash: refTx.transactionHash } },
              )
            }
          } catch {
            // Document storage and loan submission remain intact if optional on-chain reference fails.
          }
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Smart contract registration failed.'
        loan = await Loan.findByIdAndUpdate(
          loan._id,
          {
            $set: {
              'blockchain.contractAddress': blockchain.contractAddress ?? undefined,
              'blockchain.borrowerAddress': borrowerAddress,
              'blockchain.onChainStatus': 'NotRegistered',
              'blockchain.syncStatus': 'Failed',
              'blockchain.syncError': message,
            },
          },
          { returnDocument: 'after' },
        ) ?? loan
        await recordAuditEvent({
          actorId: user.id,
          actorRole: user.role as Role,
          action: 'BLOCKCHAIN_SYNC_FAILED',
          entityType: 'Blockchain',
          entityId: loan.id,
          borrowerId: user.id,
          details: {
            operation: 'registerLoan',
            error: message,
          },
        })
      }
    }

    res.status(201).json({ loan: view(loan) })
  }

  async function assessLoan(req: Request, res: Response) {
    const user = account(req)
    const id = objectId.parse(req.params.id)
    const loan = await Loan.findOne(loanAccessFilter(id, user))
    if (!loan) {
      if (user.role === 'Lender' && (await Loan.exists({ _id: id }))) throw forbidden()
      throw notFound()
    }

    const benchmarkAprPercent = loan.benchmarkAprPercent ?? DEFAULT_BENCHMARK_APR_PERCENT
    const derivedMetrics = computeFinancialRatios({
      income: loan.income,
      expense: loan.expense,
      debt: loan.debt,
      savingsBalance: loan.savingsBalance ?? 0,
      amount: loan.amount,
      tenure: loan.tenure,
      benchmarkAprPercent,
    })

    const riskAssessment = await ai.assessLoan({
      income: loan.income,
      expense: loan.expense,
      debt: loan.debt,
      existingLoanCount: loan.existingLoanCount ?? 0,
      history: loan.history,
      latePaymentsLast12Months: loan.latePaymentsLast12Months ?? 0,
      previousDefault: (loan.previousDefault as 'No' | 'Yes') ?? 'No',
      stability: loan.stability,
      employmentDurationMonths: loan.employmentDurationMonths ?? 0,
      savingsBalance: loan.savingsBalance ?? 0,
      amount: loan.amount,
      tenure: loan.tenure,
      benchmarkAprPercent,
    })

    const updated = await Loan.findByIdAndUpdate(
      loan._id,
      { $set: { riskAssessment, derivedMetrics } },
      { returnDocument: 'after' },
    )
    if (!updated) throw notFound()

    await recordAuditEvent({
      actorId: user.id,
      actorRole: user.role as Role,
      action: riskAssessment.status === 'Completed' ? 'AI_ASSESSMENT_COMPLETED' : 'AI_ASSESSMENT_FAILED',
      entityType: 'Loan',
      entityId: updated.id,
      borrowerId: updated.borrower.toString(),
      details: {
        status: riskAssessment.status,
        risk: riskAssessment.risk ?? null,
        classProbabilities: riskAssessment.classProbabilities ?? null,
        probabilityPercent: riskAssessment.probabilityPercent ?? null,
        model: riskAssessment.model ?? null,
        modelVersion: riskAssessment.modelVersion ?? null,
        datasetVersion: riskAssessment.datasetVersion ?? null,
        error: riskAssessment.error ?? null,
        trigger: 'reassess',
      },
    })

    res.json({ loan: view(updated) })
  }

  async function listLoans(req: Request, res: Response) {
    const user = account(req)
    const { status, limit = 25, before } = listInput.parse(req.query)
    const filter = {
      ...(user.role === 'Borrower' ? { borrower: user._id } : {}),
      ...(user.role === 'Lender' ? { assignedLenderId: user._id } : {}),
      ...(status ? { status } : {}),
      ...(before ? { _id: { $lt: before } } : {}),
    }
    const rows = await Loan.find(filter).sort({ _id: -1 }).limit(limit + 1)
    const loans = rows.slice(0, limit)
    res.json({
      loans: loans.map(loan => view(loan, user.role === 'Auditor')),
      nextBefore: rows.length > limit ? loans.at(-1)!.id : null,
    })
  }

  async function getLoan(req: Request, res: Response) {
    const user = account(req)
    const id = objectId.parse(req.params.id)
    const loan = await Loan.findOne(loanAccessFilter(id, user))
    if (!loan) {
      if (user.role === 'Lender' && (await Loan.exists({ _id: id }))) throw forbidden()
      throw notFound()
    }
    res.json({ loan: view(loan, user.role === 'Auditor') })
  }

  async function getLoanBlockchain(req: Request, res: Response) {
    const user = account(req)
    const id = objectId.parse(req.params.id)
    const loan = await Loan.findOne(loanAccessFilter(id, user))
    if (!loan) {
      if (user.role === 'Lender' && (await Loan.exists({ _id: id }))) throw forbidden()
      throw notFound()
    }
    const live = await blockchain.inspectLoan(loan.id)
    res.json({
      loanId: loan.id,
      stored: blockchainView(loan, user.role === 'Auditor'),
      ...live,
    })
  }

  async function registerLoanOnChain(req: Request, res: Response) {
    const user = account(req)
    const id = objectId.parse(req.params.id)
    const loan = await Loan.findOne(loanAccessFilter(id, user))
    if (!loan) {
      if (user.role === 'Lender' && (await Loan.exists({ _id: id }))) throw forbidden()
      throw notFound()
    }
    if (!blockchain.enabled) {
      throw new ApiError(503, 'BLOCKCHAIN_DISABLED', 'Local Hardhat blockchain is not configured on the backend.')
    }
    const owner = await User.findById(loan.borrower)
    const borrowerAddress = deriveBorrowerAddress(owner?.walletAddress, loan.borrower.toString())
    let synced: Awaited<ReturnType<typeof blockchain.registerLoan>>
    try {
      synced = await blockchain.registerLoan(loan.id, borrowerAddress, loan.amount, loan.tenure)
    } catch (err) {
      await recordAuditEvent({
        actorId: user.id,
        actorRole: user.role as Role,
        action: 'BLOCKCHAIN_SYNC_FAILED',
        entityType: 'Blockchain',
        entityId: loan.id,
        borrowerId: loan.borrower.toString(),
        details: {
          operation: 'registerLoan',
          error: err instanceof Error ? err.message : 'Smart contract registration failed.',
        },
      })
      throw err
    }

    const updated = await Loan.findByIdAndUpdate(
      loan._id,
      {
        $set: {
          'blockchain.contractAddress': synced.contractAddress,
          'blockchain.transactionHash': synced.transactionHash,
          'blockchain.chainId': synced.chainId,
          'blockchain.blockNumber': synced.blockNumber,
          'blockchain.networkName': synced.networkName,
          'blockchain.borrowerAddress': synced.borrowerAddress,
          'blockchain.onChainStatus': synced.onChainStatus,
          'blockchain.syncStatus': 'Synced',
          'blockchain.syncError': undefined,
        },
        $push: { 'blockchain.transactions': { $each: synced.txEntries } },
      },
      { returnDocument: 'after' },
    )
    if (!updated) throw notFound()

    await recordAuditEvent({
      actorId: user.id,
      actorRole: user.role as Role,
      action: 'BLOCKCHAIN_LOAN_REGISTERED',
      entityType: 'Blockchain',
      entityId: updated.id,
      borrowerId: updated.borrower.toString(),
      transactionHash: synced.transactionHash,
      blockNumber: synced.blockNumber,
      details: {
        contractAddress: synced.contractAddress,
        networkName: synced.networkName,
        chainId: synced.chainId,
        onChainStatus: synced.onChainStatus,
        amount: updated.amount,
      },
    })

    res.json({ loan: view(updated) })
  }

  async function assignLoan(req: Request, res: Response) {
    const user = account(req)
    const id = objectId.parse(req.params.id)
    const { lenderId } = loanAssignInput.parse(req.body)

    const existing = await Loan.findById(id)
    if (!existing) throw notFound()

    if (lenderId !== null) {
      const targetLender = await User.findOne({ _id: lenderId, role: 'Lender', status: 'Active' }).select('_id').lean()
      if (!targetLender) {
        throw new ApiError(400, 'INVALID_LENDER', 'Select an active Lender account to assign this loan.')
      }
    }

    const previousAssignedLenderId = existing.assignedLenderId ? String(existing.assignedLenderId) : null
    const updated = await Loan.findByIdAndUpdate(
      id,
      { $set: { assignedLenderId: lenderId } },
      { returnDocument: 'after', runValidators: true },
    )
    if (!updated) throw notFound()

    await recordAuditEvent({
      actorId: user.id,
      actorRole: user.role as Role,
      action: 'LOAN_ASSIGNED',
      entityType: 'Loan',
      entityId: updated.id,
      borrowerId: updated.borrower.toString(),
      details: {
        loanId: updated.id,
        assignedLenderId: lenderId,
        previousAssignedLenderId,
        status: 'SUCCESS',
      },
    })

    res.json({ loan: view(updated) })
  }

  async function decideLoan(req: Request, res: Response) {
    const user = account(req)
    const id = objectId.parse(req.params.id)
    const input = decisionInput.parse(req.body)
    const pending = await Loan.findById(id)
    if (!pending) throw notFound()
    if (String(pending.assignedLenderId ?? '') !== user.id) throw forbidden()
    if (pending.status !== 'Pending') throw new ApiError(409, 'ALREADY_DECIDED', 'Only pending applications can be decided.')

    let bc: Awaited<ReturnType<typeof blockchain.decideLoan>> | null = null
    if (blockchain.enabled) {
      const owner = await User.findById(pending.borrower)
      const borrowerAddress = pending.blockchain?.borrowerAddress || deriveBorrowerAddress(owner?.walletAddress, pending.borrower.toString())
      try {
        bc = await blockchain.decideLoan(id, borrowerAddress, pending.amount, pending.tenure, input.status, input.reason)
      } catch (err) {
        await recordAuditEvent({
          actorId: user.id,
          actorRole: user.role as Role,
          action: 'BLOCKCHAIN_SYNC_FAILED',
          entityType: 'Blockchain',
          entityId: id,
          borrowerId: pending.borrower.toString(),
          details: {
            operation: 'decideLoan',
            attemptedDecision: input.status,
            error: err instanceof Error ? err.message : 'Smart contract decision sync failed.',
          },
        })
        throw err
      }
    }

    // The predicate prevents simultaneous reviewers from overwriting the first decision.
    const loan = await Loan.findOneAndUpdate(
      { _id: id, status: 'Pending' },
      {
        $set: {
          ...input,
          decidedBy: user._id,
          decidedAt: new Date(),
          approved: input.status === 'Approved' ? pending.amount : 0,
          ...(bc ? {
            'blockchain.contractAddress': bc.contractAddress,
            'blockchain.transactionHash': bc.transactionHash,
            'blockchain.chainId': bc.chainId,
            'blockchain.blockNumber': bc.blockNumber,
            'blockchain.networkName': bc.networkName,
            'blockchain.borrowerAddress': bc.borrowerAddress,
            'blockchain.onChainStatus': bc.onChainStatus,
            'blockchain.syncStatus': 'Synced',
            'blockchain.syncError': undefined,
          } : {}),
        },
        ...(bc ? { $push: { 'blockchain.transactions': { $each: bc.txEntries } } } : {}),
      },
      { returnDocument: 'after', runValidators: true },
    )
    if (!loan) throw new ApiError(409, 'ALREADY_DECIDED', 'Only pending applications can be decided.')

    const borrowerId = loan.borrower.toString()
    await recordAuditEvent({
      actorId: user.id,
      actorRole: user.role as Role,
      action: input.status === 'Approved' ? 'LOAN_APPROVED' : 'LOAN_REJECTED',
      entityType: 'Loan',
      entityId: loan.id,
      borrowerId,
      transactionHash: bc?.transactionHash ?? null,
      blockNumber: bc?.blockNumber ?? null,
      details: {
        decision: input.status,
        approvedAmount: loan.approved,
        reason: input.reason,
      },
    })

    if (bc) {
      await recordAuditEvent({
        actorId: user.id,
        actorRole: user.role as Role,
        action: 'BLOCKCHAIN_LOAN_DECISION',
        entityType: 'Blockchain',
        entityId: loan.id,
        borrowerId,
        transactionHash: bc.transactionHash,
        blockNumber: bc.blockNumber,
        details: {
          contractAddress: bc.contractAddress,
          networkName: bc.networkName,
          onChainStatus: bc.onChainStatus,
          decision: input.status,
          approvedAmount: loan.approved,
        },
      })
    }

    res.json({ loan: view(loan) })
  }

  async function disburseLoan(req: Request, res: Response) {
    const user = account(req)
    const id = objectId.parse(req.params.id)
    const current = await Loan.findById(id)
    if (!current) throw notFound()
    if (String(current.assignedLenderId ?? '') !== user.id) throw forbidden()
    if (current.status !== 'Approved' || current.approved <= 0 || current.disbursedAt) {
      throw new ApiError(409, 'CANNOT_DISBURSE', 'Only approved loans that have not been disbursed can be disbursed.')
    }

    let bc: Awaited<ReturnType<typeof blockchain.disburseLoan>> | null = null
    if (blockchain.enabled) {
      try {
        bc = await blockchain.disburseLoan(id, current.approved)
      } catch (err) {
        await recordAuditEvent({
          actorId: user.id,
          actorRole: user.role as Role,
          action: 'BLOCKCHAIN_SYNC_FAILED',
          entityType: 'Blockchain',
          entityId: id,
          borrowerId: current.borrower.toString(),
          details: {
            operation: 'disburseLoan',
            amount: current.approved,
            error: err instanceof Error ? err.message : 'Smart contract disbursement failed.',
          },
        })
        throw err
      }
    }

    const loan = await Loan.findOneAndUpdate(
      { _id: id, status: 'Approved', approved: { $gt: 0 }, disbursedAt: { $exists: false } },
      {
        $set: {
          disbursedAt: new Date(),
          outstanding: current.approved,
          ...(bc ? {
            'blockchain.contractAddress': bc.contractAddress,
            'blockchain.transactionHash': bc.transactionHash,
            'blockchain.chainId': bc.chainId,
            'blockchain.blockNumber': bc.blockNumber,
            'blockchain.networkName': bc.networkName,
            'blockchain.onChainStatus': bc.onChainStatus,
            'blockchain.syncStatus': 'Synced',
            'blockchain.syncError': undefined,
          } : {}),
        },
        ...(bc ? { $push: { 'blockchain.transactions': { $each: bc.txEntries } } } : {}),
      },
      { returnDocument: 'after' },
    )
    if (!loan) throw new ApiError(409, 'CANNOT_DISBURSE', 'Only approved loans that have not been disbursed can be disbursed.')

    const borrowerId = loan.borrower.toString()
    await recordAuditEvent({
      actorId: user.id,
      actorRole: user.role as Role,
      action: 'LOAN_DISBURSED',
      entityType: 'Loan',
      entityId: loan.id,
      borrowerId,
      transactionHash: bc?.transactionHash ?? null,
      blockNumber: bc?.blockNumber ?? null,
      details: {
        disbursedAmount: loan.approved,
        outstanding: loan.outstanding,
      },
    })

    if (bc) {
      await recordAuditEvent({
        actorId: user.id,
        actorRole: user.role as Role,
        action: 'BLOCKCHAIN_LOAN_DISBURSED',
        entityType: 'Blockchain',
        entityId: loan.id,
        borrowerId,
        transactionHash: bc.transactionHash,
        blockNumber: bc.blockNumber,
        details: {
          contractAddress: bc.contractAddress,
          networkName: bc.networkName,
          onChainStatus: bc.onChainStatus,
          disbursedAmount: loan.approved,
        },
      })
    }

    res.json({ loan: view(loan) })
  }

  async function repayLoan(req: Request, res: Response) {
    const caller = account(req)
    const id = objectId.parse(req.params.id)
    const { amount, requestId } = z.strictObject({ amount: z.number().int().min(1).max(100_000_000), requestId: z.uuid() }).parse(req.body)
    const borrower = caller._id
    const borrowerId = caller.id
    const match = { _id: id, borrower }

    const current = await Loan.findOne(match)
    if (!current) throw notFound()
    const existing = current.repayments.find(p => p.requestId === requestId)
    if (existing?.amount === amount) { res.json({ loan: view(current) }); return }
    if (existing) {
      await recordAuditEvent({
        actorId: borrowerId,
        actorRole: caller.role as Role,
        action: 'REPAYMENT_FAILED',
        entityType: 'Repayment',
        entityId: current.id,
        borrowerId,
        details: { amount, requestId, reason: 'DUPLICATE_REQUEST_ID_AMOUNT_MISMATCH' },
      })
      throw new ApiError(409, 'CANNOT_REPAY', 'This payment request ID was already used.')
    }
    if (current.status !== 'Approved' || !current.disbursedAt || current.outstanding < amount || current.repayments.length >= 1000) {
      await recordAuditEvent({
        actorId: borrowerId,
        actorRole: caller.role as Role,
        action: 'REPAYMENT_FAILED',
        entityType: 'Repayment',
        entityId: current.id,
        borrowerId,
        details: {
          amount,
          requestId,
          outstanding: current.outstanding,
          reason: !current.disbursedAt ? 'LOAN_NOT_DISBURSED' : 'INVALID_REPAYMENT_AMOUNT_OR_STATE',
        },
      })
      throw new ApiError(
        409,
        'CANNOT_REPAY',
        'Payment exceeds the remaining balance, the loan is not disbursed, or the demo payment limit has been reached.',
      )
    }

    await recordAuditEvent({
      actorId: borrowerId,
      actorRole: caller.role as Role,
      action: 'REPAYMENT_INITIATED',
      entityType: 'Repayment',
      entityId: current.id,
      borrowerId,
      idempotencyKey: `repay-init:${id}:${requestId}`,
      details: { amount, requestId, previousOutstanding: current.outstanding },
    })

    let bc: Awaited<ReturnType<typeof blockchain.makeRepayment>> | null = null
    if (blockchain.enabled) {
      try {
        bc = await blockchain.makeRepayment(id, amount)
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Smart contract repayment failed.'
        await recordAuditEvent({
          actorId: borrowerId,
          actorRole: caller.role as Role,
          action: 'BLOCKCHAIN_SYNC_FAILED',
          entityType: 'Blockchain',
          entityId: current.id,
          borrowerId,
          details: { operation: 'makeRepayment', amount, requestId, error: msg },
        })
        await recordAuditEvent({
          actorId: borrowerId,
          actorRole: caller.role as Role,
          action: 'REPAYMENT_FAILED',
          entityType: 'Repayment',
          entityId: current.id,
          borrowerId,
          details: { amount, requestId, reason: 'BLOCKCHAIN_TX_FAILED', error: msg },
        })
        throw err
      }
    }

    const loan = await Loan.findOneAndUpdate(
      {
        ...match,
        status: 'Approved',
        disbursedAt: { $exists: true },
        outstanding: { $gte: amount },
        'repayments.requestId': { $ne: requestId },
        $expr: { $lt: [{ $size: { $ifNull: ['$repayments', []] } }, 1000] },
      },
      {
        $inc: { outstanding: -amount },
        $push: {
          repayments: {
            amount,
            requestId,
            date: new Date(),
            ...(bc ? { transactionHash: bc.transactionHash, blockNumber: bc.blockNumber } : {}),
          },
          ...(bc ? { 'blockchain.transactions': { $each: bc.txEntries } } : {}),
        },
        ...(bc ? {
          $set: {
            'blockchain.contractAddress': bc.contractAddress,
            'blockchain.transactionHash': bc.transactionHash,
            'blockchain.chainId': bc.chainId,
            'blockchain.blockNumber': bc.blockNumber,
            'blockchain.networkName': bc.networkName,
            'blockchain.onChainStatus': bc.onChainStatus,
            'blockchain.amountRepaid': bc.amountRepaid,
            'blockchain.syncStatus': 'Synced',
            'blockchain.syncError': undefined,
          },
        } : {}),
      },
      { returnDocument: 'after' },
    )
    if (loan) {
      await recordAuditEvent({
        actorId: borrowerId,
        actorRole: caller.role as Role,
        action: 'REPAYMENT_COMPLETED',
        entityType: 'Repayment',
        entityId: loan.id,
        borrowerId,
        transactionHash: bc?.transactionHash ?? null,
        blockNumber: bc?.blockNumber ?? null,
        idempotencyKey: `repay-done:${id}:${requestId}`,
        details: {
          amount,
          requestId,
          remainingOutstanding: loan.outstanding,
          loanCompleted: loan.outstanding === 0,
        },
      })
      if (bc) {
        await recordAuditEvent({
          actorId: borrowerId,
          actorRole: caller.role as Role,
          action: 'BLOCKCHAIN_REPAYMENT_RECORDED',
          entityType: 'Blockchain',
          entityId: loan.id,
          borrowerId,
          transactionHash: bc.transactionHash,
          blockNumber: bc.blockNumber,
          idempotencyKey: `repay-bc:${id}:${requestId}`,
          details: {
            contractAddress: bc.contractAddress,
            networkName: bc.networkName,
            onChainStatus: bc.onChainStatus,
            amount,
            amountRepaid: bc.amountRepaid,
          },
        })
      }
      res.json({ loan: view(loan) })
      return
    }
    const reloaded = await Loan.findOne(match)
    if (!reloaded) throw notFound()
    const duplicate = reloaded.repayments.find(p => p.requestId === requestId)
    if (duplicate?.amount === amount) { res.json({ loan: view(reloaded) }); return }
    await recordAuditEvent({
      actorId: borrowerId,
      actorRole: caller.role as Role,
      action: 'REPAYMENT_FAILED',
      entityType: 'Repayment',
      entityId: reloaded.id,
      borrowerId,
      details: { amount, requestId, reason: 'CONCURRENT_BALANCE_CONFLICT' },
    })
    throw new ApiError(409, 'CANNOT_REPAY', 'Payment could not be applied concurrently. Please refresh and retry.')
  }

  return {
    submitLoan,
    assessLoan,
    listLoans,
    getLoan,
    getLoanBlockchain,
    registerLoanOnChain,
    assignLoan,
    decideLoan,
    disburseLoan,
    repayLoan,
  }
}

