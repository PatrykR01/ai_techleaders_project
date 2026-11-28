import { beforeEach, describe, expect, it, jest } from '@jest/globals'

let captured: Record<string, any>[] = []
jest.mock('@open-mercato/shared/lib/crud/factory', () => ({
  makeCrudRoute: (config: Record<string, any>) => {
    captured.push(config)
    return { metadata: config.metadata, GET: 'GET', POST: 'POST', PUT: 'PUT', DELETE: 'DELETE' }
  },
}))
jest.mock('../commands/experts', () => ({ EXPERT_ENTITY_ID: 'experts:expert', expertCrudEvents: { e: 1 }, expertCrudIndexer: { i: 1 } }))

const ID = '11111111-1111-4111-8111-111111111111'

function load() {
  captured = []
  let mod: Record<string, any> = {}
  jest.isolateModules(() => {
    mod = require('../api/experts/route')
  })
  return { mod, config: captured[0] }
}

describe('experts CRUD route', () => {
  it('gates methods on features and scopes the ORM config', () => {
    const { mod, config } = load()
    expect(mod.metadata.GET).toEqual({ requireAuth: true, requireFeatures: ['experts.profiles.view'] })
    for (const method of ['POST', 'PUT', 'DELETE']) {
      expect(mod.metadata[method]).toEqual({ requireAuth: true, requireFeatures: ['experts.profiles.manage'] })
    }
    expect(mod.openApi).toBeDefined()
    expect(config.orm).toMatchObject({ orgField: 'organizationId', tenantField: 'tenantId', softDeleteField: 'deletedAt' })
  })

  it('maps actions', () => {
    const { config } = load()
    const { create, update, delete: del } = config.actions
    expect(create.mapInput({ parsed: { a: 1 } })).toEqual({ a: 1 })
    expect(create.response({ result: { id: 3 } })).toEqual({ id: '3' })
    expect(create.status).toBe(201)
    expect(update.mapInput({ parsed: { b: 2 } })).toEqual({ b: 2 })
    expect(update.response()).toEqual({ ok: true })
    expect(del.response()).toEqual({ ok: true })
  })

  it('transforms list rows', () => {
    const { config } = load()
    expect(config.list.transformItem({ id: ID, display_name: 'Jan' })).toMatchObject({ id: ID, display_name: 'Jan' })
  })
})

describe('specialization lookups', () => {
  const find = jest.fn<(...a: any[]) => Promise<Array<{ expertId: string; code: string }>>>()
  const ctxFor = (extra: Record<string, unknown>) => ({ container: { resolve: () => ({ find }) }, ...extra })
  beforeEach(() => {
  find.mockReset()
})

  it('skips the lookup without a specialization filter', async () => {
    const { config } = load()
    expect(await config.list.buildFilters({ isActive: 'true' }, ctxFor({}))).toEqual({ is_active: true })
    expect(find).not.toHaveBeenCalled()
  })

  it('filters by the ids carrying the specialization, scoped to the caller', async () => {
    const { config } = load()
    find.mockResolvedValue([{ expertId: ID, code: 'kpa' }, { expertId: ID, code: 'kpa' }])
    const filters = await config.list.buildFilters({ specialization: 'kpa' }, ctxFor({ auth: { tenantId: 't' }, organizationIds: ['o1'] }))
    expect(filters).toEqual({ id: { $in: [ID] } })
    expect(find.mock.calls[0][1]).toEqual({ code: 'kpa', tenantId: 't', organizationId: { $in: ['o1'] } })
  })

  it('falls back to the selected then auth organization', async () => {
    const { config } = load()
    find.mockResolvedValue([])
    await config.list.buildFilters({ specialization: 'kpa' }, ctxFor({ auth: { tenantId: 't', orgId: 'a' }, selectedOrganizationId: 's', organizationIds: [] }))
    expect(find.mock.calls[0][1].organizationId).toEqual({ $in: ['s'] })
    await config.list.buildFilters({ specialization: 'kpa' }, ctxFor({ auth: { tenantId: 't', orgId: 'a' } }))
    expect(find.mock.calls[1][1].organizationId).toEqual({ $in: ['a'] })
  })

  it('fails closed with no tenant or organization (matches nothing)', async () => {
    const { config } = load()
    const noTenant = await config.list.buildFilters({ specialization: 'kpa' }, ctxFor({ auth: {}, organizationIds: ['o1'] }))
    const noOrg = await config.list.buildFilters({ specialization: 'kpa' }, ctxFor({ auth: { tenantId: 't' } }))
    expect(noTenant.id.$in).toEqual(['00000000-0000-0000-0000-000000000000'])
    expect(noOrg.id.$in).toEqual(['00000000-0000-0000-0000-000000000000'])
    expect(find).not.toHaveBeenCalled()
  })

  it('attaches specializations after listing', async () => {
    const { config } = load()
    find.mockResolvedValue([{ expertId: ID, code: 'kpa' }])
    const payload = { items: [{ id: ID, specializations: [] as string[] }] }
    await config.hooks.afterList(payload, ctxFor({ auth: { tenantId: 't', orgId: 'o' } }))
    expect(payload.items[0].specializations).toEqual(['kpa'])
    await config.hooks.afterList({}, ctxFor({}))
    await config.hooks.afterList(undefined, ctxFor({}))
  })
})
