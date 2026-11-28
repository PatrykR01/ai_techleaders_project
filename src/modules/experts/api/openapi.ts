import { z } from 'zod'
import {
  createCrudOpenApiFactory,
  createPagedListResponseSchema,
} from '@open-mercato/shared/lib/openapi/crud'

export const expertsTag = 'Experts'

export const expertsCreatedSchema = z.object({ id: z.string().uuid() })
export const expertsOkSchema = z.object({ ok: z.literal(true) })
export const expertsDeleteSchema = z.object({ id: z.string().uuid() })

export const buildExpertsCrudOpenApi = createCrudOpenApiFactory({
  defaultTag: expertsTag,
  defaultCreateResponseSchema: expertsCreatedSchema,
  defaultOkResponseSchema: expertsOkSchema,
  makeListDescription: ({ pluralLower }) =>
    `Returns a paginated collection of ${pluralLower} in the current tenant/organization scope.`,
})

export function createExpertsPagedListResponseSchema(itemSchema: z.ZodTypeAny) {
  return createPagedListResponseSchema(itemSchema, { paginationMetaOptional: true })
}
