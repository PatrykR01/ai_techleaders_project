import { z } from 'zod'
import { parseCommaSeparatedList } from '@open-mercato/shared/lib/string'
import { badRequest } from '@open-mercato/shared/lib/crud/errors'

/** Administrative/legal specializations offered by PCC Porada experts. */
export const EXPERT_SPECIALIZATIONS = [
  'kpa',
  'public_procurement',
  'local_taxes',
  'education',
  'hr_payroll_jst',
] as const
export type ExpertSpecializationCode = (typeof EXPERT_SPECIALIZATIONS)[number]

function clearableText(max: number) {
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

const emailSchema = z
  .union([z.string(), z.null()])
  .transform((value) => {
    if (value === null) return null
    const trimmed = value.trim()
    return trimmed.length > 0 ? trimmed.toLowerCase() : null
  })
  .pipe(z.email().max(320).nullable())
  .optional()

/** De-duplicated, order-stable specialization set. */
const specializationsSchema = z
  .array(z.enum(EXPERT_SPECIALIZATIONS))
  .max(EXPERT_SPECIALIZATIONS.length)
  .transform((codes) => Array.from(new Set(codes)))

export const expertCreateSchema = z.object({
  id: z.string().uuid().optional(),
  display_name: z.string().trim().min(1).max(200),
  academic_title: clearableText(60),
  email: emailSchema,
  phone: clearableText(40),
  bio: clearableText(10000),
  is_active: z.boolean().optional(),
  specializations: specializationsSchema.optional(),
})

export const expertUpdateSchema = z.object({
  id: z.string().uuid(),
  display_name: z.string().trim().min(1).max(200).optional(),
  academic_title: clearableText(60),
  email: emailSchema,
  phone: clearableText(40),
  bio: clearableText(10000),
  is_active: z.boolean().optional(),
  /** When present, replaces the whole set (empty array clears it). */
  specializations: specializationsSchema.optional(),
})

export type ExpertCreateInput = z.infer<typeof expertCreateSchema>
export type ExpertUpdateInput = z.infer<typeof expertUpdateSchema>

export const expertListSchema = z.object({
  id: z.string().uuid().optional(),
  ids: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
  search: z.string().trim().max(200).optional(),
  specialization: z.enum(EXPERT_SPECIALIZATIONS).optional(),
  isActive: z.enum(['true', 'false']).optional(),
  sortField: z.enum(['display_name', 'created_at', 'updated_at']).optional().default('display_name'),
  sortDir: z.enum(['asc', 'desc']).optional().default('asc'),
})

export type ExpertListQuery = z.infer<typeof expertListSchema>

/** Parses a comma-separated `ids` filter; throws a 400 on any non-UUID token. */
export function parseIdList(raw: string | undefined): string[] | null {
  if (raw === undefined) return null
  const ids = parseCommaSeparatedList(raw)
  const uuid = z.string().uuid()
  for (const id of ids) {
    if (!uuid.safeParse(id).success) throw badRequest('Invalid ids filter')
  }
  return ids
}
