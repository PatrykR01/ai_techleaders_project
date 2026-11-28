import { escapeLikePattern } from '@open-mercato/shared/lib/db/escapeLikePattern'
import type { Where, WhereValue } from '@open-mercato/shared/lib/query/types'
import { RECIPIENT_KINDS, parseIdList, type BuyerListQuery, type RecipientKind, type RecipientListQuery } from '../data/validators'
import type { BuyerListItem, RecipientListItem } from '../types'
import { normalizeNip } from './identifiers'
import { toIsoTimestamp, toNullableString } from './serialize'

export const BUYER_LIST_FIELDS = [
  'id', 'name', 'nip', 'regon', 'street', 'postal_code', 'city', 'country_code', 'email', 'phone', 'notes',
  'is_active', 'organization_id', 'tenant_id', 'created_at', 'updated_at',
]

export const buyerSortFieldMap: Record<string, string> = {
  name: 'name',
  nip: 'nip',
  city: 'city',
  created_at: 'created_at',
  updated_at: 'updated_at',
}

export type ListRow = Record<string, unknown>

export function buildBuyerFilters(query: BuyerListQuery): Where<ListRow> {
  const filters: Where<ListRow> = {}
  const F = filters as Record<string, WhereValue>
  const ids = parseIdList(query.ids)
  if (ids) F.id = { $in: ids }
  if (query.id) F.id = query.id
  if (query.isActive) F.is_active = query.isActive === 'true'
  if (query.search) {
    const asNip = normalizeNip(query.search)
    if (/^\d{10}$/.test(asNip)) F.nip = asNip
    else F.name = { $ilike: `%${escapeLikePattern(query.search)}%` }
  }
  return filters
}

export function toBuyerListItem(item: ListRow): BuyerListItem {
  return {
    id: String(item.id),
    name: String(item.name ?? ''),
    nip: String(item.nip ?? ''),
    regon: toNullableString(item.regon),
    street: toNullableString(item.street),
    postal_code: toNullableString(item.postal_code),
    city: toNullableString(item.city),
    country_code: toNullableString(item.country_code) ?? 'PL',
    email: toNullableString(item.email),
    phone: toNullableString(item.phone),
    notes: toNullableString(item.notes),
    is_active: item.is_active === true || item.is_active === 'true',
    organization_id: toNullableString(item.organization_id),
    tenant_id: toNullableString(item.tenant_id),
    createdAt: toIsoTimestamp(item.created_at),
    updatedAt: toIsoTimestamp(item.updated_at),
  }
}

export const RECIPIENT_LIST_FIELDS = [
  'id', 'buyer_id', 'name', 'kind', 'regon', 'street', 'postal_code', 'city', 'email', 'phone', 'notes',
  'is_active', 'organization_id', 'tenant_id', 'created_at', 'updated_at',
]

export const recipientSortFieldMap: Record<string, string> = {
  name: 'name',
  kind: 'kind',
  city: 'city',
  created_at: 'created_at',
  updated_at: 'updated_at',
}

export function buildRecipientFilters(query: RecipientListQuery): Where<ListRow> {
  const filters: Where<ListRow> = {}
  const F = filters as Record<string, WhereValue>
  const ids = parseIdList(query.ids)
  if (ids) F.id = { $in: ids }
  if (query.id) F.id = query.id
  if (query.buyerId) F.buyer_id = query.buyerId
  if (query.kind) F.kind = query.kind
  if (query.isActive) F.is_active = query.isActive === 'true'
  if (query.search) F.name = { $ilike: `%${escapeLikePattern(query.search)}%` }
  return filters
}

function toRecipientKind(value: unknown): RecipientKind {
  return (RECIPIENT_KINDS as readonly string[]).includes(String(value)) ? (value as RecipientKind) : 'other'
}

export function toRecipientListItem(item: ListRow): RecipientListItem {
  return {
    id: String(item.id),
    buyer_id: String(item.buyer_id ?? ''),
    buyer_name: null,
    name: String(item.name ?? ''),
    kind: toRecipientKind(item.kind),
    regon: toNullableString(item.regon),
    street: toNullableString(item.street),
    postal_code: toNullableString(item.postal_code),
    city: toNullableString(item.city),
    email: toNullableString(item.email),
    phone: toNullableString(item.phone),
    notes: toNullableString(item.notes),
    is_active: item.is_active === true || item.is_active === 'true',
    organization_id: toNullableString(item.organization_id),
    tenant_id: toNullableString(item.tenant_id),
    createdAt: toIsoTimestamp(item.created_at),
    updatedAt: toIsoTimestamp(item.updated_at),
  }
}

/**
 * Decorates already-scoped recipient rows with their buyer's display name.
 * `loadNames` receives the distinct buyer ids and must apply trusted scope itself.
 */
export async function attachBuyerNames(
  items: RecipientListItem[],
  loadNames: (buyerIds: string[]) => Promise<Map<string, string>>,
): Promise<void> {
  const buyerIds = Array.from(new Set(items.map((item) => item.buyer_id).filter((id) => id.length > 0)))
  if (buyerIds.length === 0) return
  const names = await loadNames(buyerIds)
  for (const item of items) item.buyer_name = names.get(item.buyer_id) ?? null
}
