import { describe, expect, it, jest, beforeEach } from '@jest/globals'

const ensureRoles = jest.fn<(...args: unknown[]) => Promise<void>>()
jest.mock('@open-mercato/core/modules/auth/lib/setup-app', () => ({ ensureRoles: (...a: unknown[]) => ensureRoles(...a) }))

import features from '../acl'
import eventsConfig, { emitB2gClientsEvent } from '../events'
import { metadata } from '../index'
import setup from '../setup'
import { PCC_ROLES, PCC_ROLE_NAMES } from '../lib/roles'
import { recipientKindLabel, recipientKindOptions } from '../lib/recipientKinds'
import { RECIPIENT_KINDS } from '../data/validators'
import {
  b2gClientsTag,
  buildB2gClientsCrudOpenApi,
  createB2gPagedListResponseSchema,
} from '../api/openapi'
import { z } from 'zod'

describe('acl features', () => {
  it('declares view and manage features per entity, manage depending on view', () => {
    const ids = features.map((f) => f.id)
    expect(ids).toEqual([
      'b2g_clients.buyers.view',
      'b2g_clients.buyers.manage',
      'b2g_clients.recipients.view',
      'b2g_clients.recipients.manage',
    ])
    expect(features.find((f) => f.id === 'b2g_clients.buyers.manage')?.dependsOn).toEqual(['b2g_clients.buyers.view'])
    expect(features.find((f) => f.id === 'b2g_clients.recipients.manage')?.dependsOn).toEqual([
      'b2g_clients.recipients.view',
      'b2g_clients.buyers.view',
    ])
    expect(features.every((f) => f.module === 'b2g_clients')).toBe(true)
  })
})

describe('events', () => {
  it('exposes the module event config and emitter', () => {
    expect(eventsConfig).toBeDefined()
    expect(typeof emitB2gClientsEvent).toBe('function')
    const ids = (eventsConfig as { events: Array<{ id: string }> }).events.map((e) => e.id)
    expect(ids).toEqual(
      expect.arrayContaining([
        'b2g_clients.buyer.created',
        'b2g_clients.buyer.updated',
        'b2g_clients.buyer.deleted',
        'b2g_clients.recipient.created',
        'b2g_clients.recipient.updated',
        'b2g_clients.recipient.deleted',
      ]),
    )
  })
})

describe('module metadata', () => {
  it('identifies the module', () => {
    expect(metadata.name).toBe('b2g_clients')
    expect(metadata.version).toBe('0.1.0')
  })
})

describe('roles', () => {
  it('lists the three PCC roles', () => {
    expect(PCC_ROLES).toEqual({ official: 'b2g_official', expert: 'expert', backoffice: 'pcc_backoffice' })
    expect(PCC_ROLE_NAMES).toEqual(['b2g_official', 'expert', 'pcc_backoffice'])
  })
})

describe('setup', () => {
  beforeEach(() => {
  ensureRoles.mockReset()
})

  it('grants features by feature id, never by role-name checks', () => {
    expect(setup.defaultRoleFeatures?.employee).toEqual(['b2g_clients.buyers.view', 'b2g_clients.recipients.view'])
    expect(setup.defaultRoleFeatures?.pcc_backoffice).toEqual(['b2g_clients.*'])
    expect(setup.defaultRoleFeatures?.admin).toEqual(['b2g_clients.*'])
    expect(setup.defaultRoleFeatures?.superadmin).toEqual(['b2g_clients.*'])
  })

  it('seeds PCC roles idempotently for the tenant', async () => {
    const em = {}
    await setup.seedDefaults?.({ em, tenantId: 't-1' } as never)
    expect(ensureRoles).toHaveBeenCalledWith(em, { roleNames: PCC_ROLE_NAMES, tenantId: 't-1' })
  })
})

describe('recipient kinds', () => {
  it('labels through the translator with the kind as fallback', () => {
    const t = jest.fn((key: string, fallback?: string) => `${key}|${fallback}`)
    expect(recipientKindLabel(t, 'school')).toBe('b2g_clients.recipients.kind.school|school')
  })

  it('builds one option per kind', () => {
    const options = recipientKindOptions((key) => key)
    expect(options.map((o) => o.value)).toEqual([...RECIPIENT_KINDS])
    expect(options[0].label).toBe(`b2g_clients.recipients.kind.${RECIPIENT_KINDS[0]}`)
  })
})

describe('openapi helpers', () => {
  it('exposes the tag and builds a paged list schema', () => {
    expect(b2gClientsTag).toBe('B2G Clients')
    const schema = createB2gPagedListResponseSchema(z.object({ id: z.string() }))
    expect(schema.safeParse({ items: [{ id: 'a' }], total: 1, page: 1, pageSize: 10, totalPages: 1 }).success).toBe(true)
  })

  it('builds CRUD OpenAPI docs with a scoped list description', () => {
    const docs = buildB2gClientsCrudOpenApi({
      resourceName: 'Buyer',
      pluralName: 'Buyers',
      querySchema: z.object({}),
      listResponseSchema: z.object({ items: z.array(z.object({ id: z.string() })) }),
    } as never)
    expect(JSON.stringify(docs)).toContain('buyers in the current tenant/organization scope')
  })
})
