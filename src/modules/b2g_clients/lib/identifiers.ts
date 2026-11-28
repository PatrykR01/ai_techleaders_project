/**
 * Polish public-registry identifier helpers (pure, no I/O).
 *
 * - NIP: 10 digits, weights 6,5,7,2,3,4,5,6,7, checksum = sum mod 11 (10 is invalid).
 * - REGON: 9 digits (weights 8,9,2,3,4,5,6,7) or 14 digits
 *   (weights 2,4,8,5,0,9,7,3,6,1,2,4,8), checksum = sum mod 11, where 10 maps to 0.
 *   A 14-digit REGON must also carry a valid 9-digit REGON prefix.
 */

const NIP_WEIGHTS = [6, 5, 7, 2, 3, 4, 5, 6, 7] as const
const REGON9_WEIGHTS = [8, 9, 2, 3, 4, 5, 6, 7] as const
const REGON14_WEIGHTS = [2, 4, 8, 5, 0, 9, 7, 3, 6, 1, 2, 4, 8] as const

/** Strips separators (spaces, dashes) and an optional `PL` prefix. */
export function normalizeNip(raw: string): string {
  return raw.trim().replace(/^PL/i, '').replace(/[\s-]/g, '')
}

export function normalizeRegon(raw: string): string {
  return raw.trim().replace(/[\s-]/g, '')
}

function weightedSum(digits: string, weights: readonly number[]): number {
  let sum = 0
  for (let index = 0; index < weights.length; index += 1) {
    sum += Number(digits[index]) * weights[index]
  }
  return sum
}

export function isValidNip(raw: string): boolean {
  const nip = normalizeNip(raw)
  if (!/^\d{10}$/.test(nip)) return false
  const checksum = weightedSum(nip, NIP_WEIGHTS) % 11
  if (checksum === 10) return false
  return checksum === Number(nip[9])
}

function regonChecksum(digits: string, weights: readonly number[]): number {
  const checksum = weightedSum(digits, weights) % 11
  return checksum === 10 ? 0 : checksum
}

export function isValidRegon(raw: string): boolean {
  const regon = normalizeRegon(raw)
  if (/^\d{9}$/.test(regon)) {
    return regonChecksum(regon, REGON9_WEIGHTS) === Number(regon[8])
  }
  if (/^\d{14}$/.test(regon)) {
    if (!isValidRegon(regon.slice(0, 9))) return false
    return regonChecksum(regon, REGON14_WEIGHTS) === Number(regon[13])
  }
  return false
}

/** Formats a normalized NIP for display as `XXX-XXX-XX-XX`. */
export function formatNip(nip: string): string {
  const normalized = normalizeNip(nip)
  if (!/^\d{10}$/.test(normalized)) return nip
  return `${normalized.slice(0, 3)}-${normalized.slice(3, 6)}-${normalized.slice(6, 8)}-${normalized.slice(8)}`
}
