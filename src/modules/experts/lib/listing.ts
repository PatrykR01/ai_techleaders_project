import { escapeLikePattern } from '@open-mercato/shared/lib/db/escapeLikePattern'
import type { Where, WhereValue } from '@open-mercato/shared/lib/query/types'
import { EXPERT_SPECIALIZATIONS, parseIdList, type ExpertListQuery, type ExpertSpecializationCode } from '../data/validators'
import type { ExpertListItem } from '../types'

export type ListRow = Record<string, unknown>

/** Matches no row; used when a specialization filter resolves to an empty id set. */
export const NO_MATCH_ID = '00000000-0000-0000-0000-000000000000'

export const EXPERT_LIST_FIELDS = [
  'id', 'display_name', 'academic_title', 'email', 'phone', 'bio', 'is_active',
  'organization_id', 'tenant_id', 'created_at', 'updated_at',
]

export const expertSortFieldMap: Record<string, string> = {
  display_name: 'display_name',
  created_at: 'created_at',
  updated_at: 'updated_at',
}

/**
 * Builds base-table filters. `specializationExpertIds` is the already-scoped id set
 * resolved from the specialization index (or `null` when no specialization filter).
 */
export function buildExpertFilters(query: ExpertListQuery, specializationExpertIds: string[] | null): Where<ListRow> {
  const filters: Where<ListRow> = {}
  const F = filters as Record<string, WhereValue>
  let idSet: string[] | null = parseIdList(query.ids)
  if (query.id) idSet = idSet ? idSet.filter((id) => id === query.id) : [query.id]
  if (specializationExpertIds) {
    const allowed = new Set(specializationExpertIds)
    idSet = idSet ? idSet.filter((id) => allowed.has(id)) : specializationExpertIds
  }
  if (idSet) F.id = { $in: idSet.length > 0 ? idSet : [NO_MATCH_ID] }
  if (query.isActive) F.is_active = query.isActive === 'true'
  if (query.search) F.display_name = { $ilike: `%${escapeLikePattern(query.search)}%` }
  return filters
}

function toNullableString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}

function toIsoTimestamp(value: unknown): string | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString()
  if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value)
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
  }
  return null
}

export function toExpertListItem(item: ListRow): ExpertListItem {
  return {
    id: String(item.id),
    display_name: String(item.display_name ?? ''),
    academic_title: toNullableString(item.academic_title),
    email: toNullableString(item.email),
    phone: toNullableString(item.phone),
    bio: toNullableString(item.bio),
    is_active: item.is_active === true || item.is_active === 'true',
    specializations: [],
    organization_id: toNullableString(item.organization_id),
    tenant_id: toNullableString(item.tenant_id),
    createdAt: toIsoTimestamp(item.created_at),
    updatedAt: toIsoTimestamp(item.updated_at),
  }
}

/** Canonical ordering so the UI, audit diffs and tests see a stable list. */
export function sortSpecializations(codes: Iterable<string>): ExpertSpecializationCode[] {
  const present = new Set(codes)
  return EXPERT_SPECIALIZATIONS.filter((code) => present.has(code))
}

export async function attachSpecializations(
  items: ExpertListItem[],
  loadCodes: (expertIds: string[]) => Promise<Array<{ expertId: string; code: string }>>,
): Promise<void> {
  if (items.length === 0) return
  const rows = await loadCodes(items.map((item) => item.id))
  const byExpert = new Map<string, string[]>()
  for (const row of rows) {
    const list = byExpert.get(row.expertId) ?? []
    list.push(row.code)
    byExpert.set(row.expertId, list)
  }
  for (const item of items) item.specializations = sortSpecializations(byExpert.get(item.id) ?? [])
}
