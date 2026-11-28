import type { ModuleSetupConfig } from '@open-mercato/shared/modules/setup'

/**
 * Grants for the PCC Porada roles (`b2g_official`, `expert`, `pcc_backoffice`) are
 * attached once `b2g_clients` has created those roles; authorization checks features only.
 */
export const setup: ModuleSetupConfig = {
  defaultRoleFeatures: {
    superadmin: ['experts.*'],
    admin: ['experts.*'],
    employee: ['experts.profiles.view'],
    pcc_backoffice: ['experts.*'],
    b2g_official: ['experts.profiles.view'],
    expert: ['experts.profiles.view'],
  },
}

export default setup
