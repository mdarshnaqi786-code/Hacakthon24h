import type { Request, Response } from 'express'
import { account } from '../middleware/security.js'
import { LoanProduct, type Role } from '../models/index.js'
import { recordAuditEvent } from '../services/auditLedger.js'
import { notFound } from '../utils/errors.js'
import { objectId, productInput, productUpdateInput } from '../validators/index.js'

const view = (p: InstanceType<typeof LoanProduct>) => ({
  id: p.id,
  name: p.name,
  description: p.description,
  minAmount: p.minAmount,
  maxAmount: p.maxAmount,
  maxTenureMonths: p.maxTenureMonths,
  indicativeApr: p.indicativeApr,
  active: p.active,
  createdAt: p.createdAt,
})

export async function listProducts(_req: Request, res: Response) {
  const products = await LoanProduct.find().sort({ createdAt: -1 }).limit(100)
  res.json({ products: products.map(view) })
}

export async function createProduct(req: Request, res: Response) {
  const caller = account(req)
  const input = productInput.parse(req.body)
  const product = await LoanProduct.create(input)
  await recordAuditEvent({
    actorId: caller.id,
    actorRole: caller.role as Role,
    action: 'LOAN_PRODUCT_CREATED',
    entityType: 'LoanProduct',
    entityId: product.id,
    details: {
      name: product.name,
      minAmount: product.minAmount,
      maxAmount: product.maxAmount,
      maxTenureMonths: product.maxTenureMonths,
      indicativeApr: product.indicativeApr,
      active: product.active,
    },
  })
  res.status(201).json({ product: view(product) })
}

export async function updateProduct(req: Request, res: Response) {
  const caller = account(req)
  const id = objectId.parse(req.params.id)
  const input = productUpdateInput.parse(req.body)
  const product = await LoanProduct.findByIdAndUpdate(
    id,
    { $set: input },
    { returnDocument: 'after', runValidators: true },
  )
  if (!product) throw notFound()
  await recordAuditEvent({
    actorId: caller.id,
    actorRole: caller.role as Role,
    action: 'LOAN_PRODUCT_UPDATED',
    entityType: 'LoanProduct',
    entityId: product.id,
    details: {
      name: product.name,
      active: product.active,
      changes: input,
    },
  })
  res.json({ product: view(product) })
}

