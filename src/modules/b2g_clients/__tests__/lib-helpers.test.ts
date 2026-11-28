import { describe, expect, it, jest } from '@jest/globals'
import { toIsoTimestamp, toNullableString } from '../lib/serialize'
import { ensureScope, resolveUndoScope } from '../lib/scope'
import { attachBuyerNames, buildBuyerFilters, buildRecipientFilters, toBuyerListItem, toRecipientListItem } from '../lib/listing'
import { buyerListSchema, recipientListSchema } from '../data/validators'

const ID_A = '11111111-1111-4111-8111-111111111111'
const ID_B = '22222222-2222-4222-8222-222222222222'

describe('serialize', () => {
  it('normalizes dates, strings and numbers to ISO', () => {
    expect(toIsoTimestamp(new Date('2026-01-02T03:04:05.000Z'))).toBe('2026-01-02T03:04:05.000Z')
    expect(toIsoTimestamp('2026-01-02T03:04:05.000Z')).toBe('2026-01-02T03:04:05.000Z')
    expect(toIsoTimestamp(0)).toBe('1970-01-01T00:00:00.000Z')
  })

  it('returns null for invalid or unsupported values', () => {
    expect(toIsoTimestamp(new Date('nope'))).toBeNull()
    expect(toIsoTimestamp('nope')).toBeNull()
    expect(toIsoTimestamp(null)).toBeNull()
    expect(toIsoTimestamp({})).toBeNull()
  })

  it('keeps only non-empty strings', () => {
    expect(toNullableString('x')).toBe('x')
    expect(toNullableString('')).toBeNull()
    expect(toNullableString(5)).toBeNull()
  })
})

describe('scope', () => {
  it('derives scope from selected organization, then auth org', () => {
    expect(ensureScope({ auth: { tenantId: 't', orgId: 'o1' }, selectedOrganizationId: 'o2' } as never)).toEqual({ tenantId: 't', organizationId: 'o2' })
    expect(ensureScope({ auth: { tenantId: 't', orgId: 'o1' } } as never)).toEqual({ tenantId: 't', organizationId: 'o1' })
  })

  it('fails closed without tenant or organization', () => {
    expect(() => ensureScope({} as never)).toThrow()
    expect(() => ensureScope({ auth: { tenantId: 't' } } as never)).toThrow()
  })

  it('resolves undo scope from the caller when there is no snapshot', () => {
    const ctx = { auth: { tenantId: 't', orgId: 'o1' } } as never
    expect(resolveUndoScope(ctx)).toEqual({ tenantId: 't', organizationId: 'o1' })
    expect(resolveUndoScope(ctx, { tenantId: null, organizationId: null })).toEqual({ tenantId: 't', organizationId: 'o1' })
  })

  it('rejects a snapshot from another tenant', () => {
    const ctx = { auth: { tenantId: 't', orgId: 'o1' } } as never
    expect(() => resolveUndoScope(ctx, { tenantId: 'other', organizationId: 'o1' })).toThrow()
  })

  it('rejects a snapshot organization outside the allowed list, accepts one inside', () => {
    const ctx = { auth: { tenantId: 't', orgId: 'o1' }, organizationIds: ['o1', 'o3'] } as never
    expect(() => resolveUndoScope(ctx, { tenantId: 't', organizationId: 'o9' })).toThrow()
    expect(resolveUndoScope(ctx, { tenantId: 't', organizationId: 'o3' })).toEqual({ tenantId: 't', organizationId: 'o3' })
  })

  it('accepts any snapshot organization when no allow-list is set or it is empty', () => {
    expect(resolveUndoScope({ auth: { tenantId: 't', orgId: 'o1' } } as never, { tenantId: 't', organizationId: 'o9' }).organizationId).toBe('o9')
    expect(resolveUndoScope({ auth: { tenantId: 't', orgId: 'o1' }, organizationIds: [] } as never, { tenantId: 't', organizationId: 'o9' }).organizationId).toBe('o9')
  })
})

describe('listing filters and mappers', () => {
  it('builds buyer id filters', () => {
    expect(buildBuyerFilters(buyerListSchema.parse({ ids: `${ID_A},${ID_B}` }))).toEqual({ id: { $in: [ID_A, ID_B] } })
    expect(buildBuyerFilters(buyerListSchema.parse({ id: ID_A }))).toEqual({ id: ID_A })
    expect(buildBuyerFilters(buyerListSchema.parse({ isActive: 'true' }))).toEqual({ is_active: true })
  })

  it('builds recipient filters for every option', () => {
    const f = buildRecipientFilters(
      recipientListSchema.parse({ ids: ID_A, id: ID_B, buyerId: ID_A, kind: 'school', isActive: 'false', search: 'gmina' }),
    )
    expect(f).toEqual({ id: ID_B, buyer_id: ID_A, kind: 'school', is_active: false, name: { $ilike: '%gmina%' } })
  })

  it('maps buyer rows with defaults', () => {
    const item = toBuyerListItem({ id: 5, is_active: 'true', created_at: '2026-01-01T00:00:00.000Z' })
    expect(item).toMatchObject({ id: '5', name: '', nip: '', country_code: 'PL', is_active: true, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: null })
    expect(toBuyerListItem({ id: 'x', name: 'N', nip: '1', country_code: 'DE', is_active: false }).country_code).toBe('DE')
    expect(toBuyerListItem({ id: 'x', is_active: true }).is_active).toBe(true)
    expect(toBuyerListItem({ id: 'x', is_active: 'no' }).is_active).toBe(false)
  })

  it('maps recipient rows, falling back to kind "other"', () => {
    expect(toRecipientListItem({ id: 'r', kind: 'school', name: 'S', buyer_id: 'b' })).toMatchObject({ kind: 'school', buyer_id: 'b', buyer_name: null })
    expect(toRecipientListItem({ id: 'r', kind: 'bogus' })).toMatchObject({ kind: 'other', buyer_id: '', name: '', is_active: false })
  })

  it('attaches buyer names, leaving null for unknown buyers', async () => {
    const items = [
      toRecipientListItem({ id: '1', buyer_id: ID_A }),
      toRecipientListItem({ id: '2', buyer_id: ID_B }),
      toRecipientListItem({ id: '3', buyer_id: ID_A }),
    ]
    const loadNames = jest.fn(async (_ids: string[]) => new Map([[ID_A, 'Gmina A']]))
    await attachBuyerNames(items, loadNames)
    expect(loadNames).toHaveBeenCalledWith([ID_A, ID_B])
    expect(items.map((i) => i.buyer_name)).toEqual(['Gmina A', null, 'Gmina A'])
  })

  it('skips loading when there are no buyer ids', async () => {
    const loadNames = jest.fn(async (_ids: string[]) => new Map<string, string>())
    await attachBuyerNames([toRecipientListItem({ id: '1' })], loadNames)
    await attachBuyerNames([], loadNames)
    expect(loadNames).not.toHaveBeenCalled()
  })
})

describe('recipient filters (absent options)', () => {
  it('omits every optional filter when none is supplied', () => {
    expect(buildRecipientFilters(recipientListSchema.parse({}))).toEqual({})
    expect(buildRecipientFilters(recipientListSchema.parse({ buyerId: ID_A }))).toEqual({ buyer_id: ID_A })
  })
})
