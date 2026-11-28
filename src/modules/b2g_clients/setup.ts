import type { ModuleSetupConfig } from '@open-mercato/shared/modules/setup'
import { ensureRoles } from '@open-mercato/core/modules/auth/lib/setup-app'
import { PCC_ROLES, PCC_ROLE_NAMES } from './lib/roles'

export const setup: ModuleSetupConfig = {
  defaultRoleFeatures: {
    superadmin: ['b2g_clients.*'],
    admin: ['b2g_clients.*'],
    employee: ['b2g_clients.buyers.view', 'b2g_clients.recipients.view'],
    [PCC_ROLES.backoffice]: ['b2g_clients.*'],
  },

  /**
   * Creates the PCC Porada roles for the tenant (no-op when they already exist).
   * Runs in `seedDefaults` so the auth setup's custom-role ACL pass, which runs after
   * every module's `seedDefaults`, can attach the declared feature grants.
   */
  async seedDefaults({ em, tenantId }) {
    await ensureRoles(em, { roleNames: PCC_ROLE_NAMES, tenantId })
  },
}

export default setup
