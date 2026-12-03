// Server code only (server actions); reads the signed-in member.
import { getMemberAccess } from '@/lib/auth/memberAccess'
import { actionError } from '@/lib/i18n/actionError'

/** The CRM is for owners, managers and staff; instructors don't see leads. */
export async function crmAccess() {
  const access = await getMemberAccess()
  if (!access) return { error: await actionError('notAuthenticated') } as const
  if (access.role === 'instructor') return { error: await actionError('noCrmPermission') } as const
  return { access } as const
}
