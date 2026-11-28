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

import { Buyer, Recipient } from '../data/entities'
import {
  RECIPIENT_ENTITY_ID,
  applyRecipientUpdate,
  recipientCrudEvents,
  recipientCrudIndexer,
  serializeRecipient,
} from '../commands/recipients'

const ID = '11111111-1111-4111-8111-111111111111'
const BUYER_ID = '22222222-2222-4222-8222-222222222222'
const scope = { tenantId: 't-1', organizationId: 'o-1' }

function makeRecipient(overrides: Record<string, unknown> = {}): Recipient {
  return Object.assign(new Recipient(), {
    id: ID, buyerId: BUYER_ID, name: 'Urząd', kind: 'office', regon: null, street: null, postalCode: null, city: null,
    email: null, phone: null, notes: null, isActive: true, tenantId: 't-1', organizationId: 'o-1', deletedAt: null,
  }, overrides)
}
const makeBuyer = (overrides: Record<string, unknown> = {}) =>
  Object.assign(new Buyer(), { id: BUYER_ID, isActive: true }, overrides)

function makeCtx(opts: { em?: Record<string, any>; de?: Record<string, any>; auth?: any } = {}) {
  const em = { findOne: jest.fn<(...a: any[]) => any>(), count: jest.fn<(...a: any[]) => any>(), persist: jest.fn<(...a: any[]) => any>(), ...opts.em }
  const de = { createOrmEntity: jest.fn<(...a: any[]) => any>(), updateOrmEntity: jest.fn<(...a: any[]) => any>(), deleteOrmEntity: jest.fn<(...a: any[]) => any>(), ...opts.de }
  const ctx = {
    auth: opts.auth ?? { tenantId: 't-1', orgId: 'o-1' },
    syncOrigin: 'origin',
    container: { resolve: (name: string) => (name === 'em' ? em : de) },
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
    expect(recipientCrudEvents.buildPayload!(ctxFor(makeRecipient()))).toEqual({
      id: ID, tenantId: 't-1', organizationId: 'o-1', buyerId: BUYER_ID, kind: 'office', isActive: true,
    })
    expect(recipientCrudEvents.buildPayload!(ctxFor(undefined, 'sync'))).toEqual({
      id: ID, tenantId: 't-1', organizationId: 'o-1', buyerId: null, kind: null, isActive: null, syncOrigin: 'sync',
    })
  })

  it('builds indexer payloads', () => {
    const expected = { entityType: RECIPIENT_ENTITY_ID, recordId: ID, tenantId: 't-1', organizationId: 'o-1' }
    expect(recipientCrudIndexer.buildUpsertPayload!(ctxFor(makeRecipient()))).toEqual(expected)
    expect(recipientCrudIndexer.buildDeletePayload!(ctxFor(makeRecipient()))).toEqual(expected)
  })
})

describe('serializeRecipient / applyRecipientUpdate', () => {
  it('serializes defaults and populated optionals', () => {
    expect(serializeRecipient(makeRecipient({ isActive: undefined, tenantId: undefined, organizationId: undefined }))).toMatchObject({
      regon: null, is_active: false, tenantId: null, organizationId: null,
    })
    expect(serializeRecipient(makeRecipient({ regon: '1', street: 's', postalCode: 'p', city: 'c', email: 'e', phone: 'ph', notes: 'n' }))).toMatchObject({
      regon: '1', street: 's', postal_code: 'p', city: 'c', email: 'e', phone: 'ph', notes: 'n', buyer_id: BUYER_ID,
    })
  })

  it('applies only provided keys', () => {
    const recipient = makeRecipient()
    applyRecipientUpdate(recipient, { id: ID })
    expect(recipient.name).toBe('Urząd')
    applyRecipientUpdate(recipient, {
      id: ID, buyer_id: 'b2', name: 'N', kind: 'school', regon: 'r', street: 's', postal_code: 'p', city: 'c', email: 'e', phone: 'ph', notes: 'no', is_active: false,
    } as any)
    expect(recipient).toMatchObject({ buyerId: 'b2', name: 'N', kind: 'school', regon: 'r', street: 's', postalCode: 'p', city: 'c', email: 'e', phone: 'ph', notes: 'no', isActive: false })
  })
})

describe('create command', () => {
  const cmd = () => handlers['b2g_clients.recipients.create']

  it('creates a scoped recipient under an active buyer', async () => {
    const { ctx, em, de } = makeCtx()
    em.findOne.mockResolvedValue(makeBuyer())
    de.createOrmEntity.mockResolvedValue(makeRecipient())
    await cmd().execute({ buyer_id: BUYER_ID, name: 'Urząd', id: ID, is_active: false }, ctx)
    expect(de.createOrmEntity.mock.calls[0][0].data).toMatchObject({ id: ID, buyerId: BUYER_ID, kind: 'office', isActive: false, ...scope })
    expect(emitSide).toHaveBeenCalledWith(expect.objectContaining({ action: 'created' }))
  })

  it('defaults optional fields and omits the id', async () => {
    const { ctx, em, de } = makeCtx()
    em.findOne.mockResolvedValue(makeBuyer())
    de.createOrmEntity.mockResolvedValue(makeRecipient())
    await cmd().execute({ buyer_id: BUYER_ID, name: 'Urząd' }, ctx)
    const data = de.createOrmEntity.mock.calls[0][0].data
    expect(data).not.toHaveProperty('id')
    expect(data).toMatchObject({ regon: null, street: null, postalCode: null, city: null, email: null, phone: null, notes: null, isActive: true })
  })

  it('rejects a missing or inactive buyer with 400 and never writes', async () => {
    const { ctx, em, de } = makeCtx()
    em.findOne.mockResolvedValueOnce(null)
    await expect(cmd().execute({ buyer_id: BUYER_ID, name: 'U' }, ctx)).rejects.toMatchObject({ status: 400 })
    em.findOne.mockResolvedValueOnce(makeBuyer({ isActive: false }))
    await expect(cmd().execute({ buyer_id: BUYER_ID, name: 'U' }, ctx)).rejects.toMatchObject({ status: 400 })
    expect(de.createOrmEntity).not.toHaveBeenCalled()
  })

  it('captures and logs the created recipient', async () => {
    const recipient = makeRecipient()
    expect(cmd().captureAfter({}, recipient)).toMatchObject({ id: ID })
    expect(await cmd().buildLog({ result: recipient })).toMatchObject({ resourceKind: 'b2g_clients.recipient', resourceId: ID, tenantId: 't-1' })
    expect(await cmd().buildLog({ result: makeRecipient({ tenantId: undefined, organizationId: undefined }) })).toMatchObject({ tenantId: null, organizationId: null })
  })

  it('undoes by soft-deleting', async () => {
    const { ctx, de } = makeCtx()
    de.deleteOrmEntity.mockResolvedValue(makeRecipient())
    await cmd().undo({ logEntry: { snapshotAfter: serializeRecipient(makeRecipient()) }, ctx })
    expect(de.deleteOrmEntity).toHaveBeenCalledWith(expect.objectContaining({ soft: true }))
    await cmd().undo({ logEntry: { resourceId: ID }, ctx })
    expect(de.deleteOrmEntity.mock.calls[1][0].where.id).toBe(ID)
    expect(emitUndo).toHaveBeenCalledWith(expect.objectContaining({ action: 'deleted' }))
    await expect(cmd().undo({ logEntry: {}, ctx })).rejects.toThrow('Missing recipient id')
  })

  it('configures redo from snapshots', () => {
    expect(cmd().redo).toBe('redo-fn')
    const config = redoConfigs[0]
    const snapshot = serializeRecipient(makeRecipient())
    expect(config.getSnapshotId(snapshot)).toBe(ID)
    expect(config.seedFromSnapshot(snapshot)).toMatchObject({ id: ID, buyerId: BUYER_ID, tenantId: 't-1' })
    const entity = makeRecipient()
    expect(config.buildResult(entity)).toBe(entity)
  })
})

describe('update command', () => {
  const cmd = () => handlers['b2g_clients.recipients.update']

  it('prepares a before snapshot or 404s', async () => {
    const { ctx, em } = makeCtx()
    em.findOne.mockResolvedValueOnce(makeRecipient())
    expect((await cmd().prepare({ id: ID }, ctx)).before).toMatchObject({ id: ID })
    em.findOne.mockResolvedValueOnce(null)
    await expect(cmd().prepare({ id: ID }, ctx)).rejects.toMatchObject({ status: 404 })
  })

  it('updates without touching buyers when buyer_id is absent', async () => {
    const { ctx, em, de } = makeCtx()
    const updated = makeRecipient({ name: 'New' })
    de.updateOrmEntity.mockImplementation(async ({ apply }: any) => {
      apply(updated)
      return updated
    })
    expect(await cmd().execute({ id: ID, name: 'New' }, ctx)).toBe(updated)
    expect(em.findOne).not.toHaveBeenCalled()
    expect(emitSide).toHaveBeenCalledWith(expect.objectContaining({ action: 'updated' }))
  })

  it('validates the new buyer only when it changes', async () => {
    const { ctx, em, de } = makeCtx()
    de.updateOrmEntity.mockResolvedValue(makeRecipient())
    em.findOne.mockResolvedValueOnce(makeRecipient())
    await cmd().execute({ id: ID, buyer_id: BUYER_ID }, ctx)
    expect(em.findOne).toHaveBeenCalledTimes(1)
    em.findOne.mockReset()
    em.findOne.mockResolvedValueOnce(makeRecipient()).mockResolvedValueOnce(makeBuyer())
    await cmd().execute({ id: ID, buyer_id: '33333333-3333-4333-8333-333333333333' }, ctx)
    expect(em.findOne).toHaveBeenCalledTimes(2)
  })

  it('404s for an unknown recipient or a vanished row', async () => {
    const { ctx, em, de } = makeCtx()
    em.findOne.mockResolvedValueOnce(null)
    await expect(cmd().execute({ id: ID, buyer_id: BUYER_ID }, ctx)).rejects.toMatchObject({ status: 404 })
    de.updateOrmEntity.mockResolvedValueOnce(null)
    await expect(cmd().execute({ id: ID, name: 'X' }, ctx)).rejects.toMatchObject({ status: 404 })
  })

  it('captures and logs changes with and without a before snapshot', async () => {
    const after = makeRecipient({ name: 'After' })
    expect(cmd().captureAfter({}, after)).toMatchObject({ name: 'After' })
    const withBefore = await cmd().buildLog({ result: after, snapshots: { before: serializeRecipient(makeRecipient()) } })
    expect(withBefore.changes).toHaveProperty('name')
    const noBefore = await cmd().buildLog({ result: makeRecipient({ tenantId: undefined, organizationId: undefined }), snapshots: {} })
    expect(noBefore.snapshotBefore).toBeNull()
    expect(noBefore.tenantId).toBeNull()
  })

  it('undoes by restoring the before snapshot', async () => {
    const { ctx, de } = makeCtx()
    const entity = makeRecipient({ name: 'Changed' })
    de.updateOrmEntity.mockImplementation(async ({ apply }: any) => {
      apply(entity)
      return entity
    })
    await cmd().undo({ logEntry: { snapshotBefore: serializeRecipient(makeRecipient()) }, ctx })
    expect(entity.name).toBe('Urząd')
    await expect(cmd().undo({ logEntry: {}, ctx })).rejects.toThrow('Missing previous recipient snapshot')
  })
})

describe('delete command', () => {
  const cmd = () => handlers['b2g_clients.recipients.delete']
  const input = { body: { id: ID } }

  it('prepares a snapshot, or an empty one for unknown ids', async () => {
    const { ctx, em } = makeCtx()
    em.findOne.mockResolvedValueOnce(makeRecipient())
    expect((await cmd().prepare(input, ctx)).before).toMatchObject({ id: ID })
    em.findOne.mockResolvedValueOnce(null)
    expect(await cmd().prepare(input, ctx)).toEqual({})
  })

  it('soft-deletes, or 404s for unknown recipients', async () => {
    const { ctx, de } = makeCtx()
    const removed = makeRecipient()
    de.deleteOrmEntity.mockResolvedValueOnce(removed)
    expect(await cmd().execute(input, ctx)).toBe(removed)
    expect(emitSide).toHaveBeenCalledWith(expect.objectContaining({ action: 'deleted' }))
    de.deleteOrmEntity.mockResolvedValueOnce(null)
    await expect(cmd().execute(input, ctx)).rejects.toMatchObject({ status: 404 })
  })

  it('logs with and without a before snapshot', async () => {
    expect(await cmd().buildLog({ snapshots: { before: serializeRecipient(makeRecipient()) }, input })).toMatchObject({ resourceId: ID, tenantId: 't-1' })
    expect(await cmd().buildLog({ snapshots: {}, input })).toMatchObject({ tenantId: null, organizationId: null, snapshotBefore: null })
  })

  it('undo restores a soft-deleted row in place', async () => {
    const { ctx, em } = makeCtx()
    const existing = makeRecipient({ deletedAt: new Date(), name: 'Old' })
    em.findOne.mockResolvedValueOnce(makeBuyer()).mockResolvedValueOnce(existing)
    em.persist.mockReturnValue({ flush: async () => undefined })
    await cmd().undo({ logEntry: { snapshotBefore: serializeRecipient(makeRecipient()) }, ctx })
    expect(existing.deletedAt).toBeNull()
    expect(existing.name).toBe('Urząd')
    expect(emitUndo).toHaveBeenCalledWith(expect.objectContaining({ action: 'updated' }))
  })

  it('undo re-creates a hard-removed row, refuses orphans, and needs a snapshot', async () => {
    const { ctx, em, de } = makeCtx()
    em.findOne.mockResolvedValueOnce(makeBuyer()).mockResolvedValueOnce(null)
    de.createOrmEntity.mockResolvedValue(makeRecipient())
    await cmd().undo({ logEntry: { snapshotBefore: serializeRecipient(makeRecipient()) }, ctx })
    expect(de.createOrmEntity.mock.calls[0][0].data).toMatchObject({ id: ID, ...scope })
    em.findOne.mockResolvedValueOnce(null)
    await expect(cmd().undo({ logEntry: { snapshotBefore: serializeRecipient(makeRecipient()) }, ctx })).rejects.toMatchObject({ status: 400 })
    await expect(cmd().undo({ logEntry: {}, ctx })).rejects.toThrow('Missing recipient snapshot')
  })
})
