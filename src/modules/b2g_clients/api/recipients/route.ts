import { z } from 'zod'
import type { EntityManager, FilterQuery } from '@mikro-orm/postgresql'
import { makeCrudRoute, type CrudCtx } from '@open-mercato/shared/lib/crud/factory'
import { Buyer, Recipient } from '../../data/entities'
import {
  RECIPIENT_KINDS,
  recipientCreateSchema,
  recipientListSchema,
  recipientUpdateSchema,
  type RecipientListQuery,
} from '../../data/validators'
import { RECIPIENT_ENTITY_ID, recipientCrudEvents, recipientCrudIndexer } from '../../commands/recipients'
import {
  RECIPIENT_LIST_FIELDS,
  attachBuyerNames,
  buildRecipientFilters,
  recipientSortFieldMap,
  toRecipientListItem,
  type ListRow,
} from '../../lib/listing'
import type { RecipientListItem } from '../../types'
import {
  b2gCreatedSchema,
  b2gDeleteSchema,
  b2gOkSchema,
  buildB2gClientsCrudOpenApi,
  createB2gPagedListResponseSchema,
} from '../openapi'

/**
 * Loads buyer names for the rows on this page. Rows are already tenant/org scoped by
 * the factory; the lookup re-applies the caller's tenant and readable organizations so
 * it can never resolve a name from outside that scope.
 */
async function loadBuyerNames(ctx: CrudCtx, buyerIds: string[]): Promise<Map<string, string>> {
  const tenantId = ctx.auth?.tenantId ?? null
  if (!tenantId) return new Map()
  const em = ctx.container.resolve<EntityManager>('em')
  const organizationIds = Array.isArray(ctx.organizationIds) && ctx.organizationIds.length > 0
    ? ctx.organizationIds
    : [ctx.selectedOrganizationId ?? ctx.auth?.orgId].filter((value): value is string => typeof value === 'string')
  if (organizationIds.length === 0) return new Map()
  const buyers = await em.find(
    Buyer,
    { id: { $in: buyerIds }, tenantId, organizationId: { $in: organizationIds } } as FilterQuery<Buyer>,
    { fields: ['id', 'name'] },
  )
  return new Map(buyers.map((buyer) => [String(buyer.id), buyer.name]))
}

export const { metadata, GET, POST, PUT, DELETE } = makeCrudRoute({
  metadata: {
    GET: { requireAuth: true, requireFeatures: ['b2g_clients.recipients.view'] },
    POST: { requireAuth: true, requireFeatures: ['b2g_clients.recipients.manage'] },
    PUT: { requireAuth: true, requireFeatures: ['b2g_clients.recipients.manage'] },
    DELETE: { requireAuth: true, requireFeatures: ['b2g_clients.recipients.manage'] },
  },
  orm: {
    entity: Recipient,
    idField: 'id',
    orgField: 'organizationId',
    tenantField: 'tenantId',
    softDeleteField: 'deletedAt',
  },
  events: recipientCrudEvents,
  indexer: recipientCrudIndexer,
  list: {
    schema: recipientListSchema,
    entityId: RECIPIENT_ENTITY_ID,
    fields: RECIPIENT_LIST_FIELDS,
    sortFieldMap: recipientSortFieldMap,
    buildFilters: async (query: RecipientListQuery) => buildRecipientFilters(query),
    transformItem: (item: ListRow) => toRecipientListItem(item),
  },
  hooks: {
    afterList: async (payload: { items?: RecipientListItem[] }, ctx) => {
      if (!Array.isArray(payload?.items)) return
      await attachBuyerNames(payload.items, (ids) => loadBuyerNames(ctx, ids))
    },
  },
  actions: {
    create: {
      commandId: 'b2g_clients.recipients.create',
      schema: z.object({}).passthrough(),
      mapInput: ({ parsed }) => parsed,
      response: ({ result }) => ({ id: String(result.id) }),
      status: 201,
    },
    update: {
      commandId: 'b2g_clients.recipients.update',
      schema: z.object({}).passthrough(),
      mapInput: ({ parsed }) => parsed,
      response: () => ({ ok: true }),
    },
    delete: {
      commandId: 'b2g_clients.recipients.delete',
      response: () => ({ ok: true }),
    },
  },
})

const recipientListItemSchema = z.object({
  id: z.string().uuid(),
  buyer_id: z.string().uuid(),
  buyer_name: z.string().nullable(),
  name: z.string(),
  kind: z.enum(RECIPIENT_KINDS),
  regon: z.string().nullable(),
  street: z.string().nullable(),
  postal_code: z.string().nullable(),
  city: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  notes: z.string().nullable(),
  is_active: z.boolean(),
  organization_id: z.string().uuid().nullable(),
  tenant_id: z.string().uuid().nullable(),
  createdAt: z.string().nullable(),
  updatedAt: z.string().nullable(),
})

export const openApi = buildB2gClientsCrudOpenApi({
  resourceName: 'Recipient',
  pluralName: 'Recipients',
  querySchema: recipientListSchema,
  listResponseSchema: createB2gPagedListResponseSchema(recipientListItemSchema),
  create: {
    schema: recipientCreateSchema,
    responseSchema: b2gCreatedSchema,
    description: 'Creates a B2G recipient (Odbiorca) under an active buyer in the same organization.',
  },
  update: {
    schema: recipientUpdateSchema,
    responseSchema: b2gOkSchema,
    description: 'Updates a recipient. Reassigning `buyer_id` requires an active buyer in the same organization.',
  },
  del: {
    schema: b2gDeleteSchema,
    responseSchema: b2gOkSchema,
    description: 'Soft-deletes a recipient.',
  },
})
