import { z } from 'zod'
import { parseCommaSeparatedList } from '@open-mercato/shared/lib/string'
import { badRequest } from '@open-mercato/shared/lib/crud/errors'
import { isValidNip, isValidRegon, normalizeNip, normalizeRegon } from '../lib/identifiers'

export const RECIPIENT_KINDS = ['office', 'social_welfare', 'school', 'culture', 'other'] as const
export type RecipientKind = (typeof RECIPIENT_KINDS)[number]

/**
 * Optional, clearable text: `''`/whitespace and `null` both clear the column (→ `null`),
 * `undefined` leaves it untouched on update.
 */
export function clearableText(max: number) {
  return z
    .union([z.string(), z.null()])
    .transform((value) => {
      if (value === null) return null
      const trimmed = value.trim()
      return trimmed.length > 0 ? trimmed : null
    })
    .pipe(z.string().max(max).nullable())
    .optional()
}

const nipSchema = z
  .string()
  .trim()
  .min(1)
  .transform((value) => normalizeNip(value))
  .refine((value) => isValidNip(value), { message: 'b2g_clients.validation.nip_invalid' })

const regonSchema = z
  .union([z.string(), z.null()])
  .transform((value) => {
    if (value === null) return null
    const normalized = normalizeRegon(value)
    return normalized.length > 0 ? normalized : null
  })
  .refine((value) => value === null || isValidRegon(value), { message: 'b2g_clients.validation.regon_invalid' })
  .optional()

const postalCodeSchema = z
  .union([z.string(), z.null()])
  .transform((value) => {
    if (value === null) return null
    const trimmed = value.trim()
    return trimmed.length > 0 ? trimmed : null
  })
  .refine((value) => value === null || /^\d{2}-\d{3}$/.test(value), {
    message: 'b2g_clients.validation.postal_code_invalid',
  })
  .optional()

const emailSchema = z
  .union([z.string(), z.null()])
  .transform((value) => {
    if (value === null) return null
    const trimmed = value.trim()
    return trimmed.length > 0 ? trimmed.toLowerCase() : null
  })
  .pipe(z.email().max(320).nullable())
  .optional()

const nameSchema = z.string().trim().min(1).max(300)

const sharedContactShape = {
  regon: regonSchema,
  street: clearableText(300),
  postal_code: postalCodeSchema,
  city: clearableText(120),
  email: emailSchema,
  phone: clearableText(40),
  notes: clearableText(5000),
  is_active: z.boolean().optional(),
}

// ── Buyer (Nabywca) ──────────────────────────────────────────────────────────

export const buyerCreateSchema = z.object({
  id: z.string().uuid().optional(),
  name: nameSchema,
  nip: nipSchema,
  ...sharedContactShape,
})

export const buyerUpdateSchema = z.object({
  id: z.string().uuid(),
  name: nameSchema.optional(),
  nip: nipSchema.optional(),
  ...sharedContactShape,
})

export type BuyerCreateInput = z.infer<typeof buyerCreateSchema>
export type BuyerUpdateInput = z.infer<typeof buyerUpdateSchema>

export const buyerListSchema = z.object({
  id: z.string().uuid().optional(),
  ids: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
  search: z.string().trim().max(200).optional(),
  isActive: z.enum(['true', 'false']).optional(),
  sortField: z.enum(['name', 'nip', 'city', 'created_at', 'updated_at']).optional().default('name'),
  sortDir: z.enum(['asc', 'desc']).optional().default('asc'),
})

export type BuyerListQuery = z.infer<typeof buyerListSchema>

// ── Recipient (Odbiorca) ─────────────────────────────────────────────────────

export const recipientCreateSchema = z.object({
  id: z.string().uuid().optional(),
  buyer_id: z.string().uuid(),
  name: nameSchema,
  kind: z.enum(RECIPIENT_KINDS).default('office'),
  ...sharedContactShape,
})

export const recipientUpdateSchema = z.object({
  id: z.string().uuid(),
  buyer_id: z.string().uuid().optional(),
  name: nameSchema.optional(),
  kind: z.enum(RECIPIENT_KINDS).optional(),
  ...sharedContactShape,
})

export type RecipientCreateInput = z.infer<typeof recipientCreateSchema>
export type RecipientUpdateInput = z.infer<typeof recipientUpdateSchema>

export const recipientListSchema = z.object({
  id: z.string().uuid().optional(),
  ids: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
  search: z.string().trim().max(200).optional(),
  buyerId: z.string().uuid().optional(),
  kind: z.enum(RECIPIENT_KINDS).optional(),
  isActive: z.enum(['true', 'false']).optional(),
  sortField: z.enum(['name', 'kind', 'city', 'created_at', 'updated_at']).optional().default('name'),
  sortDir: z.enum(['asc', 'desc']).optional().default('asc'),
})

export type RecipientListQuery = z.infer<typeof recipientListSchema>

/**
 * Parses a comma-separated `ids` filter. Returns `null` when the filter is absent and
 * throws a 400 when any token is not a UUID, so a malformed filter never widens or
 * silently empties the result set.
 */
export function parseIdList(raw: string | undefined): string[] | null {
  if (raw === undefined) return null
  const ids = parseCommaSeparatedList(raw)
  const uuid = z.string().uuid()
  for (const id of ids) {
    if (!uuid.safeParse(id).success) throw badRequest('Invalid ids filter')
  }
  return ids
}
