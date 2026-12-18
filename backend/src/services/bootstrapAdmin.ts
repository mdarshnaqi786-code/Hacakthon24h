import type { Config } from '../config/env.js'
import { User } from '../models/index.js'
import { recordAuditEvent } from './auditLedger.js'
import { hashPassword } from './auth.js'
import { adminCreateStaffInput } from '../validators/index.js'

export type BootstrapAdminResult =
  | { created: true; userId: string; email: string }
  | { created: false; reason: 'not_configured' | 'admin_already_exists' | 'email_conflict' }

/**
 * One-time administrative bootstrap.
 * Runs only when BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD are explicitly
 * provided via server environment variables AND zero Admin accounts exist in MongoDB.
 * Never logs or returns password material.
 */
export async function bootstrapInitialAdmin(
  config: Pick<Config, 'BOOTSTRAP_ADMIN_EMAIL' | 'BOOTSTRAP_ADMIN_NAME' | 'BOOTSTRAP_ADMIN_PASSWORD'>,
): Promise<BootstrapAdminResult> {
  if (!config.BOOTSTRAP_ADMIN_EMAIL || !config.BOOTSTRAP_ADMIN_PASSWORD) {
    return { created: false, reason: 'not_configured' }
  }

  const existingAdminCount = await User.countDocuments({ role: 'Admin' })
  if (existingAdminCount > 0) {
    return { created: false, reason: 'admin_already_exists' }
  }

  const { password, ...profile } = adminCreateStaffInput.parse({
    name: config.BOOTSTRAP_ADMIN_NAME ?? 'FinTrust Administrator',
    email: config.BOOTSTRAP_ADMIN_EMAIL,
    role: 'Admin',
    password: config.BOOTSTRAP_ADMIN_PASSWORD,
  })

  const emailTaken = await User.exists({ email: profile.email })
  if (emailTaken) {
    return { created: false, reason: 'email_conflict' }
  }

  const user = await User.create({
    ...profile,
    passwordHash: await hashPassword(password),
    status: 'Active',
  })

  await recordAuditEvent({
    actorId: user.id,
    actorRole: 'Admin',
    action: 'ADMIN_BOOTSTRAPPED',
    entityType: 'User',
    entityId: user.id,
    details: {
      assignedRole: 'Admin',
      channel: 'one_time_bootstrap',
      status: 'SUCCESS',
    },
  })

  return { created: true, userId: user.id, email: user.email }
}
