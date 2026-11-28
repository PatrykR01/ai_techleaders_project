import { z } from 'zod'
import { makeCrudRoute } from '@open-mercato/shared/lib/crud/factory'
import { Buyer } from '../../data/entities'
import {
  buyerCreateSchema,
  buyerListSchema,
  buyerUpdateSchema,
  type BuyerListQuery,
} from '../../data/validators'
import { BUYER_ENTITY_ID, buyerCrudEvents, buyerCrudIndexer } from '../../commands/buyers'
import {
  BUYER_LIST_FIELDS,
  buildBuyerFilters,
  buyerSortFieldMap,
  toBuyerListItem,
  type ListRow,
} from '../../lib/listing'
import {
  b2gCreatedSchema,
  b2gDeleteSchema,
  b2gOkSchema,
  buildB2gClientsCrudOpenApi,
  createB2gPagedListResponseSchema,
} from '../openapi'

export const { metadata, GET, POST, PUT, DELETE } = makeCrudRoute({
  metadata: {
    GET: { requireAuth: true, requireFeatures: ['b2g_clients.buyers.view'] },
    POST: { requireAuth: true, requireFeatures: ['b2g_clients.buyers.manage'] },
    PUT: { requireAuth: true, requireFeatures: ['b2g_clients.buyers.manage'] },
    DELETE: { requireAuth: true, requireFeatures: ['b2g_clients.buyers.manage'] },
  },
  orm: {
    entity: Buyer,
    idField: 'id',
    orgField: 'organizationId',
    tenantField: 'tenantId',
    softDeleteField: 'deletedAt',
  },
  events: buyerCrudEvents,
  indexer: buyerCrudIndexer,
  list: {
    schema: buyerListSchema,
    entityId: BUYER_ENTITY_ID,
    fields: BUYER_LIST_FIELDS,
    sortFieldMap: buyerSortFieldMap,
    buildFilters: async (query: BuyerListQuery) => buildBuyerFilters(query),
    transformItem: (item: ListRow) => toBuyerListItem(item),
  },
  actions: {
    create: {
      commandId: 'b2g_clients.buyers.create',
      schema: z.object({}).passthrough(),
      mapInput: ({ parsed }) => parsed,
      response: ({ result }) => ({ id: String(result.id) }),
      status: 201,
    },
    update: {
      commandId: 'b2g_clients.buyers.update',
      schema: z.object({}).passthrough(),
      mapInput: ({ parsed }) => parsed,
      response: () => ({ ok: true }),
    },
    delete: {
      commandId: 'b2g_clients.buyers.delete',
      response: () => ({ ok: true }),
    },
  },
})

const buyerListItemSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  nip: z.string(),
  regon: z.string().nullable(),
  street: z.string().nullable(),
  postal_code: z.string().nullable(),
  city: z.string().nullable(),
  country_code: z.string(),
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
  resourceName: 'Buyer',
  pluralName: 'Buyers',
  querySchema: buyerListSchema,
  listResponseSchema: createB2gPagedListResponseSchema(buyerListItemSchema),
  create: {
    schema: buyerCreateSchema,
    responseSchema: b2gCreatedSchema,
    description: 'Creates a B2G buyer (Nabywca). NIP is checksum-validated and unique per organization (409 on duplicate).',
  },
  update: {
    schema: buyerUpdateSchema,
    responseSchema: b2gOkSchema,
    description: 'Updates a buyer. Send the optimistic-lock header to get a 409 on stale versions.',
  },
  del: {
    schema: b2gDeleteSchema,
    responseSchema: b2gOkSchema,
    description: 'Soft-deletes a buyer. Returns 409 while live recipients still reference it.',
  },
})
