import { describe, expect, it } from '@jest/globals'
import {
  buyerCreateSchema,
  buyerUpdateSchema,
  parseIdList,
  recipientCreateSchema,
  recipientListSchema,
} from '../data/validators'
import { isCrudHttpError } from '@open-mercato/shared/lib/crud/errors'

const BUYER_ID = '7d2b0c1e-3f4a-4b5c-8d6e-9f0a1b2c3d4e'

describe('buyer schemas', () => {
  it('normalizes NIP, email and clears blank optional fields', () => {
    const parsed = buyerCreateSchema.parse({
      name: '  Gmina Przykładowo ',
      nip: 'PL 526-025-02-74',
      email: ' Urzad@Gmina.PL ',
      regon: '',
      street: '   ',
      postal_code: '00-950',
    })
    expect(parsed).toMatchObject({
      name: 'Gmina Przykładowo',
      nip: '5260250274',
      email: 'urzad@gmina.pl',
      regon: null,
      street: null,
      postal_code: '00-950',
    })
  })

  it('rejects an invalid NIP, REGON, postal code and email', () => {
    expect(buyerCreateSchema.safeParse({ name: 'X', nip: '5260250275' }).success).toBe(false)
    expect(buyerCreateSchema.safeParse({ name: 'X', nip: '5260250274', regon: '123456786' }).success).toBe(false)
    expect(buyerCreateSchema.safeParse({ name: 'X', nip: '5260250274', postal_code: '00950' }).success).toBe(false)
    expect(buyerCreateSchema.safeParse({ name: 'X', nip: '5260250274', email: 'nope' }).success).toBe(false)
  })

  it('never accepts payload scope', () => {
    const parsed = buyerCreateSchema.parse({
      name: 'X',
      nip: '5260250274',
      tenantId: BUYER_ID,
      organizationId: BUYER_ID,
    } as Record<string, unknown>)
    expect(parsed).not.toHaveProperty('tenantId')
    expect(parsed).not.toHaveProperty('organizationId')
  })

  it('keeps undefined (untouched) distinct from null (clear) on update', () => {
    const untouched = buyerUpdateSchema.parse({ id: BUYER_ID })
    expect(untouched.notes).toBeUndefined()
    const cleared = buyerUpdateSchema.parse({ id: BUYER_ID, notes: null, email: '' })
    expect(cleared.notes).toBeNull()
    expect(cleared.email).toBeNull()
  })
})

describe('recipient schemas', () => {
  it('requires a buyer id and defaults kind to office', () => {
    expect(recipientCreateSchema.safeParse({ name: 'MOPS' }).success).toBe(false)
    const parsed = recipientCreateSchema.parse({ name: 'Urząd Gminy', buyer_id: BUYER_ID })
    expect(parsed.kind).toBe('office')
  })

  it('rejects unknown kinds and malformed list filters', () => {
    expect(recipientCreateSchema.safeParse({ name: 'X', buyer_id: BUYER_ID, kind: 'castle' }).success).toBe(false)
    expect(recipientListSchema.safeParse({ buyerId: 'not-a-uuid' }).success).toBe(false)
    expect(recipientListSchema.safeParse({ pageSize: '500' }).success).toBe(false)
  })
})

describe('parseIdList', () => {
  it('returns null when absent and the parsed ids otherwise', () => {
    expect(parseIdList(undefined)).toBeNull()
    expect(parseIdList(` ${BUYER_ID} ,`)).toEqual([BUYER_ID])
  })

  it('throws a 400 for any non-UUID token instead of widening the filter', () => {
    let caught: unknown = null
    try {
      parseIdList(`${BUYER_ID},1 or 1=1`)
    } catch (error) {
      caught = error
    }
    expect(isCrudHttpError(caught)).toBe(true)
    expect((caught as { status: number }).status).toBe(400)
  })
})
