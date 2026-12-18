import type { Request, Response } from 'express'
import { z } from 'zod'
import { account } from '../middleware/security.js'
import { Ticket } from '../models/index.js'
import { ApiError } from '../utils/errors.js'
import { objectId } from '../validators/index.js'

const message = z.string().trim().min(1).max(2000)
const view = (t: InstanceType<typeof Ticket>) => ({ id: t.id, subject: t.subject, message: t.message, reply: t.reply ?? null, createdAt: t.createdAt, repliedAt: t.repliedAt ?? null })
export async function listTickets(req: Request, res: Response) {
  const user = account(req)
  const { before } = z.strictObject({ before: objectId.optional() }).parse(req.query)
  const filter = { ...(user.role === 'Borrower' ? { borrower: user._id } : {}), ...(before ? { _id: { $lt: before } } : {}) }
  const items = await Ticket.find(filter).sort({ _id: -1 }).limit(51)
  res.json({ tickets: items.slice(0, 50).map(view), nextBefore: items.length > 50 ? items[49].id : null })
}
export async function createTicket(req: Request, res: Response) {
  const input = z.strictObject({ subject: z.string().trim().min(1).max(120), message }).parse(req.body)
  const ticket = await Ticket.create({ ...input, borrower: account(req)._id })
  res.status(201).json({ ticket: view(ticket) })
}
export async function replyToTicket(req: Request, res: Response) {
  const id = objectId.parse(req.params.id)
  const { reply } = z.strictObject({ reply: message }).parse(req.body)
  const ticket = await Ticket.findOneAndUpdate({ _id: id, reply: { $exists: false } }, { $set: { reply, repliedAt: new Date() } }, { returnDocument: 'after' })
  if (!ticket) throw new ApiError(409, 'CANNOT_REPLY', 'The ticket was not found or was already answered.')
  res.json({ ticket: view(ticket) })
}
