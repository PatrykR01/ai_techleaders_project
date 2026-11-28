import { describe, expect, it } from '@jest/globals'
import { z } from 'zod'
import features from '../acl'
import eventsConfig, { emitExpertsEvent } from '../events'
import { metadata } from '../index'
import setup from '../setup'
import { buildExpertsCrudOpenApi, createExpertsPagedListResponseSchema, expertsTag } from '../api/openapi'
import { ensureScope, resolveUndoScope } from '../lib/scope'
import { specializationLabel, specializationOptions } from '../lib/specializations'
import { EXPERT_SPECIALIZATIONS, expertCreateSchema, expertUpdateSchema, parseIdList } from '../data/validators'
import { attachSpecializations, buildExpertFilters, NO_MATCH_ID, toExpertListItem } from '../lib/listing'
import { expertListSchema } from '../data/validators'

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'

describe('module descriptors', () => {
  it('declares view/manage features with a dependency', () => {
    expect(features.map((f) => f.id)).toEqual(['experts.profiles.view', 'experts.profiles.manage'])
    expect(features[1].dependsOn).toEqual(['experts.profiles.view'])
  })

  it('declares events and metadata', () => {
    expect(typeof emitExpertsEvent).toBe('function')
    const ids = (eventsConfig as { events: Array<{ id: string }> }).events.map((e) => e.id)
    expect(ids).toEqual(['experts.expert.created', 'experts.expert.updated', 'experts.expert.deleted'])
    expect(metadata.name).toBe('experts')
  })

  it('grants features, never role-name checks', () => {
    expect(setup.defaultRoleFeatures?.employee).toEqual(['experts.profiles.view'])
    expect(setup.defaultRoleFeatures?.pcc_backoffice).toEqual(['experts.*'])
    expect(setup.defaultRoleFeatures?.expert).toEqual(['experts.profiles.view'])
  })

  it('builds OpenAPI helpers', () => {
    expect(expertsTag).toBe('Experts')
    expect(createExpertsPagedListResponseSchema(z.object({ id: z.string() }))).toBeDefined()
    const docs = buildExpertsCrudOpenApi({
      resourceName: 'Expert',
      pluralName: 'Experts',
      querySchema: z.object({}),
      listResponseSchema: z.object({ items: z.array(z.object({ id: z.string() })) }),
    } as never)
    expect(JSON.stringify(docs)).toContain('experts in the current tenant/organization scope')
  })
})

describe('scope', () => {
  it('derives and fails closed', () => {
    expect(ensureScope({ auth: { tenantId: 't', orgId: 'o1' }, selectedOrganizationId: 'o2' } as never)).toEqual({ tenantId: 't', organizationId: 'o2' })
    expect(ensureScope({ auth: { tenantId: 't', orgId: 'o1' } } as never)).toEqual({ tenantId: 't', organizationId: 'o1' })
    expect(() => ensureScope({} as never)).toThrow()
    expect(() => ensureScope({ auth: { tenantId: 't' } } as never)).toThrow()
  })

  it('resolves undo scope', () => {
    const ctx = { auth: { tenantId: 't', orgId: 'o1' }, organizationIds: ['o1', 'o3'] } as never
    expect(resolveUndoScope(ctx)).toEqual({ tenantId: 't', organizationId: 'o1' })
    expect(resolveUndoScope(ctx, { tenantId: null, organizationId: null }).organizationId).toBe('o1')
    expect(resolveUndoScope(ctx, { tenantId: 't', organizationId: 'o3' }).organizationId).toBe('o3')
    expect(() => resolveUndoScope(ctx, { tenantId: 'x', organizationId: 'o1' })).toThrow()
    expect(() => resolveUndoScope(ctx, { tenantId: 't', organizationId: 'o9' })).toThrow()
    expect(resolveUndoScope({ auth: { tenantId: 't', orgId: 'o1' } } as never, { tenantId: 't', organizationId: 'o9' }).organizationId).toBe('o9')
    expect(resolveUndoScope({ auth: { tenantId: 't', orgId: 'o1' }, organizationIds: [] } as never, { tenantId: 't', organizationId: 'o9' }).organizationId).toBe('o9')
  })
})

describe('specializations labels', () => {
  it('labels through the translator and lists every option', () => {
    expect(specializationLabel((k, f) => `${k}|${f}`, 'kpa')).toBe('experts.specializations.kpa|kpa')
    expect(specializationOptions((k) => k).map((o) => o.value)).toEqual([...EXPERT_SPECIALIZATIONS])
  })
})

describe('validators', () => {
  it('clears blanks and null, lowercases email, rejects bad email', () => {
    const parsed = expertCreateSchema.parse({ display_name: ' Jan ', academic_title: '  ', email: ' A@B.PL ', phone: null, bio: ' x ' })
    expect(parsed).toMatchObject({ display_name: 'Jan', academic_title: null, email: 'a@b.pl', phone: null, bio: 'x' })
    expect(expertCreateSchema.parse({ display_name: 'J', email: null }).email).toBeNull()
    expect(expertCreateSchema.parse({ display_name: 'J', email: '  ' }).email).toBeNull()
    expect(expertCreateSchema.safeParse({ display_name: 'J', email: 'nope' }).success).toBe(false)
    expect(expertCreateSchema.safeParse({ display_name: 'J', academic_title: 'x'.repeat(61) }).success).toBe(false)
  })

  it('allows partial updates', () => {
    expect(expertUpdateSchema.parse({ id: A, display_name: 'N' }).display_name).toBe('N')
    expect(expertUpdateSchema.safeParse({ display_name: 'N' }).success).toBe(false)
  })

  it('parses id lists', () => {
    expect(parseIdList(undefined)).toBeNull()
    expect(parseIdList(`${A},${B}`)).toEqual([A, B])
    expect(() => parseIdList('nope')).toThrow()
  })
})

describe('listing helpers', () => {
  const q = (v: Record<string, unknown>) => expertListSchema.parse(v)

  it('builds filters from ids, id, specialization set, active flag and search', () => {
    expect(buildExpertFilters(q({}), null)).toEqual({})
    expect(buildExpertFilters(q({ ids: `${A},${B}` }), null)).toEqual({ id: { $in: [A, B] } })
    expect(buildExpertFilters(q({ id: A }), null)).toEqual({ id: { $in: [A] } })
    expect(buildExpertFilters(q({ ids: `${A},${B}`, id: A }), null)).toEqual({ id: { $in: [A] } })
    expect(buildExpertFilters(q({}), [A, B])).toEqual({ id: { $in: [A, B] } })
    expect(buildExpertFilters(q({ ids: `${A},${B}` }), [B])).toEqual({ id: { $in: [B] } })
    expect(buildExpertFilters(q({ ids: A }), [B])).toEqual({ id: { $in: [NO_MATCH_ID] } })
    expect(buildExpertFilters(q({ isActive: 'true', search: '50%' }), null)).toEqual({ is_active: true, display_name: { $ilike: '%50\\%%' } })
    expect(buildExpertFilters(q({ isActive: 'false' }), null)).toEqual({ is_active: false })
  })

  it('maps rows with defaults and timestamps', () => {
    expect(toExpertListItem({ id: 1, display_name: undefined, is_active: 'true', created_at: new Date('2026-01-01T00:00:00Z'), updated_at: '2026-01-02T00:00:00Z' })).toMatchObject({
      id: '1', display_name: '', is_active: true, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z', specializations: [],
    })
    expect(toExpertListItem({ id: 'x', is_active: true, created_at: new Date('x'), updated_at: 'bad', email: 'e', phone: '', bio: 'b', academic_title: 'dr' })).toMatchObject({
      createdAt: null, updatedAt: null, email: 'e', phone: null, bio: 'b', academic_title: 'dr', is_active: true,
    })
    expect(toExpertListItem({ id: 'x', is_active: false, created_at: 5, updated_at: {} })).toMatchObject({ createdAt: '1970-01-01T00:00:00.005Z', updatedAt: null, is_active: false })
  })

  it('attaches sorted specializations, skipping empty lists', async () => {
    const items = [toExpertListItem({ id: A }), toExpertListItem({ id: B })]
    await attachSpecializations(items, async () => [
      { expertId: A, code: 'education' },
      { expertId: A, code: 'kpa' },
    ])
    expect(items.map((i) => i.specializations)).toEqual([['kpa', 'education'], []])
    let called = false
    await attachSpecializations([], async () => {
      called = true
      return []
    })
    expect(called).toBe(false)
  })
})
