import { randomUUID } from 'node:crypto'
import type { EntityManager, FilterQuery } from '@mikro-orm/postgresql'
import type { CommandHandler, CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { registerCommand } from '@open-mercato/shared/lib/commands'
import { buildChanges, emitCrudSideEffects, emitCrudUndoSideEffects, requireId } from '@open-mercato/shared/lib/commands/helpers'
import { withAtomicFlush } from '@open-mercato/shared/lib/commands/flush'
import type { CrudEmitContext, CrudEventsConfig, CrudIndexerConfig } from '@open-mercato/shared/lib/crud/types'
import { notFound } from '@open-mercato/shared/lib/crud/errors'
import type { DataEngine } from '@open-mercato/shared/lib/data/engine'
import { findOneWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { Expert, ExpertSpecialization } from '../data/entities'
import {
  expertCreateSchema,
  expertUpdateSchema,
  type ExpertSpecializationCode,
  type ExpertUpdateInput,
} from '../data/validators'
import { sortSpecializations } from '../lib/listing'
import { ensureScope, resolveUndoScope, type TrustedScope } from '../lib/scope'

export const EXPERT_ENTITY_ID = 'experts:expert' as const

/**
 * Undo/audit snapshot. Holds plaintext contact data on purpose so undo restores what
 * the user typed; `audit_logs` encrypts snapshots at rest through its own map.
 */
export type SerializedExpert = {
  id: string
  display_name: string
  academic_title: string | null
  email: string | null
  phone: string | null
  bio: string | null
  is_active: boolean
  specializations: ExpertSpecializationCode[]
  tenantId: string | null
  organizationId: string | null
}

const TRACKED_FIELDS = [
  'display_name', 'academic_title', 'email', 'phone', 'bio', 'is_active', 'specializations',
] as const

export const expertCrudEvents: CrudEventsConfig<Expert> = {
  module: 'experts',
  entity: 'expert',
  persistent: true,
  // Contact data is PII; the event payload carries ids and flags only.
  buildPayload: (ctx: CrudEmitContext<Expert>) => ({
    id: ctx.identifiers.id,
    tenantId: ctx.identifiers.tenantId,
    organizationId: ctx.identifiers.organizationId,
    isActive: typeof ctx.entity?.isActive === 'boolean' ? ctx.entity.isActive : null,
    ...(ctx.syncOrigin ? { syncOrigin: ctx.syncOrigin } : {}),
  }),
}

export const expertCrudIndexer: CrudIndexerConfig<Expert> = {
  entityType: EXPERT_ENTITY_ID,
  buildUpsertPayload: (ctx: CrudEmitContext<Expert>) => ({
    entityType: EXPERT_ENTITY_ID,
    recordId: ctx.identifiers.id,
    tenantId: ctx.identifiers.tenantId,
    organizationId: ctx.identifiers.organizationId,
  }),
  buildDeletePayload: (ctx: CrudEmitContext<Expert>) => ({
    entityType: EXPERT_ENTITY_ID,
    recordId: ctx.identifiers.id,
    tenantId: ctx.identifiers.tenantId,
    organizationId: ctx.identifiers.organizationId,
  }),
}

export function serializeExpert(expert: Expert, specializations: Iterable<string>): SerializedExpert {
  return {
    id: String(expert.id),
    display_name: expert.displayName,
    academic_title: expert.academicTitle ?? null,
    email: expert.email ?? null,
    phone: expert.phone ?? null,
    bio: expert.bio ?? null,
    is_active: !!expert.isActive,
    specializations: sortSpecializations(specializations),
    tenantId: expert.tenantId ? String(expert.tenantId) : null,
    organizationId: expert.organizationId ? String(expert.organizationId) : null,
  }
}

export function applyExpertUpdate(expert: Expert, input: ExpertUpdateInput): void {
  if (input.display_name !== undefined) expert.displayName = input.display_name
  if (input.academic_title !== undefined) expert.academicTitle = input.academic_title
  if (input.email !== undefined) expert.email = input.email
  if (input.phone !== undefined) expert.phone = input.phone
  if (input.bio !== undefined) expert.bio = input.bio
  if (input.is_active !== undefined) expert.isActive = input.is_active
}

function applySnapshot(expert: Expert, snapshot: SerializedExpert): void {
  expert.displayName = snapshot.display_name
  expert.academicTitle = snapshot.academic_title
  expert.email = snapshot.email
  expert.phone = snapshot.phone
  expert.bio = snapshot.bio
  expert.isActive = snapshot.is_active
}

function scopeWhere(scope: TrustedScope) {
  return { tenantId: scope.tenantId, organizationId: scope.organizationId }
}

async function loadExpert(
  em: EntityManager,
  id: string,
  scope: TrustedScope,
  options: { includeDeleted?: boolean } = {},
): Promise<Expert | null> {
  const where = {
    id,
    ...scopeWhere(scope),
    ...(options.includeDeleted ? {} : { deletedAt: null }),
  } as FilterQuery<Expert>
  return findOneWithDecryption(em, Expert, where, undefined, scope)
}

async function loadSpecializationCodes(em: EntityManager, expertId: string, scope: TrustedScope): Promise<string[]> {
  const rows = await em.find(ExpertSpecialization, { expertId, ...scopeWhere(scope) } as FilterQuery<ExpertSpecialization>)
  return rows.map((row) => row.code)
}

/** Stages the replacement of an expert's specialization set on `em` (flushed by the caller). */
async function stageSpecializationReplace(
  em: EntityManager,
  expertId: string,
  scope: TrustedScope,
  codes: readonly string[],
): Promise<void> {
  const existing = await em.find(ExpertSpecialization, { expertId, ...scopeWhere(scope) } as FilterQuery<ExpertSpecialization>)
  const wanted = new Set(codes)
  for (const row of existing) {
    if (!wanted.has(row.code)) em.remove(row)
    else wanted.delete(row.code)
  }
  for (const code of wanted) {
    em.persist(em.create(ExpertSpecialization, { expertId, code, ...scopeWhere(scope), createdAt: new Date() }))
  }
}

async function expertNotFound(): Promise<never> {
  const { translate } = await resolveTranslations()
  throw notFound(translate('experts.errors.not_found', 'Expert not found'))
}

function identifiersOf(id: string, scope: TrustedScope) {
  return { id, tenantId: scope.tenantId, organizationId: scope.organizationId }
}

async function emitSideEffects(
  ctx: CommandRuntimeContext,
  action: 'created' | 'updated' | 'deleted',
  expert: Expert,
  scope: TrustedScope,
  undo = false,
): Promise<void> {
  const de = ctx.container.resolve('dataEngine') as DataEngine
  const args = {
    dataEngine: de,
    action,
    entity: expert,
    identifiers: identifiersOf(String(expert.id), scope),
    syncOrigin: ctx.syncOrigin,
    events: expertCrudEvents,
    indexer: expertCrudIndexer,
  }
  if (undo) await emitCrudUndoSideEffects(args)
  else await emitCrudSideEffects(args)
}

/** Restores an expert row (live or soft-deleted) plus its specialization set atomically. */
async function restoreFromSnapshot(
  ctx: CommandRuntimeContext,
  snapshot: SerializedExpert,
  scope: TrustedScope,
): Promise<Expert> {
  const em = (ctx.container.resolve('em') as EntityManager).fork()
  let expert = await loadExpert(em, snapshot.id, scope, { includeDeleted: true })
  await withAtomicFlush(em, [
    () => {
      if (!expert) {
        expert = em.create(Expert, {
          id: snapshot.id,
          displayName: snapshot.display_name,
          isActive: snapshot.is_active,
          ...scopeWhere(scope),
          createdAt: new Date(),
          updatedAt: new Date(),
        })
      }
      expert.deletedAt = null
      applySnapshot(expert, snapshot)
      em.persist(expert)
    },
    () => stageSpecializationReplace(em, snapshot.id, scope, snapshot.specializations),
  ], { transaction: true })
  /* istanbul ignore next -- unreachable: the atomic-flush step above always assigns `expert`; this only narrows the closure-assigned type */
  if (!expert) throw new Error('[internal] Expert restore produced no row')
  return expert
}

const createExpertCommand: CommandHandler<Record<string, unknown>, SerializedExpert> = {
  id: 'experts.experts.create',
  isUndoable: true,
  async execute(rawInput, ctx) {
    const parsed = expertCreateSchema.parse(rawInput)
    const scope = ensureScope(ctx)
    const em = (ctx.container.resolve('em') as EntityManager).fork()
    const codes = parsed.specializations ?? []
    // Assigned up front: the specialization rows need the id before the flush that
    // would otherwise populate it from the column default.
    const expertId = parsed.id ?? randomUUID()
    let expert!: Expert
    await withAtomicFlush(em, [
      () => {
        expert = em.create(Expert, {
          id: expertId,
          displayName: parsed.display_name,
          academicTitle: parsed.academic_title ?? null,
          email: parsed.email ?? null,
          phone: parsed.phone ?? null,
          bio: parsed.bio ?? null,
          isActive: parsed.is_active ?? true,
          ...scopeWhere(scope),
          createdAt: new Date(),
          updatedAt: new Date(),
        })
        em.persist(expert)
      },
      () => stageSpecializationReplace(em, expertId, scope, codes),
    ], { transaction: true })
    // The flushed entity may hold ciphertext; re-read decrypted for the snapshot.
    const saved = (await loadExpert(em, expertId, scope)) ?? expert
    await emitSideEffects(ctx, 'created', saved, scope)
    return serializeExpert(saved, codes)
  },
  captureAfter: (_input, result) => result,
  buildLog: async ({ result }) => {
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('experts.audit.create', 'Create expert'),
      resourceKind: 'experts.expert',
      resourceId: result.id,
      tenantId: result.tenantId,
      organizationId: result.organizationId,
      snapshotAfter: result,
    }
  },
  async undo({ logEntry, ctx }) {
    const snapshot = logEntry.snapshotAfter as SerializedExpert | undefined
    const id = snapshot?.id ?? logEntry.resourceId
    if (!id) throw new Error('[internal] Missing expert id for undo')
    const scope = resolveUndoScope(ctx, snapshot)
    const de = ctx.container.resolve('dataEngine') as DataEngine
    const removed = await de.deleteOrmEntity({
      entity: Expert,
      where: { id, ...scopeWhere(scope) } as FilterQuery<Expert>,
      soft: true,
      softDeleteField: 'deletedAt',
    })
    if (removed) await emitSideEffects(ctx, 'deleted', removed, scope, true)
  },
}

const updateExpertCommand: CommandHandler<Record<string, unknown>, SerializedExpert> = {
  id: 'experts.experts.update',
  isUndoable: true,
  async prepare(rawInput, ctx) {
    const parsed = expertUpdateSchema.parse(rawInput)
    const scope = ensureScope(ctx)
    const em = ctx.container.resolve('em') as EntityManager
    const existing = await loadExpert(em, parsed.id, scope)
    if (!existing) return expertNotFound()
    return { before: serializeExpert(existing, await loadSpecializationCodes(em, parsed.id, scope)) }
  },
  async execute(rawInput, ctx) {
    const parsed = expertUpdateSchema.parse(rawInput)
    const scope = ensureScope(ctx)
    const em = (ctx.container.resolve('em') as EntityManager).fork()
    const expert = await loadExpert(em, parsed.id, scope)
    if (!expert) return expertNotFound()
    await withAtomicFlush(em, [
      () => {
        applyExpertUpdate(expert, parsed)
        expert.updatedAt = new Date()
        em.persist(expert)
      },
      async () => {
        if (parsed.specializations !== undefined) {
          await stageSpecializationReplace(em, parsed.id, scope, parsed.specializations)
        }
      },
    ], { transaction: true })
    const saved = (await loadExpert(em, parsed.id, scope)) ?? expert
    await emitSideEffects(ctx, 'updated', saved, scope)
    return serializeExpert(saved, await loadSpecializationCodes(em, parsed.id, scope))
  },
  captureAfter: (_input, result) => result,
  buildLog: async ({ result, snapshots }) => {
    const { translate } = await resolveTranslations()
    const before = snapshots.before as SerializedExpert | undefined
    return {
      actionLabel: translate('experts.audit.update', 'Update expert'),
      resourceKind: 'experts.expert',
      resourceId: result.id,
      tenantId: result.tenantId,
      organizationId: result.organizationId,
      changes: buildChanges(
        (before ?? null) as Record<string, unknown> | null,
        result as unknown as Record<string, unknown>,
        [...TRACKED_FIELDS],
      ),
      snapshotBefore: before ?? null,
      snapshotAfter: result,
    }
  },
  async undo({ logEntry, ctx }) {
    const before = logEntry.snapshotBefore as SerializedExpert | undefined
    if (!before?.id) throw new Error('[internal] Missing previous expert snapshot for undo')
    const scope = resolveUndoScope(ctx, before)
    const restored = await restoreFromSnapshot(ctx, before, scope)
    await emitSideEffects(ctx, 'updated', restored, scope, true)
  },
}

const deleteExpertCommand: CommandHandler<{ body?: Record<string, unknown>; query?: Record<string, unknown> }, Expert> = {
  id: 'experts.experts.delete',
  isUndoable: true,
  async prepare(input, ctx) {
    const id = requireId(input, 'Expert id required')
    const scope = ensureScope(ctx)
    const em = ctx.container.resolve('em') as EntityManager
    const existing = await loadExpert(em, id, scope)
    if (!existing) return {}
    return { before: serializeExpert(existing, await loadSpecializationCodes(em, id, scope)) }
  },
  async execute(input, ctx) {
    const id = requireId(input, 'Expert id required')
    const scope = ensureScope(ctx)
    const de = ctx.container.resolve('dataEngine') as DataEngine
    // Specialization rows stay in place: list reads exclude soft-deleted experts, and
    // undo restores the profile together with its original set.
    const expert = await de.deleteOrmEntity({
      entity: Expert,
      where: { id, ...scopeWhere(scope), deletedAt: null } as FilterQuery<Expert>,
      soft: true,
      softDeleteField: 'deletedAt',
    })
    if (!expert) return expertNotFound()
    await emitSideEffects(ctx, 'deleted', expert, scope)
    return expert
  },
  buildLog: async ({ snapshots, input }) => {
    const { translate } = await resolveTranslations()
    const before = snapshots.before as SerializedExpert | undefined
    return {
      actionLabel: translate('experts.audit.delete', 'Delete expert'),
      resourceKind: 'experts.expert',
      resourceId: requireId(input, 'Expert id required'),
      tenantId: before?.tenantId ?? null,
      organizationId: before?.organizationId ?? null,
      snapshotBefore: before ?? null,
    }
  },
  async undo({ logEntry, ctx }) {
    const before = logEntry.snapshotBefore as SerializedExpert | undefined
    if (!before?.id) throw new Error('[internal] Missing expert snapshot for undo')
    const scope = resolveUndoScope(ctx, before)
    const restored = await restoreFromSnapshot(ctx, before, scope)
    await emitSideEffects(ctx, 'updated', restored, scope, true)
  },
}

registerCommand(createExpertCommand)
registerCommand(updateExpertCommand)
registerCommand(deleteExpertCommand)
