import { z } from 'zod'
import type { EntityManager, FilterQuery } from '@mikro-orm/postgresql'
import { makeCrudRoute, type CrudCtx } from '@open-mercato/shared/lib/crud/factory'
import { Expert, ExpertSpecialization } from '../../data/entities'
import {
  EXPERT_SPECIALIZATIONS,
  expertCreateSchema,
  expertListSchema,
  expertUpdateSchema,
  type ExpertListQuery,
} from '../../data/validators'
import { EXPERT_ENTITY_ID, expertCrudEvents, expertCrudIndexer } from '../../commands/experts'
import {
  EXPERT_LIST_FIELDS,
  attachSpecializations,
  buildExpertFilters,
  expertSortFieldMap,
  toExpertListItem,
  type ListRow,
} from '../../lib/listing'
import type { ExpertListItem } from '../../types'
import {
  buildExpertsCrudOpenApi,
  createExpertsPagedListResponseSchema,
  expertsCreatedSchema,
  expertsDeleteSchema,
  expertsOkSchema,
} from '../openapi'

/**
 * Organizations the caller may read, derived from the trusted request context only.
 * Empty means "no readable scope" and every lookup below then fails closed.
 */
function readableOrganizationIds(ctx: CrudCtx): string[] {
  if (Array.isArray(ctx.organizationIds) && ctx.organizationIds.length > 0) return ctx.organizationIds
  const selected = ctx.selectedOrganizationId ?? ctx.auth?.orgId ?? null
  return selected ? [selected] : []
}

async function findSpecializationRows(
  ctx: CrudCtx,
  where: Record<string, unknown>,
): Promise<Array<{ expertId: string; code: string }>> {
  const tenantId = ctx.auth?.tenantId ?? null
  const organizationIds = readableOrganizationIds(ctx)
  if (!tenantId || organizationIds.length === 0) return []
  const em = ctx.container.resolve<EntityManager>('em')
  const rows = await em.find(
    ExpertSpecialization,
    { ...where, tenantId, organizationId: { $in: organizationIds } } as FilterQuery<ExpertSpecialization>,
    { fields: ['expertId', 'code'] },
  )
  return rows.map((row) => ({ expertId: String(row.expertId), code: row.code }))
}

export const { metadata, GET, POST, PUT, DELETE } = makeCrudRoute({
  metadata: {
    GET: { requireAuth: true, requireFeatures: ['experts.profiles.view'] },
    POST: { requireAuth: true, requireFeatures: ['experts.profiles.manage'] },
    PUT: { requireAuth: true, requireFeatures: ['experts.profiles.manage'] },
    DELETE: { requireAuth: true, requireFeatures: ['experts.profiles.manage'] },
  },
  orm: {
    entity: Expert,
    idField: 'id',
    orgField: 'organizationId',
    tenantField: 'tenantId',
    softDeleteField: 'deletedAt',
  },
  events: expertCrudEvents,
  indexer: expertCrudIndexer,
  list: {
    schema: expertListSchema,
    entityId: EXPERT_ENTITY_ID,
    fields: EXPERT_LIST_FIELDS,
    sortFieldMap: expertSortFieldMap,
    buildFilters: async (query: ExpertListQuery, ctx: CrudCtx) => {
      const specializationExpertIds = query.specialization
        ? Array.from(new Set((await findSpecializationRows(ctx, { code: query.specialization })).map((row) => row.expertId)))
        : null
      return buildExpertFilters(query, specializationExpertIds)
    },
    transformItem: (item: ListRow) => toExpertListItem(item),
  },
  hooks: {
    afterList: async (payload: { items?: ExpertListItem[] }, ctx) => {
      if (!Array.isArray(payload?.items)) return
      await attachSpecializations(payload.items, (expertIds) =>
        findSpecializationRows(ctx, { expertId: { $in: expertIds } }),
      )
    },
  },
  actions: {
    create: {
      commandId: 'experts.experts.create',
      schema: z.object({}).passthrough(),
      mapInput: ({ parsed }) => parsed,
      response: ({ result }) => ({ id: String(result.id) }),
      status: 201,
    },
    update: {
      commandId: 'experts.experts.update',
      schema: z.object({}).passthrough(),
      mapInput: ({ parsed }) => parsed,
      response: () => ({ ok: true }),
    },
    delete: {
      commandId: 'experts.experts.delete',
      response: () => ({ ok: true }),
    },
  },
})

const expertListItemSchema = z.object({
  id: z.string().uuid(),
  display_name: z.string(),
  academic_title: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  bio: z.string().nullable(),
  is_active: z.boolean(),
  specializations: z.array(z.enum(EXPERT_SPECIALIZATIONS)),
  organization_id: z.string().uuid().nullable(),
  tenant_id: z.string().uuid().nullable(),
  createdAt: z.string().nullable(),
  updatedAt: z.string().nullable(),
})

export const openApi = buildExpertsCrudOpenApi({
  resourceName: 'Expert',
  pluralName: 'Experts',
  querySchema: expertListSchema,
  listResponseSchema: createExpertsPagedListResponseSchema(expertListItemSchema),
  create: {
    schema: expertCreateSchema,
    responseSchema: expertsCreatedSchema,
    description: 'Creates an expert profile with its specialization set. Email/phone are encrypted at rest.',
  },
  update: {
    schema: expertUpdateSchema,
    responseSchema: expertsOkSchema,
    description: 'Updates an expert profile; a provided `specializations` array replaces the whole set.',
  },
  del: {
    schema: expertsDeleteSchema,
    responseSchema: expertsOkSchema,
    description: 'Soft-deletes an expert profile.',
  },
})
