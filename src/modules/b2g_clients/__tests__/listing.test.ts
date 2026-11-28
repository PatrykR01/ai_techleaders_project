import { describe, expect, it, jest } from '@jest/globals'
import { attachBuyerNames, buildBuyerFilters, buildRecipientFilters, toRecipientListItem } from '../lib/listing'
import { buyerListSchema, recipientListSchema } from '../data/validators'

const BUYER_A = '11111111-1111-4111-8111-111111111111'
const BUYER_B = '22222222-2222-4222-8222-222222222222'

describe('buyer list filters', () => {
  it('treats a 10-digit search as an exact NIP match', () => {
    const filters = buildBuyerFilters(buyerListSchema.parse({ search: '526-025-02-74' }))
    expect(filters).toEqual({ nip: '5260250274' })
  })

  it('escapes LIKE wildcards in name search', () => {
    const filters = buildBuyerFilters(buyerListSchema.parse({ search: '50%_off' }))
    expect(filters.name).toEqual({ $ilike: '%50\\%\\_off%' })
  })

  it('maps the active flag to a boolean', () => {
    expect(buildBuyerFilters(buyerListSchema.parse({ isActive: 'false' }))).toEqual({ is_active: false })
  })
})

describe('recipient list', () => {
  it('builds buyer/kind filters', () => {
    const filters = buildRecipientFilters(recipientListSchema.parse({ buyerId: BUYER_A, kind: 'school' }))
    expect(filters).toEqual({ buyer_id: BUYER_A, kind: 'school' })
  })

  it('falls back to "other" for unknown stored kinds', () => {
    const item = toRecipientListItem({ id: 'r1', buyer_id: BUYER_A, name: 'X', kind: 'legacy', is_active: true })
    expect(item.kind).toBe('other')
    expect(item.buyer_name).toBeNull()
  })

  it('attaches buyer names with one batched, de-duplicated lookup', async () => {
    const items = [
      toRecipientListItem({ id: 'r1', buyer_id: BUYER_A, name: 'A1', kind: 'office' }),
      toRecipientListItem({ id: 'r2', buyer_id: BUYER_A, name: 'A2', kind: 'school' }),
      toRecipientListItem({ id: 'r3', buyer_id: BUYER_B, name: 'B1', kind: 'office' }),
    ]
    const loader = jest.fn(async (ids: string[]) => new Map([[ids[0], 'Gmina A']]))
    await attachBuyerNames(items, loader)
    expect(loader).toHaveBeenCalledTimes(1)
    expect(loader.mock.calls[0][0]).toEqual([BUYER_A, BUYER_B])
    expect(items.map((item) => item.buyer_name)).toEqual(['Gmina A', 'Gmina A', null])
  })
})
