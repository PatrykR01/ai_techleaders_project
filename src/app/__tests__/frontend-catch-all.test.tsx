import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, jest } from '@jest/globals'

class NavSignal extends Error {
  constructor(public readonly kind: 'notFound' | 'redirect', public readonly to?: string) {
    super(`${kind}:${to ?? ''}`)
  }
}
const h: Record<string, any> = {}
const bootstrap = jest.fn()
const createRequestContainer = jest.fn(async () => ({
  resolve: (name: string) =>
    name === 'em'
      ? { findOne: async (_entity: unknown, where: unknown) => { h.findWhere = where; return h.org } }
      : name === 'customerRbacService'
        ? { userHasAllFeatures: async (...a: unknown[]) => { h.customerArgs = a; return h.customerOk } }
        : { userHasAllFeatures: async (...a: unknown[]) => { h.staffArgs = a; return h.staffOk } },
}))
const middlewareSpy = jest.fn<(input: any) => Promise<string | null>>(async () => h.middleware)

jest.mock('next/navigation', () => ({
  notFound: () => { throw new NavSignal('notFound') },
  redirect: (to: string) => { throw new NavSignal('redirect', to) },
}))
jest.mock('next/link', () => ({ __esModule: true, default: ({ href, children }: any) => <a href={href}>{children}</a> }))
jest.mock('@open-mercato/shared/modules/registry', () => ({
  findRouteManifestMatch: () => h.match,
  getFrontendRouteManifests: () => ['manifest'],
  registerFrontendRouteManifests: (...a: unknown[]) => { h.registered = a },
}))
jest.mock('@/.mercato/generated/frontend-routes.generated', () => ({ frontendRoutes: ['route'] }))
jest.mock('@/.mercato/generated/frontend-middleware.generated', () => ({ frontendMiddlewareEntries: ['mw'] }))
jest.mock('@/bootstrap', () => ({ bootstrap: () => bootstrap() }))
jest.mock('@open-mercato/shared/lib/auth/server', () => ({ getAuthFromCookies: async () => h.auth }))
jest.mock('@open-mercato/core/modules/customer_accounts/lib/customerAuthServer', () => ({ getCustomerAuthFromCookies: async () => h.customerAuth }))
jest.mock('@open-mercato/ui/backend/detail', () => ({ AccessDeniedMessage: ({ label, action }: any) => <div data-testid="denied" data-label={label}>{action}</div> }))
jest.mock('@open-mercato/shared/lib/di/container', () => ({ createRequestContainer: () => createRequestContainer() }))
jest.mock('@open-mercato/shared/lib/i18n/server', () => ({ resolveTranslations: async () => ({ translate: (_k: string, f: string) => f }) }))
jest.mock('@open-mercato/core/modules/directory/data/entities', () => ({ Organization: class Organization {} }))
jest.mock('@/lib/metadata', () => ({ resolveLocalizedTitleMetadata: async (input: unknown) => ({ meta: input }) }))
jest.mock('@open-mercato/shared/lib/middleware/page-executor', () => ({ resolvePageMiddlewareRedirect: (input: unknown) => middlewareSpy(input) }))

import SiteCatchAll, { generateMetadata } from '../(frontend)/[...slug]/page'

const Page = ({ params }: { params: unknown }) => <main data-testid="page" data-params={JSON.stringify(params)} />
const route = (extra: Record<string, unknown> = {}) => ({ title: 'T', titleKey: 'k', load: async () => Page, ...extra })
const props = (slug?: string[]) => ({ params: Promise.resolve({ slug }) }) as never

async function nav(fn: () => Promise<unknown>) {
  try {
    return { result: (await fn()) as React.ReactElement }
  } catch (error) {
    if (error instanceof NavSignal) return { signal: error }
    throw error
  }
}
const html = (el: unknown) => renderToStaticMarkup(el as React.ReactElement)

beforeEach(() => {
  jest.clearAllMocks()
  Object.assign(h, {
    match: { route: route(), params: { id: '1' } },
    auth: { sub: 'u1', orgId: 'o1', tenantId: 't1', roles: ['admin'] },
    customerAuth: { sub: 'c1', orgId: 'org-1', tenantId: 't1' },
    org: { id: 'org-1' },
    customerOk: true,
    staffOk: true,
    middleware: null,
  })
})

describe('frontend catch-all page', () => {
  it('registers the generated routes at import time', () => {
    expect(h.registered).toEqual([['route']])
  })

  it('builds metadata only for known routes', async () => {
    expect(await generateMetadata(props(['a']))).toEqual({ meta: { title: 'T', titleKey: 'k' } })
    expect(await generateMetadata(props())).toEqual({ meta: { title: 'T', titleKey: 'k' } })
    h.match = null
    expect(await generateMetadata(props(['x']))).toEqual({})
  })

  it('404s for unknown routes', async () => {
    h.match = null
    expect((await nav(() => SiteCatchAll(props(['x'])))).signal?.kind).toBe('notFound')
  })

  it('renders public routes without any gate, and treats an empty slug as the root', async () => {
    expect(html((await nav(() => SiteCatchAll(props(['pub'])))).result)).toContain('data-params="{&quot;id&quot;:&quot;1&quot;}"')
    await nav(() => SiteCatchAll(props()))
    expect(middlewareSpy.mock.calls.at(-1)![0].context.pathname).toBe('/')
  })

  describe('staff gate', () => {
    beforeEach(() => {
      h.match = { route: route({ requireAuth: true }), params: {} }
    })

    it('redirects anonymous visitors to the session refresh', async () => {
      h.auth = null
      expect((await nav(() => SiteCatchAll(props(['a b'])))).signal).toMatchObject({ to: '/api/auth/session/refresh?redirect=%2Fa%20b' })
    })

    it('enforces roles, tolerating users and routes without them', async () => {
      h.match = { route: route({ requireAuth: true, requireRoles: ['owner'] }), params: {} }
      expect(html((await nav(() => SiteCatchAll(props(['r'])))).result)).toContain('data-testid="denied"')
      h.auth = { sub: 'u1' }
      expect(html((await nav(() => SiteCatchAll(props(['r'])))).result)).toContain('data-testid="denied"')
      h.auth = { sub: 'u1', roles: ['owner'] }
      expect(html((await nav(() => SiteCatchAll(props(['r'])))).result)).toContain('data-testid="page"')
    })

    it('checks features against the session scope, bootstrapping the container lazily', async () => {
      h.match = { route: route({ requireAuth: true, requireFeatures: ['x.view'] }), params: {} }
      expect(html((await nav(() => SiteCatchAll(props(['f'])))).result)).toContain('data-testid="page"')
      expect(h.staffArgs).toEqual(['u1', ['x.view'], { tenantId: 't1', organizationId: 'o1' }])
      expect(bootstrap).toHaveBeenCalled()
      h.staffOk = false
      expect(html((await nav(() => SiteCatchAll(props(['f'])))).result)).toContain('data-testid="denied"')
    })

    it('skips the container for an empty feature list', async () => {
      h.match = { route: route({ requireAuth: true, requireFeatures: [] }), params: {} }
      await nav(() => SiteCatchAll(props(['f'])))
      expect(createRequestContainer).not.toHaveBeenCalled()
    })
  })

  it('applies middleware redirects and shares one lazily created container', async () => {
    h.middleware = '/somewhere'
    expect((await nav(() => SiteCatchAll(props(['m'])))).signal).toMatchObject({ to: '/somewhere' })
    h.middleware = null
    middlewareSpy.mockImplementationOnce(async (input: any) => {
      const a = await input.context.ensureContainer()
      expect(await input.context.ensureContainer()).toBe(a)
      return null
    })
    await nav(() => SiteCatchAll(props(['m'])))
    expect(createRequestContainer).toHaveBeenCalledTimes(1)
  })

  describe('customer portal gate', () => {
    beforeEach(() => {
      h.match = { route: route({ requireCustomerAuth: true }), params: {} }
    })

    it('redirects anonymous customers to the organization portal login', async () => {
      h.customerAuth = null
      expect((await nav(() => SiteCatchAll(props(['acme', 'portal'])))).signal).toMatchObject({ to: '/acme/portal/login' })
      expect((await nav(() => SiteCatchAll(props()))).signal).toMatchObject({ to: '//portal/login' })
    })

    it('renders for a customer of the addressed organization', async () => {
      expect(html((await nav(() => SiteCatchAll(props(['acme', 'portal'])))).result)).toContain('data-testid="page"')
      expect(h.findWhere).toEqual({ id: 'org-1', slug: 'acme', deletedAt: null })
    })

    it('denies access when the organization is missing, empty-slugged or belongs to someone else', async () => {
      h.org = null
      expect(html((await nav(() => SiteCatchAll(props(['acme'])))).result)).toContain('data-testid="denied"')
      h.org = { id: 'org-2' }
      expect(html((await nav(() => SiteCatchAll(props(['acme'])))).result)).toContain('data-testid="denied"')
      h.org = { id: 'org-1' }
      h.findWhere = undefined
      expect(html((await nav(() => SiteCatchAll(props()))).result)).toContain('data-testid="denied"')
      expect(h.findWhere).toBeUndefined()
    })

    it('checks customer features when the route requires them', async () => {
      h.match = { route: route({ requireCustomerAuth: true, requireCustomerFeatures: [] }), params: {} }
      expect(html((await nav(() => SiteCatchAll(props(['acme'])))).result)).toContain('data-testid="page"')
      h.match = { route: route({ requireCustomerAuth: true, requireCustomerFeatures: ['portal.view'] }), params: {} }
      expect(html((await nav(() => SiteCatchAll(props(['acme'])))).result)).toContain('data-testid="page"')
      expect(h.customerArgs).toEqual(['c1', ['portal.view'], { tenantId: 't1', organizationId: 'org-1' }])
      h.customerOk = false
      expect(html((await nav(() => SiteCatchAll(props(['acme'])))).result)).toContain('data-testid="denied"')
    })
  })
})
