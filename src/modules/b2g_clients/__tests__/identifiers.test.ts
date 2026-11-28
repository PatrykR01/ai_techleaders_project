import { describe, expect, it } from '@jest/globals'
import { formatNip, isValidNip, isValidRegon, normalizeNip } from '../lib/identifiers'

describe('NIP', () => {
  it('accepts valid NIPs with or without separators and PL prefix', () => {
    expect(isValidNip('5260250274')).toBe(true)
    expect(isValidNip('526-025-02-74')).toBe(true)
    expect(isValidNip('PL 526 025 02 74')).toBe(true)
  })

  it('rejects bad checksum, wrong length, and non-digits', () => {
    expect(isValidNip('5260250275')).toBe(false)
    expect(isValidNip('526025027')).toBe(false)
    expect(isValidNip('52602502741')).toBe(false)
    expect(isValidNip('52602502a4')).toBe(false)
    expect(isValidNip('')).toBe(false)
  })

  it('rejects NIPs whose checksum resolves to 10', () => {
    // 1,2,3,4,5,6,7,8,9 weighted = 6+10+21+8+15+24+35+48+63 = 230; 230 % 11 = 10
    expect(isValidNip('1234567890')).toBe(false)
  })

  it('normalizes and formats', () => {
    expect(normalizeNip(' pl526-025-02-74 ')).toBe('5260250274')
    expect(formatNip('5260250274')).toBe('526-025-02-74')
    expect(formatNip('garbage')).toBe('garbage')
  })
})

describe('REGON', () => {
  it('accepts valid 9- and 14-digit REGONs', () => {
    expect(isValidRegon('123456785')).toBe(true)
    expect(isValidRegon('12345678512347')).toBe(true)
  })

  it('rejects invalid checksum, invalid 9-digit prefix, and wrong length', () => {
    expect(isValidRegon('123456786')).toBe(false)
    expect(isValidRegon('12345678512348')).toBe(false)
    expect(isValidRegon('12345678612347')).toBe(false)
    expect(isValidRegon('1234567')).toBe(false)
  })
})
