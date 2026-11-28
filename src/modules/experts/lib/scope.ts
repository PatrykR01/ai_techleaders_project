import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { badRequest, forbidden } from '@open-mercato/shared/lib/crud/errors'

export type TrustedScope = { tenantId: string; organizationId: string }

/**
 * Derives the trusted write scope from the authenticated command context and fails
 * closed: a missing tenant or organization is a 400, never an unscoped write.
 */
export function ensureScope(ctx: CommandRuntimeContext): TrustedScope {
  const tenantId = ctx.auth?.tenantId ?? null
  if (!tenantId) throw badRequest('Tenant context is required')
  const organizationId = ctx.selectedOrganizationId ?? ctx.auth?.orgId ?? null
  if (!organizationId) throw badRequest('Organization context is required')
  return { tenantId, organizationId }
}

/**
 * Scope for undo: the snapshot's tenant must equal the caller's, and the snapshot's
 * organization must be one the caller may access.
 */
export function resolveUndoScope(
  ctx: CommandRuntimeContext,
  snapshot?: { tenantId: string | null; organizationId: string | null } | null,
): TrustedScope {
  const scope = ensureScope(ctx)
  const tenantId = snapshot?.tenantId ?? scope.tenantId
  if (tenantId !== scope.tenantId) throw forbidden('Undo scope does not match tenant')
  let organizationId = scope.organizationId
  if (snapshot?.organizationId) {
    const allowed = Array.isArray(ctx.organizationIds) ? ctx.organizationIds : null
    if (allowed && allowed.length > 0 && !allowed.includes(snapshot.organizationId)) {
      throw forbidden('Undo scope is not permitted for this organization')
    }
    organizationId = snapshot.organizationId
  }
  return { tenantId, organizationId }
}
