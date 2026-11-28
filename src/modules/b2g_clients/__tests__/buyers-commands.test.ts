import { beforeEach, describe, expect, it, jest } from '@jest/globals'

const handlers: Record<string, any> = {}
const redoConfigs: any[] = []
const emitSide = jest.fn<(...a: any[]) => Promise<void>>(async () => undefined)
const emitUndo = jest.fn<(...a: any[]) => Promise<void>>(async () => undefined)

jest.mock('@open-mercato/shared/lib/commands', () => ({
  registerCommand: (handler: { id: string }) => {
    handlers[handler.id] = handler
  },
}))
jest.mock('@open-mercato/shared/lib/commands/helpers', () => {
  const actual = jest.requireActual('@open-mercato/shared/lib/commands/helpers') as Record<string, unknown>
  return {
    ...actual,
    emitCrudSideEffects: (...a: any[]) => emitSide(...a),
    emitCrudUndoSideEffects: (...a: any[]) => emitUndo(...a),
  }
})
jest.mock('@open-mercato/shared/lib/commands/redo', () => ({
  makeCreateRedo: (config: any) => {
    redoConfigs.push(config)
    return 'redo-fn'
  },
}))
jest.mock('@open-mercato/shared/lib/i18n/server', () => ({
  resolveTranslations: async () => ({ translate: (_key: string, fallback: string) => fallback }),
}))

import { Buyer } from '../data/entities'
import {
  BUYER_ENTITY_ID,
  applyBuyerUpdate,
  buyerCrudEvents,
  buyerCrudIndexer,
  serializeBuyer,
} from '../commands/buyers'

const ID = '11111111-1111-4111-8111-111111111111'
const NIP = '5260250274'
const scope = { tenantId: 't-1', organizationId: 'o-1' }

function makeBuyer(overrides: Record<string, unknown> = {}): Buyer {
  return Object.assign(new Buyer(), {
    id: ID, name: 'Gmina', nip: NIP, regon: null, street: null, postalCode: null, city: null, countryCode: 'PL',
    email: null, phone: null, notes: null, isActive: true, tenantId: 't-1', organizationId: 'o-1', deletedAt: null,
  }, overrides)
}

function makeCtx(opts: { em?: Record<string, any>; de?: Record<string, any>; auth?: any; extra?: Record<string, unknown> } = {}) {
  const em = { findOne: jest.fn<(...a: any[]) => any>(), count: jest.fn<(...a: any[]) => any>(), persist: jest.fn<(...a: any[]) => any>(), ...opts.em }
  const de = { createOrmEntity: jest.fn<(...a: any[]) => any>(), updateOrmEntity: jest.fn<(...a: any[]) => any>(), deleteOrmEntity: jest.fn<(...a: any[]) => any>(), ...opts.de }
  const ctx = {
    auth: opts.auth ?? { tenantId: 't-1', orgId: 'o-1' },
    syncOrigin: 'origin',
    container: { resolve: (name: string) => (name === 'em' ? em : de) },
    ...opts.extra,
  }
  return { ctx, em, de }
}

beforeEach(() => {
  emitSide.mockClear()
  emitUndo.mockClear()
})

describe('event and indexer payload builders', () => {
  const ctxFor = (entity: unknown, syncOrigin?: string) =>
    ({ identifiers: { id: ID, tenantId: 't-1', organizationId: 'o-1' }, entity, syncOrigin }) as any

  it('builds event payloads with and without entity data / syncOrigin', () => {
    expect(buyerCrudEvents.buildPayload!(ctxFor(makeBuyer()))).toEqual({ id: ID, tenantId: 't-1', organizationId: 'o-1', nip: NIP, isActive: true })
    expect(buyerCrudEvents.buildPayload!(ctxFor(undefined, 'sync'))).toEqual({ id: ID, tenantId: 't-1', organizationId: 'o-1', nip: null, isActive: null, syncOrigin: 'sync' })
  })

  it('builds indexer payloads', () => {
    const expected = { entityType: BUYER_ENTITY_ID, recordId: ID, tenantId: 't-1', organizationId: 'o-1' }
    expect(buyerCrudIndexer.buildUpsertPayload!(ctxFor(makeBuyer()))).toEqual(expected)
    expect(buyerCrudIndexer.buildDeletePayload!(ctxFor(makeBuyer()))).toEqual(expected)
  })
})

describe('serializeBuyer / applyBuyerUpdate', () => {
  it('serializes defaults for missing optional fields', () => {
    const buyer = makeBuyer({ countryCode: undefined, isActive: undefined, tenantId: undefined, organizationId: undefined, regon: undefined })
    expect(serializeBuyer(buyer)).toMatchObject({ regon: null, country_code: 'PL', is_active: false, tenantId: null, organizationId: null })
    expect(serializeBuyer(makeBuyer({ regon: '1', street: 's', postalCode: '00-001', city: 'c', email: 'e', phone: 'p', notes: 'n' }))).toMatchObject({
      regon: '1', street: 's', postal_code: '00-001', city: 'c', email: 'e', phone: 'p', notes: 'n', tenantId: 't-1', organizationId: 'o-1',
    })
  })

  it('applies only provided keys', () => {
    const buyer = makeBuyer()
    applyBuyerUpdate(buyer, { id: ID })
    expect(buyer.name).toBe('Gmina')
    applyBuyerUpdate(buyer, {
      id: ID, name: 'N', nip: '1', regon: 'r', street: 's', postal_code: 'p', city: 'c', email: 'e', phone: 'ph', notes: 'no', is_active: false,
    } as any)
    expect(buyer).toMatchObject({ name: 'N', nip: '1', regon: 'r', street: 's', postalCode: 'p', city: 'c', email: 'e', phone: 'ph', notes: 'no', isActive: false })
  })
})

describe('create command', () => {
  const cmd = () => handlers['b2g_clients.buyers.create']

  it('creates a scoped buyer and emits side effects', async () => {
    const { ctx, em, de } = makeCtx()
    em.findOne.mockResolvedValue(null)
    const created = makeBuyer()
    de.createOrmEntity.mockResolvedValue(created)
    const result = await cmd().execute({ name: 'Gmina', nip: NIP, id: ID, is_active: false, regon: '123456785' }, ctx)
    expect(result).toBe(created)
    expect(de.createOrmEntity.mock.calls[0][0].data).toMatchObject({ id: ID, nip: NIP, isActive: false, regon: '123456785', ...scope })
    expect(emitSide).toHaveBeenCalledWith(expect.objectContaining({ action: 'created', syncOrigin: 'origin' }))
  })

  it('defaults optional fields and omits the id when not supplied', async () => {
    const { ctx, em, de } = makeCtx()
    em.findOne.mockResolvedValue(null)
    de.createOrmEntity.mockResolvedValue(makeBuyer())
    await cmd().execute({ name: 'Gmina', nip: NIP }, ctx)
    const data = de.createOrmEntity.mock.calls[0][0].data
    expect(data).not.toHaveProperty('id')
    expect(data).toMatchObject({ regon: null, street: null, postalCode: null, city: null, email: null, phone: null, notes: null, isActive: true })
  })

  it('rejects a duplicate NIP with 409 and never writes', async () => {
    const { ctx, em, de } = makeCtx()
    em.findOne.mockResolvedValue(makeBuyer())
    await expect(cmd().execute({ name: 'G', nip: NIP }, ctx)).rejects.toMatchObject({ status: 409 })
    expect(de.createOrmEntity).not.toHaveBeenCalled()
  })

  it('maps a unique-violation race to 409 and rethrows other errors', async () => {
    const { ctx, em, de } = makeCtx()
    em.findOne.mockResolvedValue(null)
    de.createOrmEntity.mockRejectedValueOnce({ code: '23505', constraint: 'b2g_clients_buyers_nip_scope_unique' })
    await expect(cmd().execute({ name: 'G', nip: NIP }, ctx)).rejects.toMatchObject({ status: 409 })
    const boom = new Error('boom')
    de.createOrmEntity.mockRejectedValueOnce(boom)
    await expect(cmd().execute({ name: 'G', nip: NIP }, ctx)).rejects.toBe(boom)
  })

  it('fails closed without scope', async () => {
    const { ctx } = makeCtx({ auth: {} })
    await expect(cmd().execute({ name: 'G', nip: NIP }, ctx)).rejects.toMatchObject({ status: 400 })
  })

  it('captures and logs the created buyer', async () => {
    const buyer = makeBuyer()
    expect(cmd().captureAfter({}, buyer)).toMatchObject({ id: ID })
    expect(await cmd().buildLog({ result: buyer })).toMatchObject({ resourceKind: 'b2g_clients.buyer', resourceId: ID, tenantId: 't-1', organizationId: 'o-1' })
    const bare = makeBuyer({ tenantId: undefined, organizationId: undefined })
    expect(await cmd().buildLog({ result: bare })).toMatchObject({ tenantId: null, organizationId: null })
  })

  it('undoes by soft-deleting, unless live recipients exist', async () => {
    const { ctx, em, de } = makeCtx()
    em.count.mockResolvedValueOnce(0)
    de.deleteOrmEntity.mockResolvedValue(makeBuyer())
    await cmd().undo({ logEntry: { snapshotAfter: serializeBuyer(makeBuyer()) }, ctx })
    expect(de.deleteOrmEntity).toHaveBeenCalledWith(expect.objectContaining({ soft: true, softDeleteField: 'deletedAt' }))
    expect(emitUndo).toHaveBeenCalledWith(expect.objectContaining({ action: 'deleted' }))
    em.count.mockResolvedValueOnce(2)
    await expect(cmd().undo({ logEntry: { snapshotAfter: serializeBuyer(makeBuyer()) }, ctx })).rejects.toMatchObject({ status: 409 })
  })

  it('undo uses resourceId when no snapshot, and fails without any id', async () => {
    const { ctx, em, de } = makeCtx()
    em.count.mockResolvedValue(0)
    de.deleteOrmEntity.mockResolvedValue(makeBuyer())
    await cmd().undo({ logEntry: { resourceId: ID }, ctx })
    expect(de.deleteOrmEntity.mock.calls[0][0].where.id).toBe(ID)
    await expect(cmd().undo({ logEntry: {}, ctx })).rejects.toThrow('Missing buyer id')
  })

  it('configures redo from snapshots', () => {
    expect(cmd().redo).toBe('redo-fn')
    const config = redoConfigs[0]
    const snapshot = serializeBuyer(makeBuyer())
    expect(config.getSnapshotId(snapshot)).toBe(ID)
    expect(config.seedFromSnapshot(snapshot)).toMatchObject({ id: ID, nip: NIP, isActive: true, tenantId: 't-1' })
    const entity = makeBuyer()
    expect(config.buildResult(entity)).toBe(entity)
  })
})

describe('update command', () => {
  const cmd = () => handlers['b2g_clients.buyers.update']

  it('prepares a before snapshot or 404s', async () => {
    const { ctx, em } = makeCtx()
    em.findOne.mockResolvedValueOnce(makeBuyer())
    expect((await cmd().prepare({ id: ID }, ctx)).before).toMatchObject({ id: ID })
    em.findOne.mockResolvedValueOnce(null)
    await expect(cmd().prepare({ id: ID }, ctx)).rejects.toMatchObject({ status: 404 })
  })

  it('updates, checking NIP availability only when the NIP changes', async () => {
    const { ctx, em, de } = makeCtx()
    em.findOne.mockResolvedValue(null)
    const updated = makeBuyer({ name: 'New' })
    de.updateOrmEntity.mockImplementation(async ({ apply }: any) => {
      apply(updated)
      return updated
    })
    expect(await cmd().execute({ id: ID, name: 'New' }, ctx)).toBe(updated)
    expect(em.findOne).not.toHaveBeenCalled()
    await cmd().execute({ id: ID, nip: NIP }, ctx)
    expect(em.findOne).toHaveBeenCalledWith(Buyer, expect.objectContaining({ id: { $ne: ID } }))
    expect(emitSide).toHaveBeenCalledWith(expect.objectContaining({ action: 'updated' }))
  })

  it('404s when the row is gone, 409s on NIP clash, rethrows other errors', async () => {
    const { ctx, em, de } = makeCtx()
    de.updateOrmEntity.mockResolvedValueOnce(null)
    await expect(cmd().execute({ id: ID, name: 'X' }, ctx)).rejects.toMatchObject({ status: 404 })
    em.findOne.mockResolvedValueOnce(makeBuyer({ id: 'other' }))
    await expect(cmd().execute({ id: ID, nip: NIP }, ctx)).rejects.toMatchObject({ status: 409 })
    const boom = new Error('boom')
    de.updateOrmEntity.mockRejectedValueOnce(boom)
    await expect(cmd().execute({ id: ID, name: 'X' }, ctx)).rejects.toBe(boom)
    de.updateOrmEntity.mockRejectedValueOnce({ code: '23505', constraint: 'b2g_clients_buyers_nip_scope_unique' })
    await expect(cmd().execute({ id: ID, name: 'X' }, ctx)).rejects.toMatchObject({ status: 409 })
  })

  it('captures and logs changes with and without a before snapshot', async () => {
    const after = makeBuyer({ name: 'After' })
    expect(cmd().captureAfter({}, after)).toMatchObject({ name: 'After' })
    const withBefore = await cmd().buildLog({ result: after, snapshots: { before: serializeBuyer(makeBuyer()) } })
    expect(withBefore.changes).toHaveProperty('name')
    expect(withBefore.snapshotBefore).toMatchObject({ name: 'Gmina' })
    const noBefore = await cmd().buildLog({ result: makeBuyer({ tenantId: undefined, organizationId: undefined }), snapshots: {} })
    expect(noBefore.snapshotBefore).toBeNull()
    expect(noBefore.tenantId).toBeNull()
  })

  it('undoes by restoring the before snapshot', async () => {
    const { ctx, de } = makeCtx()
    const entity = makeBuyer({ name: 'Changed' })
    de.updateOrmEntity.mockImplementation(async ({ apply }: any) => {
      apply(entity)
      return entity
    })
    await cmd().undo({ logEntry: { snapshotBefore: serializeBuyer(makeBuyer()) }, ctx })
    expect(entity.name).toBe('Gmina')
    expect(emitUndo).toHaveBeenCalledWith(expect.objectContaining({ action: 'updated' }))
    await expect(cmd().undo({ logEntry: {}, ctx })).rejects.toThrow('Missing previous buyer snapshot')
  })
})

describe('delete command', () => {
  const cmd = () => handlers['b2g_clients.buyers.delete']
  const input = { body: { id: ID } }

  it('prepares a snapshot, or an empty one for unknown ids', async () => {
    const { ctx, em } = makeCtx()
    em.findOne.mockResolvedValueOnce(makeBuyer())
    expect((await cmd().prepare(input, ctx)).before).toMatchObject({ id: ID })
    em.findOne.mockResolvedValueOnce(null)
    expect(await cmd().prepare(input, ctx)).toEqual({})
  })

  it('soft-deletes a buyer without recipients', async () => {
    const { ctx, em, de } = makeCtx()
    em.count.mockResolvedValue(0)
    const removed = makeBuyer()
    de.deleteOrmEntity.mockResolvedValue(removed)
    expect(await cmd().execute(input, ctx)).toBe(removed)
    expect(emitSide).toHaveBeenCalledWith(expect.objectContaining({ action: 'deleted' }))
  })

  it('409s while recipients exist and 404s for unknown buyers', async () => {
    const { ctx, em, de } = makeCtx()
    em.count.mockResolvedValueOnce(3)
    await expect(cmd().execute(input, ctx)).rejects.toMatchObject({ status: 409 })
    em.count.mockResolvedValueOnce(0)
    de.deleteOrmEntity.mockResolvedValueOnce(null)
    await expect(cmd().execute(input, ctx)).rejects.toMatchObject({ status: 404 })
  })

  it('logs with and without a before snapshot', async () => {
    const withBefore = await cmd().buildLog({ snapshots: { before: serializeBuyer(makeBuyer()) }, input })
    expect(withBefore).toMatchObject({ resourceId: ID, tenantId: 't-1', organizationId: 'o-1' })
    const without = await cmd().buildLog({ snapshots: {}, input })
    expect(without).toMatchObject({ tenantId: null, organizationId: null, snapshotBefore: null })
  })

  it('undo restores a soft-deleted row in place', async () => {
    const { ctx, em } = makeCtx()
    const existing = makeBuyer({ deletedAt: new Date(), name: 'Old' })
    em.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce(existing)
    em.persist.mockReturnValue({ flush: async () => undefined })
    await cmd().undo({ logEntry: { snapshotBefore: serializeBuyer(makeBuyer()) }, ctx })
    expect(existing.deletedAt).toBeNull()
    expect(existing.name).toBe('Gmina')
    expect(emitUndo).toHaveBeenCalledWith(expect.objectContaining({ action: 'updated' }))
  })

  it('undo re-creates a hard-removed row and 409s when the NIP was taken', async () => {
    const { ctx, em, de } = makeCtx()
    em.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce(null)
    de.createOrmEntity.mockResolvedValue(makeBuyer())
    await cmd().undo({ logEntry: { snapshotBefore: serializeBuyer(makeBuyer()) }, ctx })
    expect(de.createOrmEntity.mock.calls[0][0].data).toMatchObject({ id: ID, ...scope })
    em.findOne.mockResolvedValueOnce(makeBuyer({ id: 'other' }))
    await expect(cmd().undo({ logEntry: { snapshotBefore: serializeBuyer(makeBuyer()) }, ctx })).rejects.toMatchObject({ status: 409 })
    await expect(cmd().undo({ logEntry: {}, ctx })).rejects.toThrow('Missing buyer snapshot')
  })
})
