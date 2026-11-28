import { beforeEach, describe, expect, it, jest } from '@jest/globals'

type Config = Record<string, any>
let captured: Config[] = []
jest.mock('@open-mercato/shared/lib/crud/factory', () => ({
  makeCrudRoute: (config: Config) => {
    captured.push(config)
    return { metadata: config.metadata, GET: 'GET', POST: 'POST', PUT: 'PUT', DELETE: 'DELETE' }
  },
}))
jest.mock('../commands/buyers', () => ({ BUYER_ENTITY_ID: 'b2g_clients:buyer', buyerCrudEvents: { e: 1 }, buyerCrudIndexer: { i: 1 } }))
jest.mock('../commands/recipients', () => ({ RECIPIENT_ENTITY_ID: 'b2g_clients:recipient', recipientCrudEvents: { e: 2 }, recipientCrudIndexer: { i: 2 } }))

const ID = '11111111-1111-4111-8111-111111111111'

function load(path: string) {
  captured = []
  let mod: Record<string, any> = {}
  jest.isolateModules(() => {
    mod = require(path)
  })
  return { mod, config: captured[0] }
}

describe.each([
  ['buyers', '../api/buyers/route', 'b2g_clients.buyers'],
  ['recipients', '../api/recipients/route', 'b2g_clients.recipients'],
])('%s CRUD route', (_name, path, featurePrefix) => {
  it('gates every method on auth and the right feature', () => {
    const { mod } = load(path)
    expect(mod.metadata.GET).toEqual({ requireAuth: true, requireFeatures: [`${featurePrefix}.view`] })
    for (const method of ['POST', 'PUT', 'DELETE']) {
      expect(mod.metadata[method]).toEqual({ requireAuth: true, requireFeatures: [`${featurePrefix}.manage`] })
    }
    expect(Object.keys(mod).sort()).toEqual(['DELETE', 'GET', 'POST', 'PUT', 'metadata', 'openApi'])
    expect(mod.openApi).toBeDefined()
  })

  it('scopes the ORM config and wires events/indexer', () => {
    const { config } = load(path)
    expect(config.orm).toMatchObject({ idField: 'id', orgField: 'organizationId', tenantField: 'tenantId', softDeleteField: 'deletedAt' })
    expect(config.events).toBeDefined()
    expect(config.indexer).toBeDefined()
  })

  it('maps action inputs and responses', () => {
    const { config } = load(path)
    const { create, update, delete: del } = config.actions
    expect(create.mapInput({ parsed: { a: 1 } })).toEqual({ a: 1 })
    expect(create.response({ result: { id: 7 } })).toEqual({ id: '7' })
    expect(create.status).toBe(201)
    expect(update.mapInput({ parsed: { b: 2 } })).toEqual({ b: 2 })
    expect(update.response()).toEqual({ ok: true })
    expect(del.response()).toEqual({ ok: true })
  })
})

describe('list wiring', () => {
  it('builds buyer filters and transforms rows', async () => {
    const { config } = load('../api/buyers/route')
    expect(await config.list.buildFilters({ isActive: 'true' })).toEqual({ is_active: true })
    expect(config.list.transformItem({ id: ID, name: 'N' })).toMatchObject({ id: ID, name: 'N' })
  })

  it('builds recipient filters and transforms rows', async () => {
    const { config } = load('../api/recipients/route')
    expect(await config.list.buildFilters({ kind: 'school' })).toEqual({ kind: 'school' })
    expect(config.list.transformItem({ id: ID, buyer_id: ID })).toMatchObject({ id: ID, buyer_id: ID })
  })
})

describe('recipient afterList buyer-name hook', () => {
  const find = jest.fn<(...args: any[]) => Promise<Array<{ id: string; name: string }>>>()
  const ctxFor = (extra: Record<string, unknown>) => ({
    container: { resolve: () => ({ find }) },
    ...extra,
  })

  beforeEach(() => {
  find.mockReset()
})

  it('ignores payloads without an items array', async () => {
    const { config } = load('../api/recipients/route')
    await config.hooks.afterList({}, ctxFor({}))
    await config.hooks.afterList(undefined, ctxFor({}))
    expect(find).not.toHaveBeenCalled()
  })

  it('looks buyers up inside the caller tenant and organizations', async () => {
    const { config } = load('../api/recipients/route')
    find.mockResolvedValue([{ id: ID, name: 'Gmina A' }])
    const payload = { items: [{ buyer_id: ID, buyer_name: null }] }
    await config.hooks.afterList(payload, ctxFor({ auth: { tenantId: 't' }, organizationIds: ['o1', 'o2'] }))
    expect(find.mock.calls[0][1]).toEqual({ id: { $in: [ID] }, tenantId: 't', organizationId: { $in: ['o1', 'o2'] } })
    expect(payload.items[0].buyer_name).toBe('Gmina A')
  })

  it('falls back to the selected org, then the auth org', async () => {
    const { config } = load('../api/recipients/route')
    find.mockResolvedValue([])
    await config.hooks.afterList({ items: [{ buyer_id: ID }] }, ctxFor({ auth: { tenantId: 't', orgId: 'auth-org' }, selectedOrganizationId: 'sel-org', organizationIds: [] }))
    expect(find.mock.calls[0][1].organizationId).toEqual({ $in: ['sel-org'] })
    await config.hooks.afterList({ items: [{ buyer_id: ID }] }, ctxFor({ auth: { tenantId: 't', orgId: 'auth-org' } }))
    expect(find.mock.calls[1][1].organizationId).toEqual({ $in: ['auth-org'] })
  })

  it('fails closed without tenant or organization', async () => {
    const { config } = load('../api/recipients/route')
    const payload = { items: [{ buyer_id: ID, buyer_name: 'keep' }] }
    await config.hooks.afterList(payload, ctxFor({ auth: {} }))
    await config.hooks.afterList(payload, ctxFor({ auth: { tenantId: 't' } }))
    expect(find).not.toHaveBeenCalled()
    expect(payload.items[0].buyer_name).toBeNull()
  })
})
