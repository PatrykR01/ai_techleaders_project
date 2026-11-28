import type { EntityManager, FilterQuery } from '@mikro-orm/postgresql'
import type { CommandHandler, CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { registerCommand } from '@open-mercato/shared/lib/commands'
import { buildChanges, emitCrudSideEffects, emitCrudUndoSideEffects, requireId } from '@open-mercato/shared/lib/commands/helpers'
import { makeCreateRedo } from '@open-mercato/shared/lib/commands/redo'
import type { CrudEmitContext, CrudEventsConfig, CrudIndexerConfig } from '@open-mercato/shared/lib/crud/types'
import { badRequest, notFound } from '@open-mercato/shared/lib/crud/errors'
import type { DataEngine } from '@open-mercato/shared/lib/data/engine'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { Buyer, Recipient } from '../data/entities'
import { recipientCreateSchema, recipientUpdateSchema, type RecipientUpdateInput } from '../data/validators'
import { ensureScope, resolveUndoScope, type TrustedScope } from '../lib/scope'

export const RECIPIENT_ENTITY_ID = 'b2g_clients:recipient' as const

export type SerializedRecipient = {
  id: string
  buyer_id: string
  name: string
  kind: string
  regon: string | null
  street: string | null
  postal_code: string | null
  city: string | null
  email: string | null
  phone: string | null
  notes: string | null
  is_active: boolean
  tenantId: string | null
  organizationId: string | null
}

const TRACKED_FIELDS = [
  'buyer_id', 'name', 'kind', 'regon', 'street', 'postal_code', 'city', 'email', 'phone', 'notes', 'is_active',
] as const

export const recipientCrudEvents: CrudEventsConfig<Recipient> = {
  module: 'b2g_clients',
  entity: 'recipient',
  persistent: true,
  buildPayload: (ctx: CrudEmitContext<Recipient>) => ({
    id: ctx.identifiers.id,
    tenantId: ctx.identifiers.tenantId,
    organizationId: ctx.identifiers.organizationId,
    buyerId: ctx.entity?.buyerId ?? null,
    kind: ctx.entity?.kind ?? null,
    isActive: typeof ctx.entity?.isActive === 'boolean' ? ctx.entity.isActive : null,
    ...(ctx.syncOrigin ? { syncOrigin: ctx.syncOrigin } : {}),
  }),
}

export const recipientCrudIndexer: CrudIndexerConfig<Recipient> = {
  entityType: RECIPIENT_ENTITY_ID,
  buildUpsertPayload: (ctx: CrudEmitContext<Recipient>) => ({
    entityType: RECIPIENT_ENTITY_ID,
    recordId: ctx.identifiers.id,
    tenantId: ctx.identifiers.tenantId,
    organizationId: ctx.identifiers.organizationId,
  }),
  buildDeletePayload: (ctx: CrudEmitContext<Recipient>) => ({
    entityType: RECIPIENT_ENTITY_ID,
    recordId: ctx.identifiers.id,
    tenantId: ctx.identifiers.tenantId,
    organizationId: ctx.identifiers.organizationId,
  }),
}

export function serializeRecipient(recipient: Recipient): SerializedRecipient {
  return {
    id: String(recipient.id),
    buyer_id: String(recipient.buyerId),
    name: recipient.name,
    kind: recipient.kind,
    regon: recipient.regon ?? null,
    street: recipient.street ?? null,
    postal_code: recipient.postalCode ?? null,
    city: recipient.city ?? null,
    email: recipient.email ?? null,
    phone: recipient.phone ?? null,
    notes: recipient.notes ?? null,
    is_active: !!recipient.isActive,
    tenantId: recipient.tenantId ? String(recipient.tenantId) : null,
    organizationId: recipient.organizationId ? String(recipient.organizationId) : null,
  }
}

function applySnapshot(recipient: Recipient, snapshot: SerializedRecipient): void {
  recipient.buyerId = snapshot.buyer_id
  recipient.name = snapshot.name
  recipient.kind = snapshot.kind
  recipient.regon = snapshot.regon
  recipient.street = snapshot.street
  recipient.postalCode = snapshot.postal_code
  recipient.city = snapshot.city
  recipient.email = snapshot.email
  recipient.phone = snapshot.phone
  recipient.notes = snapshot.notes
  recipient.isActive = snapshot.is_active
}

function seedFromSnapshot(snapshot: SerializedRecipient): Record<string, unknown> {
  return {
    id: snapshot.id,
    buyerId: snapshot.buyer_id,
    name: snapshot.name,
    kind: snapshot.kind,
    regon: snapshot.regon,
    street: snapshot.street,
    postalCode: snapshot.postal_code,
    city: snapshot.city,
    email: snapshot.email,
    phone: snapshot.phone,
    notes: snapshot.notes,
    isActive: snapshot.is_active,
    tenantId: snapshot.tenantId,
    organizationId: snapshot.organizationId,
  }
}

export function applyRecipientUpdate(recipient: Recipient, input: RecipientUpdateInput): void {
  if (input.buyer_id !== undefined) recipient.buyerId = input.buyer_id
  if (input.name !== undefined) recipient.name = input.name
  if (input.kind !== undefined) recipient.kind = input.kind
  if (input.regon !== undefined) recipient.regon = input.regon
  if (input.street !== undefined) recipient.street = input.street
  if (input.postal_code !== undefined) recipient.postalCode = input.postal_code
  if (input.city !== undefined) recipient.city = input.city
  if (input.email !== undefined) recipient.email = input.email
  if (input.phone !== undefined) recipient.phone = input.phone
  if (input.notes !== undefined) recipient.notes = input.notes
  if (input.is_active !== undefined) recipient.isActive = input.is_active
}

/**
 * The parent Nabywca must be live and active in the caller's own scope. A buyer id
 * from another organization is indistinguishable from a missing one (no existence leak).
 */
async function assertBuyerAssignable(em: EntityManager, buyerId: string, scope: TrustedScope): Promise<void> {
  const buyer = await em.findOne(Buyer, {
    id: buyerId,
    tenantId: scope.tenantId,
    organizationId: scope.organizationId,
    deletedAt: null,
  } as FilterQuery<Buyer>)
  const { translate } = await resolveTranslations()
  if (!buyer) throw badRequest(translate('b2g_clients.errors.buyer_not_found', 'Buyer not found'))
  if (!buyer.isActive) {
    throw badRequest(translate('b2g_clients.errors.buyer_inactive', 'The selected buyer is inactive'))
  }
}

async function loadRecipient(em: EntityManager, id: string, scope: TrustedScope): Promise<Recipient | null> {
  return em.findOne(Recipient, {
    id,
    tenantId: scope.tenantId,
    organizationId: scope.organizationId,
    deletedAt: null,
  } as FilterQuery<Recipient>)
}

async function recipientNotFound(): Promise<never> {
  const { translate } = await resolveTranslations()
  throw notFound(translate('b2g_clients.errors.recipient_not_found', 'Recipient not found'))
}

function identifiersOf(id: string, scope: TrustedScope) {
  return { id, tenantId: scope.tenantId, organizationId: scope.organizationId }
}

const createRecipientCommand: CommandHandler<Record<string, unknown>, Recipient> = {
  id: 'b2g_clients.recipients.create',
  isUndoable: true,
  async execute(rawInput, ctx) {
    const parsed = recipientCreateSchema.parse(rawInput)
    const scope = ensureScope(ctx)
    const em = ctx.container.resolve('em') as EntityManager
    await assertBuyerAssignable(em, parsed.buyer_id, scope)
    const de = ctx.container.resolve('dataEngine') as DataEngine
    const recipient = await de.createOrmEntity({
      entity: Recipient,
      data: {
        ...(parsed.id ? { id: parsed.id } : {}),
        buyerId: parsed.buyer_id,
        name: parsed.name,
        kind: parsed.kind,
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
    await emitCrudSideEffects({
      dataEngine: de,
      action: 'created',
      entity: recipient,
      identifiers: identifiersOf(String(recipient.id), scope),
      syncOrigin: ctx.syncOrigin,
      events: recipientCrudEvents,
      indexer: recipientCrudIndexer,
    })
    return recipient
  },
  captureAfter: (_input, result) => serializeRecipient(result),
  buildLog: async ({ result }) => {
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('b2g_clients.audit.recipients.create', 'Create recipient'),
      resourceKind: 'b2g_clients.recipient',
      resourceId: String(result.id),
      tenantId: result.tenantId ?? null,
      organizationId: result.organizationId ?? null,
      snapshotAfter: serializeRecipient(result),
    }
  },
  async undo({ logEntry, ctx }) {
    const snapshot = logEntry.snapshotAfter as SerializedRecipient | undefined
    const id = snapshot?.id ?? logEntry.resourceId
    if (!id) throw new Error('[internal] Missing recipient id for undo')
    const scope = resolveUndoScope(ctx, snapshot)
    const de = ctx.container.resolve('dataEngine') as DataEngine
    const removed = await de.deleteOrmEntity({
      entity: Recipient,
      where: { id, tenantId: scope.tenantId, organizationId: scope.organizationId } as FilterQuery<Recipient>,
      soft: true,
      softDeleteField: 'deletedAt',
    })
    await emitCrudUndoSideEffects({
      dataEngine: de,
      action: 'deleted',
      entity: removed,
      identifiers: identifiersOf(id, scope),
      syncOrigin: ctx.syncOrigin,
      events: recipientCrudEvents,
      indexer: recipientCrudIndexer,
    })
  },
  redo: makeCreateRedo<Recipient, SerializedRecipient, Record<string, unknown>, Recipient>({
    entityClass: Recipient,
    getSnapshotId: (snapshot) => snapshot.id,
    seedFromSnapshot,
    buildResult: (entity) => entity,
    events: recipientCrudEvents,
    indexer: recipientCrudIndexer,
  }),
}

const updateRecipientCommand: CommandHandler<Record<string, unknown>, Recipient> = {
  id: 'b2g_clients.recipients.update',
  isUndoable: true,
  async prepare(rawInput, ctx) {
    const parsed = recipientUpdateSchema.parse(rawInput)
    const scope = ensureScope(ctx)
    const em = ctx.container.resolve('em') as EntityManager
    const existing = await loadRecipient(em, parsed.id, scope)
    if (!existing) return recipientNotFound()
    return { before: serializeRecipient(existing) }
  },
  async execute(rawInput, ctx) {
    const parsed = recipientUpdateSchema.parse(rawInput)
    const scope = ensureScope(ctx)
    const em = ctx.container.resolve('em') as EntityManager
    const de = ctx.container.resolve('dataEngine') as DataEngine
    if (parsed.buyer_id !== undefined) {
      const current = await loadRecipient(em, parsed.id, scope)
      if (!current) return recipientNotFound()
      if (current.buyerId !== parsed.buyer_id) await assertBuyerAssignable(em, parsed.buyer_id, scope)
    }
    const recipient = await de.updateOrmEntity({
      entity: Recipient,
      where: {
        id: parsed.id,
        tenantId: scope.tenantId,
        organizationId: scope.organizationId,
        deletedAt: null,
      } as FilterQuery<Recipient>,
      apply: (entity) => applyRecipientUpdate(entity, parsed),
    })
    if (!recipient) return recipientNotFound()
    await emitCrudSideEffects({
      dataEngine: de,
      action: 'updated',
      entity: recipient,
      identifiers: identifiersOf(String(recipient.id), scope),
      syncOrigin: ctx.syncOrigin,
      events: recipientCrudEvents,
      indexer: recipientCrudIndexer,
    })
    return recipient
  },
  captureAfter: (_input, result) => serializeRecipient(result),
  buildLog: async ({ result, snapshots }) => {
    const { translate } = await resolveTranslations()
    const before = snapshots.before as SerializedRecipient | undefined
    const after = serializeRecipient(result)
    return {
      actionLabel: translate('b2g_clients.audit.recipients.update', 'Update recipient'),
      resourceKind: 'b2g_clients.recipient',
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
    const before = logEntry.snapshotBefore as SerializedRecipient | undefined
    if (!before?.id) throw new Error('[internal] Missing previous recipient snapshot for undo')
    const scope = resolveUndoScope(ctx, before)
    const de = ctx.container.resolve('dataEngine') as DataEngine
    const restored = await de.updateOrmEntity({
      entity: Recipient,
      where: {
        id: before.id,
        tenantId: scope.tenantId,
        organizationId: scope.organizationId,
        deletedAt: null,
      } as FilterQuery<Recipient>,
      apply: (entity) => applySnapshot(entity, before),
    })
    await emitCrudUndoSideEffects({
      dataEngine: de,
      action: 'updated',
      entity: restored,
      identifiers: identifiersOf(before.id, scope),
      syncOrigin: ctx.syncOrigin,
      events: recipientCrudEvents,
      indexer: recipientCrudIndexer,
    })
  },
}

const deleteRecipientCommand: CommandHandler<{ body?: Record<string, unknown>; query?: Record<string, unknown> }, Recipient> = {
  id: 'b2g_clients.recipients.delete',
  isUndoable: true,
  async prepare(input, ctx) {
    const id = requireId(input, 'Recipient id required')
    const scope = ensureScope(ctx)
    const em = ctx.container.resolve('em') as EntityManager
    const existing = await loadRecipient(em, id, scope)
    if (!existing) return {}
    return { before: serializeRecipient(existing) }
  },
  async execute(input, ctx) {
    const id = requireId(input, 'Recipient id required')
    const scope = ensureScope(ctx)
    const de = ctx.container.resolve('dataEngine') as DataEngine
    const recipient = await de.deleteOrmEntity({
      entity: Recipient,
      where: {
        id,
        tenantId: scope.tenantId,
        organizationId: scope.organizationId,
        deletedAt: null,
      } as FilterQuery<Recipient>,
      soft: true,
      softDeleteField: 'deletedAt',
    })
    if (!recipient) return recipientNotFound()
    await emitCrudSideEffects({
      dataEngine: de,
      action: 'deleted',
      entity: recipient,
      identifiers: identifiersOf(id, scope),
      syncOrigin: ctx.syncOrigin,
      events: recipientCrudEvents,
      indexer: recipientCrudIndexer,
    })
    return recipient
  },
  buildLog: async ({ snapshots, input }) => {
    const { translate } = await resolveTranslations()
    const before = snapshots.before as SerializedRecipient | undefined
    return {
      actionLabel: translate('b2g_clients.audit.recipients.delete', 'Delete recipient'),
      resourceKind: 'b2g_clients.recipient',
      resourceId: requireId(input, 'Recipient id required'),
      tenantId: before?.tenantId ?? null,
      organizationId: before?.organizationId ?? null,
      snapshotBefore: before ?? null,
    }
  },
  async undo({ logEntry, ctx }) {
    const before = logEntry.snapshotBefore as SerializedRecipient | undefined
    if (!before?.id) throw new Error('[internal] Missing recipient snapshot for undo')
    const scope = resolveUndoScope(ctx, before)
    const restored = await restoreDeletedRecipient(ctx, before, scope)
    const de = ctx.container.resolve('dataEngine') as DataEngine
    await emitCrudUndoSideEffects({
      dataEngine: de,
      action: 'updated',
      entity: restored,
      identifiers: identifiersOf(before.id, scope),
      syncOrigin: ctx.syncOrigin,
      events: recipientCrudEvents,
      indexer: recipientCrudIndexer,
    })
  },
}

async function restoreDeletedRecipient(
  ctx: CommandRuntimeContext,
  before: SerializedRecipient,
  scope: TrustedScope,
): Promise<Recipient> {
  const em = ctx.container.resolve('em') as EntityManager
  // The parent buyer may have been deleted in the meantime; never restore an orphan.
  const buyer = await em.findOne(Buyer, {
    id: before.buyer_id,
    tenantId: scope.tenantId,
    organizationId: scope.organizationId,
    deletedAt: null,
  } as FilterQuery<Buyer>)
  if (!buyer) {
    const { translate } = await resolveTranslations()
    throw badRequest(translate('b2g_clients.errors.buyer_not_found', 'Buyer not found'))
  }
  const existing = await em.findOne(Recipient, {
    id: before.id,
    tenantId: scope.tenantId,
    organizationId: scope.organizationId,
  } as FilterQuery<Recipient>)
  if (existing) {
    existing.deletedAt = null
    applySnapshot(existing, before)
    await em.persist(existing).flush()
    return existing
  }
  const de = ctx.container.resolve('dataEngine') as DataEngine
  return de.createOrmEntity({
    entity: Recipient,
    data: { ...seedFromSnapshot(before), tenantId: scope.tenantId, organizationId: scope.organizationId } as Recipient,
  })
}

registerCommand(createRecipientCommand)
registerCommand(updateRecipientCommand)
registerCommand(deleteRecipientCommand)
