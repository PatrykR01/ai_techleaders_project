/**
 * PCC Porada application roles. Seeded idempotently per tenant; feature grants live in
 * each module's `setup.ts` `defaultRoleFeatures`. Authorization always checks features,
 * never these names.
 */
export const PCC_ROLES = {
  /** Urzędnik — searches experts and books consultations for their institution. */
  official: 'b2g_official',
  /** Ekspert / Prelegent — manages availability and handles cases. */
  expert: 'expert',
  /** Backoffice / Admin PCC — verifies orders, assigns hour packages, oversees invoicing. */
  backoffice: 'pcc_backoffice',
} as const

export const PCC_ROLE_NAMES: string[] = Object.values(PCC_ROLES)
