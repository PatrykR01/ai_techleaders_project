import { describe, expect, it, jest } from '@jest/globals'
import { expertCreateSchema, expertListSchema, expertUpdateSchema } from '../data/validators'
import { NO_MATCH_ID, attachSpecializations, buildExpertFilters, sortSpecializations, toExpertListItem } from '../lib/listing'
import defaultEncryptionMaps from '../encryption'

const E1 = '11111111-1111-4111-8111-111111111111'
const E2 = '22222222-2222-4222-8222-222222222222'

describe('expert schemas', () => {
  it('de-duplicates specializations and rejects unknown codes', () => {
    const parsed = expertCreateSchema.parse({ display_name: 'Jan Kowalski', specializations: ['kpa', 'kpa', 'education'] })
    expect(parsed.specializations).toEqual(['kpa', 'education'])
    expect(expertCreateSchema.safeParse({ display_name: 'X', specializations: ['astrology'] }).success).toBe(false)
  })

  it('distinguishes untouched specializations from an explicit clear', () => {
    expect(expertUpdateSchema.parse({ id: E1 }).specializations).toBeUndefined()
    expect(expertUpdateSchema.parse({ id: E1, specializations: [] }).specializations).toEqual([])
  })

  it('requires a display name and validates email', () => {
    expect(expertCreateSchema.safeParse({ display_name: '  ' }).success).toBe(false)
    expect(expertCreateSchema.safeParse({ display_name: 'X', email: 'bad' }).success).toBe(false)
  })
})

describe('expert list filters', () => {
  it('intersects specialization matches with explicit ids', () => {
    const filters = buildExpertFilters(expertListSchema.parse({ ids: `${E1},${E2}` }), [E2])
    expect(filters.id).toEqual({ $in: [E2] })
  })

  it('matches nothing when a specialization has no experts', () => {
    const filters = buildExpertFilters(expertListSchema.parse({ specialization: 'kpa' }), [])
    expect(filters.id).toEqual({ $in: [NO_MATCH_ID] })
  })

  it('does not filter by id without a specialization or ids filter', () => {
    expect(buildExpertFilters(expertListSchema.parse({}), null)).toEqual({})
  })
})

describe('specializations decoration', () => {
  it('orders codes canonically and attaches them per expert', async () => {
    expect(sortSpecializations(['hr_payroll_jst', 'kpa', 'unknown'])).toEqual(['kpa', 'hr_payroll_jst'])
    const items = [toExpertListItem({ id: E1, display_name: 'A' }), toExpertListItem({ id: E2, display_name: 'B' })]
    const loader = jest.fn(async () => [
      { expertId: E1, code: 'local_taxes' },
      { expertId: E1, code: 'kpa' },
    ])
    await attachSpecializations(items, loader)
    expect(items[0].specializations).toEqual(['kpa', 'local_taxes'])
    expect(items[1].specializations).toEqual([])
  })
})

describe('encryption map', () => {
  it('encrypts expert contact PII but keeps the searchable name in plaintext', () => {
    const map = defaultEncryptionMaps.find((entry) => entry.entityId === 'experts:expert')
    const fields = map?.fields.map((field) => field.field) ?? []
    expect(fields).toEqual(expect.arrayContaining(['email', 'phone']))
    expect(fields).not.toContain('display_name')
  })
})
