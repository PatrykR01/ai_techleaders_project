import { beforeEach, describe, expect, it, jest } from '@jest/globals'

const handlers: Record<string, any> = {}
const emitSide = jest.fn<(...a: any[]) => Promise<void>>(async () => undefined)
const emitUndo = jest.fn<(...a: any[]) => Promise<void>>(async () => undefined)
const findOne = jest.fn<(...a: any[]) => Promise<any>>()
let flushOptions: any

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
jest.mock('@open-mercato/shared/lib/commands/flush', () => ({
  withAtomicFlush: async (_em: unknown, steps: Array<() => unknown>, options: unknown) => {
    flushOptions = options
    for (const step of steps) await step()
  },
}))
jest.mock('@open-mercato/shared/lib/encryption/find', () => ({ findOneWithDecryption: (...a: any[]) => findOne(...a) }))
jest.mock('@open-mercato/shared/lib/i18n/server', () => ({
  resolveTranslations: async () => ({ translate: (_key: string, fallback: string) => fallback }),
}))

import { Expert, ExpertSpecialization } from '../data/entities'
import {
  EXPERT_ENTITY_ID,
  applyExpertUpdate,
  expertCrudEvents,
  expertCrudIndexer,
  serializeExpert,
} from '../commands/experts'

const ID = '11111111-1111-4111-8111-111111111111'
const scope = { tenantId: 't-1', organizationId: 'o-1' }

const makeExpert = (overrides: Record<string, unknown> = {}) =>
  Object.assign(new Expert(), {
    id: ID, displayName: 'Jan', academicTitle: null, email: null, phone: null, bio: null, isActive: true,
    tenantId: 't-1', organizationId: 'o-1', deletedAt: null,
  }, overrides)

function makeCtx(opts: { auth?: any } = {}) {
  const forked: Record<string, any> = {
    find: jest.fn<(...a: any[]) => any>(async () => []),
    remove: jest.fn<(...a: any[]) => any>(),
    persist: jest.fn<(...a: any[]) => any>(),
    create: jest.fn<(...a: any[]) => any>((_entity: unknown, data: any) => Object.assign(new (_entity as any)(), data)),
  }
  const em: Record<string, any> = { ...forked, fork: () => forked }
  const de = { deleteOrmEntity: jest.fn<(...a: any[]) => any>() }
  const ctx = {
    auth: opts.auth ?? { tenantId: 't-1', orgId: 'o-1' },
    syncOrigin: 'origin',
    container: { resolve: (name: string) => (name === 'em' ? em : de) },
  }
  return { ctx, em, forked, de }
}

beforeEach(() => {
  emitSide.mockClear()
  emitUndo.mockClear()
  findOne.mockReset()
})

describe('payload builders', () => {
  const ctxFor = (entity: unknown, syncOrigin?: string) =>
    ({ identifiers: { id: ID, tenantId: 't-1', organizationId: 'o-1' }, entity, syncOrigin }) as any

  it('keeps PII out of event payloads', () => {
    expect(expertCrudEvents.buildPayload!(ctxFor(makeExpert({ email: 'a@b.pl' })))).toEqual({ id: ID, tenantId: 't-1', organizationId: 'o-1', isActive: true })
    expect(expertCrudEvents.buildPayload!(ctxFor(undefined, 'sync'))).toEqual({ id: ID, tenantId: 't-1', organizationId: 'o-1', isActive: null, syncOrigin: 'sync' })
  })

  it('builds indexer payloads', () => {
    const expected = { entityType: EXPERT_ENTITY_ID, recordId: ID, tenantId: 't-1', organizationId: 'o-1' }
    expect(expertCrudIndexer.buildUpsertPayload!(ctxFor(makeExpert()))).toEqual(expected)
    expect(expertCrudIndexer.buildDeletePayload!(ctxFor(makeExpert()))).toEqual(expected)
  })
})

describe('serialize / apply', () => {
  it('serializes with sorted specializations and null defaults', () => {
    expect(serializeExpert(makeExpert({ isActive: undefined, tenantId: undefined, organizationId: undefined, academicTitle: undefined }), ['education', 'kpa'])).toEqual({
      id: ID, display_name: 'Jan', academic_title: null, email: null, phone: null, bio: null, is_active: false,
      specializations: ['kpa', 'education'], tenantId: null, organizationId: null,
    })
    expect(serializeExpert(makeExpert({ academicTitle: 'dr', email: 'e', phone: 'p', bio: 'b' }), []).email).toBe('e')
  })

  it('applies only provided fields', () => {
    const expert = makeExpert()
    applyExpertUpdate(expert, { id: ID })
    expect(expert.displayName).toBe('Jan')
    applyExpertUpdate(expert, { id: ID, display_name: 'N', academic_title: 'dr', email: 'e', phone: 'p', bio: 'b', is_active: false })
    expect(expert).toMatchObject({ displayName: 'N', academicTitle: 'dr', email: 'e', phone: 'p', bio: 'b', isActive: false })
  })
})

describe('create command', () => {
  const cmd = () => handlers['experts.experts.create']

  it('creates the expert and its specializations atomically', async () => {
    const { ctx, forked } = makeCtx()
    const saved = makeExpert({ displayName: 'Jan' })
    findOne.mockResolvedValue(saved)
    const result = await cmd().execute({ display_name: 'Jan', id: ID, email: 'a@b.pl', specializations: ['kpa', 'education'] }, ctx)
    expect(flushOptions).toEqual({ transaction: true })
    expect(forked.create).toHaveBeenCalledWith(Expert, expect.objectContaining({ id: ID, email: 'a@b.pl', isActive: true, ...scope }))
    expect(forked.create).toHaveBeenCalledWith(ExpertSpecialization, expect.objectContaining({ expertId: ID, code: 'kpa' }))
    expect(result).toMatchObject({ id: ID, specializations: ['kpa', 'education'] })
    expect(emitSide).toHaveBeenCalledWith(expect.objectContaining({ action: 'created', syncOrigin: 'origin' }))
  })

  it('assigns an id up front, defaults optional fields, and falls back to the staged entity', async () => {
    const { ctx, forked } = makeCtx()
    findOne.mockResolvedValue(null)
    const result = await cmd().execute({ display_name: 'Jan', is_active: false }, ctx)
    const created = forked.create.mock.calls[0][1]
    expect(created.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(created).toMatchObject({ academicTitle: null, email: null, phone: null, bio: null, isActive: false })
    expect(result.id).toBe(created.id)
    expect(result.specializations).toEqual([])
  })

  it('fails closed without scope', async () => {
    const { ctx } = makeCtx({ auth: {} })
    await expect(cmd().execute({ display_name: 'Jan' }, ctx)).rejects.toMatchObject({ status: 400 })
  })

  it('captures and logs', async () => {
    const snapshot = serializeExpert(makeExpert(), [])
    expect(cmd().captureAfter({}, snapshot)).toBe(snapshot)
    expect(await cmd().buildLog({ result: snapshot })).toMatchObject({ resourceKind: 'experts.expert', resourceId: ID, snapshotAfter: snapshot })
  })

  it('undoes by soft-deleting, emitting only when a row was removed', async () => {
    const { ctx, de } = makeCtx()
    const snapshot = serializeExpert(makeExpert(), [])
    de.deleteOrmEntity.mockResolvedValueOnce(makeExpert())
    await cmd().undo({ logEntry: { snapshotAfter: snapshot }, ctx })
    expect(emitUndo).toHaveBeenCalledWith(expect.objectContaining({ action: 'deleted' }))
    emitUndo.mockClear()
    de.deleteOrmEntity.mockResolvedValueOnce(null)
    await cmd().undo({ logEntry: { resourceId: ID }, ctx })
    expect(de.deleteOrmEntity.mock.calls[1][0].where.id).toBe(ID)
    expect(emitUndo).not.toHaveBeenCalled()
    await expect(cmd().undo({ logEntry: {}, ctx })).rejects.toThrow('Missing expert id')
  })
})

describe('update command', () => {
  const cmd = () => handlers['experts.experts.update']

  it('prepares a before snapshot with codes, or 404s', async () => {
    const { ctx, em } = makeCtx()
    findOne.mockResolvedValueOnce(makeExpert())
    em.find.mockResolvedValueOnce([{ code: 'kpa' }])
    expect((await cmd().prepare({ id: ID }, ctx)).before).toMatchObject({ id: ID, specializations: ['kpa'] })
    findOne.mockResolvedValueOnce(null)
    await expect(cmd().prepare({ id: ID }, ctx)).rejects.toMatchObject({ status: 404 })
  })

  it('updates fields and replaces specializations (removing, keeping and adding)', async () => {
    const { ctx, forked } = makeCtx()
    const expert = makeExpert()
    findOne.mockResolvedValue(expert)
    const keep = { code: 'kpa' }
    const drop = { code: 'education' }
    forked.find.mockResolvedValueOnce([keep, drop]).mockResolvedValueOnce([keep, { code: 'local_taxes' }])
    const result = await cmd().execute({ id: ID, display_name: 'New', specializations: ['kpa', 'local_taxes'] }, ctx)
    expect(expert.displayName).toBe('New')
    expect(forked.remove).toHaveBeenCalledWith(drop)
    expect(forked.remove).not.toHaveBeenCalledWith(keep)
    expect(forked.create).toHaveBeenCalledWith(ExpertSpecialization, expect.objectContaining({ code: 'local_taxes' }))
    expect(result.specializations).toEqual(['kpa', 'local_taxes'])
    expect(emitSide).toHaveBeenCalledWith(expect.objectContaining({ action: 'updated' }))
  })

  it('leaves specializations untouched when not provided, and falls back to the loaded expert', async () => {
    const { ctx, forked } = makeCtx()
    const expert = makeExpert()
    findOne.mockResolvedValueOnce(expert).mockResolvedValueOnce(null)
    const result = await cmd().execute({ id: ID, bio: 'b' }, ctx)
    expect(forked.remove).not.toHaveBeenCalled()
    expect(result.id).toBe(ID)
  })

  it('404s for a missing expert', async () => {
    const { ctx } = makeCtx()
    findOne.mockResolvedValue(null)
    await expect(cmd().execute({ id: ID }, ctx)).rejects.toMatchObject({ status: 404 })
  })

  it('captures and logs changes with and without a before snapshot', async () => {
    const after = serializeExpert(makeExpert({ displayName: 'After' }), ['kpa'])
    expect(cmd().captureAfter({}, after)).toBe(after)
    const withBefore = await cmd().buildLog({ result: after, snapshots: { before: serializeExpert(makeExpert(), []) } })
    expect(withBefore.changes).toHaveProperty('display_name')
    expect((await cmd().buildLog({ result: after, snapshots: {} })).snapshotBefore).toBeNull()
  })

  it('undoes by restoring the previous snapshot', async () => {
    const { ctx, forked } = makeCtx()
    const existing = makeExpert({ displayName: 'Changed', deletedAt: new Date() })
    findOne.mockResolvedValueOnce(existing)
    await cmd().undo({ logEntry: { snapshotBefore: serializeExpert(makeExpert(), ['kpa']) }, ctx })
    expect(existing.displayName).toBe('Jan')
    expect(existing.deletedAt).toBeNull()
    expect(forked.persist).toHaveBeenCalledWith(existing)
    expect(emitUndo).toHaveBeenCalledWith(expect.objectContaining({ action: 'updated' }))
    await expect(cmd().undo({ logEntry: {}, ctx })).rejects.toThrow('Missing previous expert snapshot')
  })
})

describe('delete command', () => {
  const cmd = () => handlers['experts.experts.delete']
  const input = { body: { id: ID } }

  it('prepares a snapshot, or an empty one for unknown ids', async () => {
    const { ctx, em } = makeCtx()
    findOne.mockResolvedValueOnce(makeExpert())
    em.find.mockResolvedValueOnce([])
    expect((await cmd().prepare(input, ctx)).before).toMatchObject({ id: ID })
    findOne.mockResolvedValueOnce(null)
    expect(await cmd().prepare(input, ctx)).toEqual({})
  })

  it('soft-deletes, or 404s', async () => {
    const { ctx, de } = makeCtx()
    const removed = makeExpert()
    de.deleteOrmEntity.mockResolvedValueOnce(removed)
    expect(await cmd().execute(input, ctx)).toBe(removed)
    expect(emitSide).toHaveBeenCalledWith(expect.objectContaining({ action: 'deleted' }))
    de.deleteOrmEntity.mockResolvedValueOnce(null)
    await expect(cmd().execute(input, ctx)).rejects.toMatchObject({ status: 404 })
  })

  it('logs with and without a before snapshot', async () => {
    expect(await cmd().buildLog({ snapshots: { before: serializeExpert(makeExpert(), []) }, input })).toMatchObject({ resourceId: ID, tenantId: 't-1' })
    expect(await cmd().buildLog({ snapshots: {}, input })).toMatchObject({ tenantId: null, organizationId: null, snapshotBefore: null })
  })

  it('undo re-creates a hard-removed row from the snapshot', async () => {
    const { ctx, forked } = makeCtx()
    findOne.mockResolvedValueOnce(null)
    await cmd().undo({ logEntry: { snapshotBefore: serializeExpert(makeExpert(), ['kpa']) }, ctx })
    expect(forked.create).toHaveBeenCalledWith(Expert, expect.objectContaining({ id: ID, displayName: 'Jan', ...scope }))
    expect(emitUndo).toHaveBeenCalledWith(expect.objectContaining({ action: 'updated' }))
    await expect(cmd().undo({ logEntry: {}, ctx })).rejects.toThrow('Missing expert snapshot')
  })
})
