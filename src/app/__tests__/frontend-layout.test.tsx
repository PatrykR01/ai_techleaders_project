import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, jest } from '@jest/globals'

const h: Record<string, any> = {}
class Organization {}
class CustomerUser {}

jest.mock('next/headers', () => ({ headers: async () => ({ get: () => h.nextUrl }) }))
jest.mock('next/link', () => ({ __esModule: true, default: ({ href, children }: any) => <a href={href}>{children}</a> }))
jest.mock('@open-mercato/ui/portal/PortalLayoutShell', () => ({ PortalLayoutShell: (props: any) => { h.shell = props; return <div data-testid="shell">{props.children}</div> } }))
jest.mock('@open-mercato/core/modules/customer_accounts/lib/customerAuthServer', () => ({ getCustomerAuthFromCookies: async () => h.customerAuth }))
jest.mock('@open-mercato/core/modules/directory/data/entities', () => ({ Organization }))
jest.mock('@open-mercato/core/modules/customer_accounts/data/entities', () => ({ CustomerUser }))
jest.mock('@open-mercato/core/modules/feature_toggles/lib/feature-flag-check', () => ({ FeatureTogglesService: class {} }))
jest.mock('@open-mercato/ui/backend/detail', () => ({ AccessDeniedMessage: ({ label, action }: any) => <div data-testid="denied" data-label={label}>{action}</div> }))
jest.mock('@open-mercato/shared/lib/i18n/server', () => ({ resolveTranslations: async () => ({ translate: (_k: string, f: string) => f, t: (_k: string, f: string) => f }) }))
jest.mock('@open-mercato/shared/lib/di/container', () => ({
  createRequestContainer: async () => {
    if (h.containerError) throw h.containerError
    return {
      resolve: (name: string) =>
        name === 'em'
          ? {
              findOne: async (entity: unknown, where: any) => {
                if (entity === CustomerUser) return h.user
                if (where && 'id' in where) return h.authOrg
                return h.slugOrg
              },
            }
          : { getBoolConfig: async () => { if (h.toggleError) throw h.toggleError; return h.toggle } },
    }
  },
}))

import FrontendLayout from '../(frontend)/layout'

const render = async () => renderToStaticMarkup(await FrontendLayout({ children: <p>child</p> }))
const customer = { sub: 'c1', orgId: 'org-1', tenantId: 't-auth', email: 'c@x.dev', displayName: 'Cust' }

beforeEach(() => {
  Object.assign(h, {
    nextUrl: '/acme/portal/login',
    customerAuth: null,
    authOrg: null,
    slugOrg: { id: 'org-1', name: 'Acme', tenant: 't-1' },
    user: null,
    toggle: { ok: true, value: true },
    toggleError: null,
    containerError: null,
    shell: null,
  })
})

describe('frontend layout', () => {
  it('passes non-portal routes straight through, defaulting the path and ignoring query strings', async () => {
    h.nextUrl = null
    expect(await render()).toBe('<p>child</p>')
    h.nextUrl = '/blog/1?portal=1'
    expect(await render()).toBe('<p>child</p>')
  })

  describe('anonymous visitors', () => {
    it('renders the public chrome for a public route and resolves the org by slug', async () => {
      await render()
      expect(h.shell).toMatchObject({ orgSlug: 'acme', organizationName: 'Acme', tenantId: 't-1', organizationId: 'org-1', authenticated: false, userName: null, userEmail: null, customerAuth: null })
    })

    it.each([
      ['an object tenant with id', { id: 't-obj' }, 't-obj'],
      ['an object tenant without id', {}, null],
      ['a missing tenant', undefined, null],
    ])('derives the tenant id from %s', async (_label, tenant, expected) => {
      h.slugOrg = { id: 'org-1', name: 'Acme', tenant }
      await render()
      expect(h.shell.tenantId).toBe(expected)
    })

    it('treats the portal root and trailing slash as public, and private routes as renderable when anonymous', async () => {
      for (const path of ['/acme/portal', '/acme/portal/', '/acme/portal/orders', '/acme/portal/signup', '/acme/portal/reset-password']) {
        h.nextUrl = path
        await render()
        expect(h.shell.authenticated).toBe(false)
      }
    })

    it('renders with empty org data when the slug is unknown, skipping the feature toggle', async () => {
      h.slugOrg = null
      await render()
      expect(h.shell).toMatchObject({ organizationName: null, tenantId: null, organizationId: null })
    })

    it('shows the unavailable page when the tenant disabled the portal', async () => {
      h.toggle = { ok: true, value: false }
      expect(await render()).toContain('Portal Not Available')
    })

    it('keeps the portal on for failed or true toggle lookups', async () => {
      h.toggle = { ok: false, value: false }
      expect(await render()).toContain('data-testid="shell"')
      h.toggle = { ok: true, value: true }
      expect(await render()).toContain('data-testid="shell"')
    })
  })

  describe('signed-in customers', () => {
    beforeEach(() => {
      h.customerAuth = customer
      h.authOrg = { id: 'org-1', name: 'Acme' }
      h.nextUrl = '/acme/portal/orders'
    })

    it('renders the authenticated chrome with the stored user profile', async () => {
      h.user = { displayName: 'Stored Name', email: 'stored@x.dev' }
      await render()
      expect(h.shell).toMatchObject({ authenticated: true, userName: 'Stored Name', userEmail: 'stored@x.dev', tenantId: 't-auth', organizationId: 'org-1', customerAuth: customer })
    })

    it('falls back to session details for a sparse or missing user record', async () => {
      h.user = { displayName: '', email: '' }
      await render()
      expect(h.shell).toMatchObject({ userName: 'c@x.dev', userEmail: 'c@x.dev' })
      h.user = null
      await render()
      expect(h.shell).toMatchObject({ userName: 'Cust', userEmail: 'c@x.dev' })
      h.customerAuth = { ...customer, displayName: undefined }
      await render()
      expect(h.shell.userName).toBe('c@x.dev')
    })

    it('denies a session bound to a different organization on private routes', async () => {
      h.authOrg = null
      expect(await render()).toContain('data-testid="denied"')
      h.authOrg = { id: 'org-2' }
      expect(await render()).toContain('data-testid="denied"')
    })

    it('shows the public chrome on public routes for sessions of another organization', async () => {
      h.authOrg = null
      h.nextUrl = '/acme/portal/login'
      await render()
      expect(h.shell).toMatchObject({ authenticated: false, customerAuth: null, userName: null, organizationId: 'org-1' })
    })

    it('keeps the session on the portal root, but not on other public routes', async () => {
      h.nextUrl = '/acme/portal'
      await render()
      expect(h.shell).toMatchObject({ authenticated: true, customerAuth: customer })
      h.nextUrl = '/acme/portal/login'
      await render()
      expect(h.shell).toMatchObject({ authenticated: false, customerAuth: null, userName: null, userEmail: null })
    })

    it('does not consult the toggle service when access is denied', async () => {
      h.authOrg = null
      h.toggle = { ok: true, value: false }
      expect(await render()).toContain('data-testid="denied"')
    })
  })

  describe('infrastructure failures', () => {
    it('lets anonymous visitors through with an empty org', async () => {
      h.containerError = new Error('db down')
      await render()
      expect(h.shell).toMatchObject({ organizationId: null, authenticated: false })
    })

    it('denies signed-in customers on private routes when the org cannot be resolved', async () => {
      h.containerError = new Error('db down')
      h.customerAuth = customer
      h.nextUrl = '/acme/portal/orders'
      expect(await render()).toContain('data-testid="denied"')
    })

    it('lets signed-in customers on public routes through without chrome', async () => {
      h.containerError = new Error('db down')
      h.customerAuth = customer
      await render()
      expect(h.shell).toMatchObject({ authenticated: false, userName: null })
    })

    it('uses session details when a later lookup fails after the organization matched', async () => {
      h.customerAuth = customer
      h.authOrg = { id: 'org-1', name: 'Acme' }
      h.nextUrl = '/acme/portal/orders'
      h.toggleError = new Error('toggle failure')
      await render()
      expect(h.shell).toMatchObject({ authenticated: true, userName: 'Cust', userEmail: 'c@x.dev' })
      h.customerAuth = { ...customer, displayName: undefined }
      await render()
      expect(h.shell.userName).toBe('c@x.dev')
    })
  })
})
