import { describe, expect, it } from '@jest/globals'
import { Buyer, Recipient } from '../data/entities'
import {
  buyerCreateSchema,
  buyerUpdateSchema,
  clearableText,
  parseIdList,
  recipientCreateSchema,
  recipientUpdateSchema,
} from '../data/validators'
import { isValidRegon } from '../lib/identifiers'

const ID = '11111111-1111-4111-8111-111111111111'
const NIP = '5260250274'

describe('entities', () => {
  it('can be instantiated and hold values', () => {
    const buyer = new Buyer()
    buyer.name = 'Gmina'
    const recipient = new Recipient()
    recipient.name = 'Urząd'
    expect(buyer.name).toBe('Gmina')
    expect(recipient.name).toBe('Urząd')
  })
})

describe('clearableText', () => {
  const schema = clearableText(5)
  it('trims, clears blanks and null, leaves undefined', () => {
    expect(schema.parse(' ab ')).toBe('ab')
    expect(schema.parse('   ')).toBeNull()
    expect(schema.parse('')).toBeNull()
    expect(schema.parse(null)).toBeNull()
    expect(schema.parse(undefined)).toBeUndefined()
  })
  it('enforces the max length', () => {
    expect(schema.safeParse('abcdef').success).toBe(false)
  })
})

describe('buyer schemas', () => {
  it('normalizes and validates NIP, REGON, postal code and email', () => {
    const parsed = buyerCreateSchema.parse({
      name: ' Gmina ',
      nip: 'PL 526-025-02-74',
      regon: '123-456-785',
      postal_code: ' 00-001 ',
      email: ' Kontakt@Gmina.PL ',
    })
    expect(parsed).toMatchObject({ name: 'Gmina', nip: NIP, regon: '123456785', postal_code: '00-001', email: 'kontakt@gmina.pl' })
  })

  it('clears blank/null optional identifiers and contact data', () => {
    const parsed = buyerCreateSchema.parse({ name: 'G', nip: NIP, regon: '  ', postal_code: null, email: '   ' })
    expect(parsed).toMatchObject({ regon: null, postal_code: null, email: null })
    expect(buyerCreateSchema.parse({ name: 'G', nip: NIP, regon: null, email: null })).toMatchObject({ regon: null, email: null })
    expect(buyerCreateSchema.parse({ name: 'G', nip: NIP, postal_code: '   ' }).postal_code).toBeNull()
  })

  it('rejects invalid identifiers and contact data', () => {
    expect(buyerCreateSchema.safeParse({ name: 'G', nip: '1234567890' }).success).toBe(false)
    expect(buyerCreateSchema.safeParse({ name: 'G', nip: NIP, regon: '123' }).success).toBe(false)
    expect(buyerCreateSchema.safeParse({ name: 'G', nip: NIP, postal_code: '00001' }).success).toBe(false)
    expect(buyerCreateSchema.safeParse({ name: 'G', nip: NIP, email: 'nope' }).success).toBe(false)
    expect(buyerCreateSchema.safeParse({ name: '  ', nip: NIP }).success).toBe(false)
  })

  it('allows partial updates', () => {
    expect(buyerUpdateSchema.parse({ id: ID }).id).toBe(ID)
    expect(buyerUpdateSchema.parse({ id: ID, name: 'X', nip: NIP }).nip).toBe(NIP)
    expect(buyerUpdateSchema.safeParse({ name: 'X' }).success).toBe(false)
  })
})

describe('recipient schemas', () => {
  it('defaults the kind to office', () => {
    expect(recipientCreateSchema.parse({ buyer_id: ID, name: 'Urząd' }).kind).toBe('office')
    expect(recipientCreateSchema.parse({ buyer_id: ID, name: 'Szkoła', kind: 'school' }).kind).toBe('school')
  })
  it('allows partial updates', () => {
    expect(recipientUpdateSchema.parse({ id: ID, kind: 'culture', buyer_id: ID, name: 'N' }).kind).toBe('culture')
    expect(recipientUpdateSchema.safeParse({ buyer_id: ID }).success).toBe(false)
  })
})

describe('parseIdList', () => {
  it('returns null when absent, the ids when valid', () => {
    expect(parseIdList(undefined)).toBeNull()
    expect(parseIdList(`${ID}, ${ID}`)).toEqual([ID, ID])
  })
  it('throws on a malformed id', () => {
    expect(() => parseIdList(`${ID},nope`)).toThrow()
  })
})

describe('REGON checksum edge', () => {
  it('maps a checksum of 10 to 0', () => {
    // Find a 9-digit REGON whose weighted sum mod 11 is 10, i.e. check digit must be 0.
    const weights = [8, 9, 2, 3, 4, 5, 6, 7]
    let found = ''
    for (let n = 0; n < 100000 && !found; n += 1) {
      const body = String(n).padStart(8, '0')
      const sum = weights.reduce((acc, w, i) => acc + Number(body[i]) * w, 0)
      if (sum % 11 === 10) found = `${body}0`
    }
    expect(found).not.toBe('')
    expect(isValidRegon(found)).toBe(true)
  })
})
