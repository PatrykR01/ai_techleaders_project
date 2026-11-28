import type { ModuleEncryptionMap } from '@open-mercato/shared/modules/encryption'

/**
 * Expert contact data is personal data of a natural person, so it is encrypted at
 * rest. Consequences: these columns are display-only — never sorted, `$ilike`-filtered
 * or bulk-exported. `display_name` stays plaintext because it is the search/sort key.
 *
 * Materialized for new tenants automatically and for existing tenants with
 * `yarn mercato entities seed-encryption --tenant <id>`.
 */
export const defaultEncryptionMaps: ModuleEncryptionMap[] = [
  {
    entityId: 'experts:expert',
    fields: [{ field: 'email' }, { field: 'phone' }],
  },
]

export default defaultEncryptionMaps
