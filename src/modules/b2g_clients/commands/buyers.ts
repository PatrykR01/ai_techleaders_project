import type { EntityManager, FilterQuery } from '@mikro-orm/postgresql'
import type { CommandHandler, CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { registerCommand } from '@open-mercato/shared/lib/commands'
import { buildChanges, emitCrudSideEffects, emitCrudUndoSideEffects, requireId } from '@open-mercato/shared/lib/commands/helpers'
import { makeCreateRedo } from '@open-mercato/shared/lib/commands/redo'
import type { CrudEmitContext, CrudEventsConfig, CrudIndexerConfig } from '@open-mercato/shared/lib/crud/types'
import { conflict, isUniqueViolation, notFound } from '@open-mercato/shared/lib/crud/errors'
import type { DataEngine } from '@open-mercato/shared/lib/data/engine'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { Buyer, Recipient } from '../data/entities'
import { buyerCreateSchema, buyerUpdateSchema, type BuyerUpdateInput } from '../data/validators'
import { ensureScope, resolveUndoScope, type TrustedScope } from '../lib/scope'

export const BUYER_ENTITY_ID = 'b2g_clients:buyer' as const
const NIP_UNIQUE_CONSTRAINT = 'b2g_clients_buyers_nip_scope_unique'

export type SerializedBuyer = {
  id: string
  name: string
  nip: string
  regon: string | null
  street: string | null
  postal_code: string | null
  city: string | null
  country_code: string
  email: string | null
  phone: string | null
  notes: string | null
  is_active: boolean
  tenantId: string | null
  organizationId: string | null
}

const TRACKED_FIELDS = [
  'name', 'nip', 'regon', 'street', 'postal_code', 'city', 'email', 'phone', 'notes', 'is_active',
] as const

export const buyerCrudEvents: CrudEventsConfig<Buyer> = {
  module: 'b2g_clients',
  entity: 'buyer',
  persistent: true,
  buildPayload: (ctx: CrudEmitContext<Buyer>) => ({
    id: ctx.identifiers.id,
    tenantId: ctx.identifiers.tenantId,
    organizationId: ctx.identifiers.organizationId,
    nip: ctx.entity?.nip ?? null,
    isActive: typeof ctx.entity?.isActive === 'boolean' ? ctx.entity.isActive : null,
    ...(ctx.syncOrigin ? { syncOrigin: ctx.syncOrigin } : {}),
  }),
}

export const buyerCrudIndexer: CrudIndexerConfig<Buyer> = {
  entityType: BUYER_ENTITY_ID,
  buildUpsertPayload: (ctx: CrudEmitContext<Buyer>) => ({
    entityType: BUYER_ENTITY_ID,
    recordId: ctx.identifiers.id,
    tenantId: ctx.identifiers.tenantId,
    organizationId: ctx.identifiers.organizationId,
  }),
  buildDeletePayload: (ctx: CrudEmitContext<Buyer>) => ({
    entityType: BUYER_ENTITY_ID,
    recordId: ctx.identifiers.id,
    tenantId: ctx.identifiers.tenantId,
    organizationId: ctx.identifiers.organizationId,
  }),
}

export function serializeBuyer(buyer: Buyer): SerializedBuyer {
  return {
    id: String(buyer.id),
    name: buyer.name,
    nip: buyer.nip,
    regon: buyer.regon ?? null,
    street: buyer.street ?? null,
    postal_code: buyer.postalCode ?? null,
    city: buyer.city ?? null,
    country_code: buyer.countryCode ?? 'PL',
    email: buyer.email ?? null,
    phone: buyer.phone ?? null,
    notes: buyer.notes ?? null,
    is_active: !!buyer.isActive,
    tenantId: buyer.tenantId ? String(buyer.tenantId) : null,
    organizationId: buyer.organizationId ? String(buyer.organizationId) : null,
  }
}

function applySnapshot(buyer: Buyer, snapshot: SerializedBuyer): void {
  buyer.name = snapshot.name
  buyer.nip = snapshot.nip
  buyer.regon = snapshot.regon
  buyer.street = snapshot.street
  buyer.postalCode = snapshot.postal_code
  buyer.city = snapshot.city
  buyer.countryCode = snapshot.country_code
  buyer.email = snapshot.email
  buyer.phone = snapshot.phone
  buyer.notes = snapshot.notes
  buyer.isActive = snapshot.is_active
}

function seedFromSnapshot(snapshot: SerializedBuyer): Record<string, unknown> {
  return {
    id: snapshot.id,
    name: snapshot.name,
    nip: snapshot.nip,
    regon: snapshot.regon,
    street: snapshot.street,
    postalCode: snapshot.postal_code,
    city: snapshot.city,
    countryCode: snapshot.country_code,
    email: snapshot.email,
    phone: snapshot.phone,
    notes: snapshot.notes,
    isActive: snapshot.is_active,
    tenantId: snapshot.tenantId,
    organizationId: snapshot.organizationId,
  }
}

/** Applies only the keys present on the parsed update input (undefined = untouched). */
export function applyBuyerUpdate(buyer: Buyer, input: BuyerUpdateInput): void {
  if (input.name !== undefined) buyer.name = input.name
  if (input.nip !== undefined) buyer.nip = input.nip
  if (input.regon !== undefined) buyer.regon = input.regon
  if (input.street !== undefined) buyer.street = input.street
  if (input.postal_code !== undefined) buyer.postalCode = input.postal_code
  if (input.city !== undefined) buyer.city = input.city
  if (input.email !== undefined) buyer.email = input.email
  if (input.phone !== undefined) buyer.phone = input.phone
  if (input.notes !== undefined) buyer.notes = input.notes
  if (input.is_active !== undefined) buyer.isActive = input.is_active
}

async function assertNipAvailable(
  em: EntityManager,
  scope: TrustedScope,
  nip: string,
  excludeId: string | null,
): Promise<void> {
  const where: FilterQuery<Buyer> = {
    tenantId: scope.tenantId,
    organizationId: scope.organizationId,
    nip,
    deletedAt: null,
    ...(excludeId ? { id: { $ne: excludeId } } : {}),
  }
  const existing = await em.findOne(Buyer, where)
  if (existing) {
    const { translate } = await resolveTranslations()
    throw conflict(translate('b2g_clients.errors.nip_taken', 'A buyer with this NIP already exists'))
  }
}

async function rethrowNipConflict(error: unknown): Promise<never> {
  if (isUniqueViolation(error, NIP_UNIQUE_CONSTRAINT)) {
    const { translate } = await resolveTranslations()
    throw conflict(translate('b2g_clients.errors.nip_taken', 'A buyer with this NIP already exists'))
  }
  throw error
}

async function loadBuyer(em: EntityManager, id: string, scope: TrustedScope): Promise<Buyer | null> {
  return em.findOne(Buyer, {
    id,
    tenantId: scope.tenantId,
    organizationId: scope.organizationId,
    deletedAt: null,
  } as FilterQuery<Buyer>)
}

async function buyerNotFound(): Promise<never> {
  const { translate } = await resolveTranslations()
  throw notFound(translate('b2g_clients.errors.buyer_not_found', 'Buyer not found'))
}

function identifiersOf(id: string, scope: TrustedScope) {
  return { id, tenantId: scope.tenantId, organizationId: scope.organizationId }
}

const createBuyerCommand: CommandHandler<Record<string, unknown>, Buyer> = {
  id: 'b2g_clients.buyers.create',
  isUndoable: true,
  async execute(rawInput, ctx) {
    const parsed = buyerCreateSchema.parse(rawInput)
    const scope = ensureScope(ctx)
    const em = ctx.container.resolve('em') as EntityManager
    const de = ctx.container.resolve('dataEngine') as DataEngine
    await assertNipAvailable(em, scope, parsed.nip, null)
    let buyer: Buyer
    try {
      buyer = await de.createOrmEntity({
        entity: Buyer,
        data: {
          ...(parsed.id ? { id: parsed.id } : {}),
          name: parsed.name,
          nip: parsed.nip,
          regon: parsed.regon ?? null,
          street: parsed.street ?? null,
          postalCode: parsed.postal_code ?? null,
          city: parsed.city ?? null,
          email: parsed.email ?? null,
          phone: parsed.phone ?? null,
          notes: parsed.notes ?? null,
          isActive: parsed.is_active ?? true,
          tenantId: scope.tenantId,
          organizationId: scope.organizationId,
        },
      })
    } catch (error) {
      return rethrowNipConflict(error)
    }
    await emitCrudSideEffects({
      dataEngine: de,
      action: 'created',
      entity: buyer,
      identifiers: identifiersOf(String(buyer.id), scope),
      syncOrigin: ctx.syncOrigin,
      events: buyerCrudEvents,
      indexer: buyerCrudIndexer,
    })
    return buyer
  },
  captureAfter: (_input, result) => serializeBuyer(result),
  buildLog: async ({ result }) => {
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('b2g_clients.audit.buyers.create', 'Create buyer'),
      resourceKind: 'b2g_clients.buyer',
      resourceId: String(result.id),
      tenantId: result.tenantId ?? null,
      organizationId: result.organizationId ?? null,
      snapshotAfter: serializeBuyer(result),
    }
  },
  async undo({ logEntry, ctx }) {
    const snapshot = logEntry.snapshotAfter as SerializedBuyer | undefined
    const id = snapshot?.id ?? logEntry.resourceId
    if (!id) throw new Error('[internal] Missing buyer id for undo')
    const scope = resolveUndoScope(ctx, snapshot)
    const em = ctx.container.resolve('em') as EntityManager
    await assertNoLiveRecipients(em, id, scope)
    const de = ctx.container.resolve('dataEngine') as DataEngine
    const removed = await de.deleteOrmEntity({
      entity: Buyer,
      where: { id, tenantId: scope.tenantId, organizationId: scope.organizationId } as FilterQuery<Buyer>,
      soft: true,
      softDeleteField: 'deletedAt',
    })
    await emitCrudUndoSideEffects({
      dataEngine: de,
      action: 'deleted',
      entity: removed,
      identifiers: identifiersOf(id, scope),
      syncOrigin: ctx.syncOrigin,
      events: buyerCrudEvents,
      indexer: buyerCrudIndexer,
    })
  },
  redo: makeCreateRedo<Buyer, SerializedBuyer, Record<string, unknown>, Buyer>({
    entityClass: Buyer,
    getSnapshotId: (snapshot) => snapshot.id,
    seedFromSnapshot,
    buildResult: (entity) => entity,
    events: buyerCrudEvents,
    indexer: buyerCrudIndexer,
  }),
}

const updateBuyerCommand: CommandHandler<Record<string, unknown>, Buyer> = {
  id: 'b2g_clients.buyers.update',
  isUndoable: true,
  async prepare(rawInput, ctx) {
    const parsed = buyerUpdateSchema.parse(rawInput)
    const scope = ensureScope(ctx)
    const em = ctx.container.resolve('em') as EntityManager
    const existing = await loadBuyer(em, parsed.id, scope)
    if (!existing) return buyerNotFound()
    return { before: serializeBuyer(existing) }
  },
  async execute(rawInput, ctx) {
    const parsed = buyerUpdateSchema.parse(rawInput)
    const scope = ensureScope(ctx)
    const em = ctx.container.resolve('em') as EntityManager
    const de = ctx.container.resolve('dataEngine') as DataEngine
    if (parsed.nip !== undefined) await assertNipAvailable(em, scope, parsed.nip, parsed.id)
    let buyer: Buyer | null
    try {
      buyer = await de.updateOrmEntity({
        entity: Buyer,
        where: {
          id: parsed.id,
          tenantId: scope.tenantId,
          organizationId: scope.organizationId,
          deletedAt: null,
        } as FilterQuery<Buyer>,
        apply: (entity) => applyBuyerUpdate(entity, parsed),
      })
    } catch (error) {
      return rethrowNipConflict(error)
    }
    if (!buyer) return buyerNotFound()
    await emitCrudSideEffects({
      dataEngine: de,
      action: 'updated',
      entity: buyer,
      identifiers: identifiersOf(String(buyer.id), scope),
      syncOrigin: ctx.syncOrigin,
      events: buyerCrudEvents,
      indexer: buyerCrudIndexer,
    })
    return buyer
  },
  captureAfter: (_input, result) => serializeBuyer(result),
  buildLog: async ({ result, snapshots }) => {
    const { translate } = await resolveTranslations()
    const before = snapshots.before as SerializedBuyer | undefined
    const after = serializeBuyer(result)
    return {
      actionLabel: translate('b2g_clients.audit.buyers.update', 'Update buyer'),
      resourceKind: 'b2g_clients.buyer',
      resourceId: String(result.id),
      tenantId: result.tenantId ?? null,
      organizationId: result.organizationId ?? null,
      changes: buildChanges(
        (before ?? null) as Record<string, unknown> | null,
        after as unknown as Record<string, unknown>,
        [...TRACKED_FIELDS],
      ),
      snapshotBefore: before ?? null,
      snapshotAfter: after,
    }
  },
  async undo({ logEntry, ctx }) {
    const before = logEntry.snapshotBefore as SerializedBuyer | undefined
    if (!before?.id) throw new Error('[internal] Missing previous buyer snapshot for undo')
    const scope = resolveUndoScope(ctx, before)
    const de = ctx.container.resolve('dataEngine') as DataEngine
    const restored = await de.updateOrmEntity({
      entity: Buyer,
      where: {
        id: before.id,
        tenantId: scope.tenantId,
        organizationId: scope.organizationId,
        deletedAt: null,
      } as FilterQuery<Buyer>,
      apply: (entity) => applySnapshot(entity, before),
    })
    await emitCrudUndoSideEffects({
      dataEngine: de,
      action: 'updated',
      entity: restored,
      identifiers: identifiersOf(before.id, scope),
      syncOrigin: ctx.syncOrigin,
      events: buyerCrudEvents,
      indexer: buyerCrudIndexer,
    })
  },
}

async function assertNoLiveRecipients(em: EntityManager, buyerId: string, scope: TrustedScope): Promise<void> {
  const count = await em.count(Recipient, {
    buyerId,
    tenantId: scope.tenantId,
    organizationId: scope.organizationId,
    deletedAt: null,
  } as FilterQuery<Recipient>)
  if (count > 0) {
    const { translate } = await resolveTranslations()
    throw conflict(
      translate('b2g_clients.errors.buyer_has_recipients', 'Remove or reassign the buyer’s recipients before deleting it'),
    )
  }
}

const deleteBuyerCommand: CommandHandler<{ body?: Record<string, unknown>; query?: Record<string, unknown> }, Buyer> = {
  id: 'b2g_clients.buyers.delete',
  isUndoable: true,
  async prepare(input, ctx) {
    const id = requireId(input, 'Buyer id required')
    const scope = ensureScope(ctx)
    const em = ctx.container.resolve('em') as EntityManager
    const existing = await loadBuyer(em, id, scope)
    if (!existing) return {}
    return { before: serializeBuyer(existing) }
  },
  async execute(input, ctx) {
    const id = requireId(input, 'Buyer id required')
    const scope = ensureScope(ctx)
    const em = ctx.container.resolve('em') as EntityManager
    await assertNoLiveRecipients(em, id, scope)
    const de = ctx.container.resolve('dataEngine') as DataEngine
    const buyer = await de.deleteOrmEntity({
      entity: Buyer,
      where: {
        id,
        tenantId: scope.tenantId,
        organizationId: scope.organizationId,
        deletedAt: null,
      } as FilterQuery<Buyer>,
      soft: true,
      softDeleteField: 'deletedAt',
    })
    if (!buyer) return buyerNotFound()
    await emitCrudSideEffects({
      dataEngine: de,
      action: 'deleted',
      entity: buyer,
      identifiers: identifiersOf(id, scope),
      syncOrigin: ctx.syncOrigin,
      events: buyerCrudEvents,
      indexer: buyerCrudIndexer,
    })
    return buyer
  },
  buildLog: async ({ snapshots, input }) => {
    const { translate } = await resolveTranslations()
    const before = snapshots.before as SerializedBuyer | undefined
    return {
      actionLabel: translate('b2g_clients.audit.buyers.delete', 'Delete buyer'),
      resourceKind: 'b2g_clients.buyer',
      resourceId: requireId(input, 'Buyer id required'),
      tenantId: before?.tenantId ?? null,
      organizationId: before?.organizationId ?? null,
      snapshotBefore: before ?? null,
    }
  },
  async undo({ logEntry, ctx }) {
    const before = logEntry.snapshotBefore as SerializedBuyer | undefined
    if (!before?.id) throw new Error('[internal] Missing buyer snapshot for undo')
    const scope = resolveUndoScope(ctx, before)
    const restored = await restoreDeletedBuyer(ctx, before, scope)
    const de = ctx.container.resolve('dataEngine') as DataEngine
    await emitCrudUndoSideEffects({
      dataEngine: de,
      action: 'updated',
      entity: restored,
      identifiers: identifiersOf(before.id, scope),
      syncOrigin: ctx.syncOrigin,
      events: buyerCrudEvents,
      indexer: buyerCrudIndexer,
    })
  },
}

async function restoreDeletedBuyer(
  ctx: CommandRuntimeContext,
  before: SerializedBuyer,
  scope: TrustedScope,
): Promise<Buyer> {
  const em = ctx.container.resolve('em') as EntityManager
  // A different live buyer may have taken the NIP since the delete; restoring would
  // violate uniqueness, so surface it as a conflict instead of a 500.
  await assertNipAvailable(em, scope, before.nip, before.id)
  const existing = await em.findOne(Buyer, {
    id: before.id,
    tenantId: scope.tenantId,
    organizationId: scope.organizationId,
  } as FilterQuery<Buyer>)
  if (existing) {
    existing.deletedAt = null
    applySnapshot(existing, before)
    await em.persist(existing).flush()
    return existing
  }
  const de = ctx.container.resolve('dataEngine') as DataEngine
  return de.createOrmEntity({
    entity: Buyer,
    data: { ...seedFromSnapshot(before), tenantId: scope.tenantId, organizationId: scope.organizationId } as Buyer,
  })
}

registerCommand(createBuyerCommand)
registerCommand(updateBuyerCommand)
registerCommand(deleteBuyerCommand)
