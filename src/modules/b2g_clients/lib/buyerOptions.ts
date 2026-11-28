"use client"
import { fetchCrudList } from '@open-mercato/ui/backend/utils/crud'
import type { BuyerListItem } from '../types'
import { formatNip } from './identifiers'

export type BuyerOption = { value: string; label: string }

export function buyerOptionLabel(buyer: Pick<BuyerListItem, 'name' | 'nip'>): string {
  return `${buyer.name} (NIP ${formatNip(buyer.nip)})`
}

/** Scoped option source for buyer pickers; server applies tenant/org scope and ACL. */
export async function loadBuyerOptions(query?: string, options: { activeOnly?: boolean } = {}): Promise<BuyerOption[]> {
  const params: Record<string, string> = { pageSize: '50', sortField: 'name', sortDir: 'asc' }
  if (query && query.trim()) params.search = query.trim()
  if (options.activeOnly) params.isActive = 'true'
  const data = await fetchCrudList<BuyerListItem>('b2g_clients/buyers', params)
  return (data?.items ?? []).map((buyer) => ({ value: buyer.id, label: buyerOptionLabel(buyer) }))
}

export async function resolveBuyerLabel(id: string): Promise<string> {
  const data = await fetchCrudList<BuyerListItem>('b2g_clients/buyers', { ids: id, pageSize: '1' })
  const buyer = data?.items?.[0]
  return buyer ? buyerOptionLabel(buyer) : '—'
}
