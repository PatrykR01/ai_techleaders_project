import { z } from 'zod'
import {
  createCrudOpenApiFactory,
  createPagedListResponseSchema,
} from '@open-mercato/shared/lib/openapi/crud'

export const b2gClientsTag = 'B2G Clients'

export const b2gCreatedSchema = z.object({ id: z.string().uuid() })
export const b2gOkSchema = z.object({ ok: z.literal(true) })
export const b2gDeleteSchema = z.object({ id: z.string().uuid() })

export const buildB2gClientsCrudOpenApi = createCrudOpenApiFactory({
  defaultTag: b2gClientsTag,
  defaultCreateResponseSchema: b2gCreatedSchema,
  defaultOkResponseSchema: b2gOkSchema,
  makeListDescription: ({ pluralLower }) =>
    `Returns a paginated collection of ${pluralLower} in the current tenant/organization scope.`,
})

export function createB2gPagedListResponseSchema(itemSchema: z.ZodTypeAny) {
  return createPagedListResponseSchema(itemSchema, { paginationMetaOptional: true })
}
