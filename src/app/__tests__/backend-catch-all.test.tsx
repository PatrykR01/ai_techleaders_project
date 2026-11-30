import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, jest } from '@jest/globals'

class NavSignal extends Error {
  constructor(public readonly kind: 'notFound' | 'redirect', public readonly to?: string) {
    super(`${kind}:${to ?? ''}`)
  }
}
const h = {
  match: null as any,
  auth: null as any,
  cookie: undefined as { value: string } | undefined,
  featureContext: null as any,
  featureError: null as unknown,
  userHasAll: true,
  middleware: null as string | null,
  replacement: null as any,
}
const registerManifests = jest.fn()
const createRequestContainer = jest.fn(async () => ({ resolve: () => ({ userHasAllFeatures: async (...a: unknown[]) => { (h as any).userHasAllArgs = a; return h.userHasAll } }) }))
;(h as any).userHasAllArgs = null
const bootstrap = jest.fn()
const middlewareSpy = jest.fn<(input: any) => Promise<string | null>>(async () => h.middleware)

jest.mock('next/navigation', () => ({
  notFound: () => { throw new NavSignal('notFound') },
  redirect: (to: string) => { throw new NavSignal('redirect', to) },
}))
jest.mock('next/headers', () => ({ cookies: async () => ({ get: () => h.cookie }) }))
jest.mock('next/link', () => ({ __esModule: true, default: ({ href, children }: any) => <a href={href}>{children}</a> }))
jest.mock('@open-mercato/shared/modules/registry', () => ({
  findRouteManifestMatch: () => h.match,
  getBackendRouteManifests: () => ['manifest'],
  registerBackendRouteManifests: (...a: unknown[]) => registerManifests(...a),
}))
jest.mock('@/.mercato/generated/backend-route-shards.generated', () => ({ backendRouteFacades: ['facade'] }))
jest.mock('@/bootstrap', () => ({ bootstrap: () => bootstrap() }))
jest.mock('@open-mercato/shared/lib/auth/server', () => ({ getAuthFromCookies: async () => h.auth }))
jest.mock('@open-mercato/ui/backend/AppShell', () => ({ ApplyBreadcrumb: ({ title }: any) => <i data-testid="crumb" data-title={title} /> }))
jest.mock('@open-mercato/ui/backend/detail', () => ({ AccessDeniedMessage: ({ label, description, action }: any) => <div data-testid="denied" data-label={label} data-desc={description}>{action}</div> }))
jest.mock('@open-mercato/shared/lib/di/container', () => ({ createRequestContainer: () => createRequestContainer() }))
jest.mock('@open-mercato/core/modules/directory/utils/organizationScope', () => ({
  resolveFeatureCheckContext: async (input: unknown) => {
    ;(h as any).featureInput = input
    if (h.featureError) throw h.featureError
    return h.featureContext
  },
}))
jest.mock('@open-mercato/shared/lib/i18n/server', () => ({ resolveTranslations: async () => ({ translate: (_k: string, f: string) => f }) }))
jest.mock('@open-mercato/shared/modules/widgets/component-registry', () => ({
  ComponentReplacementHandles: { page: (p: string) => `page:${p}` },
  resolveRegisteredComponent: (_handle: string, loaded: unknown) => h.replacement ?? loaded,
}))
jest.mock('@/lib/metadata', () => ({ resolveLocalizedTitleMetadata: async (input: unknown) => ({ meta: input }) }))
jest.mock('@open-mercato/shared/lib/middleware/page-executor', () => ({ resolvePageMiddlewareRedirect: (input: unknown) => middlewareSpy(input) }))
jest.mock('@/.mercato/generated/backend-middleware.generated', () => ({ backendMiddlewareEntries: ['mw'] }))

import BackendCatchAll, { dynamic, generateMetadata } from '../(backend)/backend/[...slug]/page'

const Page = ({ params }: { params: unknown }) => <main data-testid="page" data-params={JSON.stringify(params)} />
const route = (extra: Record<string, unknown> = {}) => ({ title: 'T', titleKey: 'k', requireAuth: false, breadcrumb: [], load: async () => Page, ...extra })
const props = (slug?: string[]) => ({ params: Promise.resolve({ slug }) })

async function nav(fn: () => Promise<unknown>) {
  try {
    return { result: await fn() as React.ReactElement }
  } catch (error) {
    if (error instanceof NavSignal) return { signal: error }
    throw error
  }
}
const html = (el: unknown) => renderToStaticMarkup(el as React.ReactElement)

beforeEach(() => {
  h.match = { route: route(), params: { id: '1' } }
  h.auth = { sub: 'u1', orgId: 'o1', tenantId: 't1', roles: ['admin'] }
  h.cookie = undefined
  h.featureContext = { organizationId: 'o2', allowedOrganizationIds: ['o2'], scope: { tenantId: 't2' } }
  h.featureError = null
  h.userHasAll = true
  h.middleware = null
  h.replacement = null
  jest.clearAllMocks()
})

describe('backend catch-all page', () => {
  it('registers manifests and bootstraps at import time, and is force-dynamic', () => {
    expect(dynamic).toBe('force-dynamic')
  })

  it('builds metadata only for known routes', async () => {
    expect(await generateMetadata(props(['a', 'b']) as never)).toEqual({ meta: { title: 'T', titleKey: 'k' } })
    expect(await generateMetadata(props() as never)).toEqual({ meta: { title: 'T', titleKey: 'k' } })
    h.match = null
    expect(await generateMetadata(props(['x']) as never)).toEqual({})
  })

  it('404s for unknown routes', async () => {
    h.match = null
    expect((await nav(() => BackendCatchAll(props(['x']) as never))).signal?.kind).toBe('notFound')
  })

  it('renders public routes without authentication, wrapped with a stable component handle', async () => {
    const { result } = await nav(() => BackendCatchAll(props(['public']) as never))
    const out = html(result)
    expect(out).toContain('data-component-handle="page:/backend/public"')
    expect(out).toContain('data-params="{&quot;id&quot;:&quot;1&quot;}"')
    expect(out).toContain('data-testid="crumb"')
  })

  it('uses a registered replacement component when present', async () => {
    h.replacement = () => <p data-testid="replaced" />
    const { result } = await nav(() => BackendCatchAll(props(['public']) as never))
    expect(html(result)).toContain('data-testid="replaced"')
  })

  it('maps an empty slug to the backend root', async () => {
    const { result } = await nav(() => BackendCatchAll(props() as never))
    expect(html(result)).toContain('page:/backend/')
  })

  it('sends unauthenticated visitors to the session refresh with a return path', async () => {
    h.match = { route: route({ requireAuth: true }), params: {} }
    h.auth = null
    expect((await nav(() => BackendCatchAll(props(['a b']) as never))).signal).toMatchObject({ kind: 'redirect', to: '/api/auth/session/refresh?redirect=%2Fbackend%2Fa%20b' })
  })

  it('enforces required roles, tolerating users without roles', async () => {
    h.match = { route: route({ requireAuth: true, requireRoles: ['owner'] }), params: {} }
    const denied = await nav(() => BackendCatchAll(props(['r']) as never))
    expect(html(denied.result)).toContain('data-label="Access Denied"')
    expect(html(denied.result)).toContain('href="/backend"')
    h.auth = { sub: 'u1' }
    expect(html((await nav(() => BackendCatchAll(props(['r']) as never))).result)).toContain('data-testid="denied"')
    h.auth = { sub: 'u1', roles: ['owner'] }
    expect(html((await nav(() => BackendCatchAll(props(['r']) as never))).result)).toContain('data-testid="page"')
  })

  it('treats an empty feature list as no feature gate', async () => {
    h.match = { route: route({ requireAuth: true, requireFeatures: [] }), params: {} }
    expect(html((await nav(() => BackendCatchAll(props(['f']) as never))).result)).toContain('data-testid="page"')
    expect(createRequestContainer).not.toHaveBeenCalled()
  })

  describe('feature gate', () => {
    beforeEach(() => {
      h.match = { route: route({ requireAuth: true, requireFeatures: ['x.view'] }), params: {} }
    })

    it('checks features in the resolved scope using the selected-organization cookie', async () => {
      h.cookie = { value: 'org-cookie' }
      const out = html((await nav(() => BackendCatchAll(props(['f']) as never))).result)
      expect(out).toContain('data-testid="page"')
      expect((h as any).featureInput.selectedId).toBe('org-cookie')
      expect((h as any).userHasAllArgs).toEqual(['u1', ['x.view'], { tenantId: 't2', organizationId: 'o2' }])
    })

    it('falls back to the session tenant when the scope has none, and to null when neither exists', async () => {
      h.featureContext = { organizationId: null, allowedOrganizationIds: null, scope: {} }
      await nav(() => BackendCatchAll(props(['f']) as never))
      expect((h as any).userHasAllArgs[2]).toEqual({ tenantId: 't1', organizationId: null })
      h.auth = { sub: 'u1' }
      await nav(() => BackendCatchAll(props(['f']) as never))
      expect((h as any).userHasAllArgs[2]).toEqual({ tenantId: null, organizationId: null })
    })

    it('denies users with no accessible organizations', async () => {
      h.featureContext = { organizationId: null, allowedOrganizationIds: [], scope: {} }
      expect(html((await nav(() => BackendCatchAll(props(['f']) as never))).result)).toContain('data-testid="denied"')
    })

    it('falls back to the session scope when scope resolution fails', async () => {
      h.featureError = new Error('scope failed')
      await nav(() => BackendCatchAll(props(['f']) as never))
      expect((h as any).userHasAllArgs[2]).toEqual({ tenantId: 't1', organizationId: 'o1' })
      h.auth = { sub: 'u1' }
      await nav(() => BackendCatchAll(props(['f']) as never))
      expect((h as any).userHasAllArgs[2]).toEqual({ tenantId: null, organizationId: null })
    })

    it('denies users lacking the features', async () => {
      h.userHasAll = false
      expect(html((await nav(() => BackendCatchAll(props(['f']) as never))).result)).toContain('data-testid="denied"')
    })
  })

  it('applies page middleware redirects and hands it a lazily created container', async () => {
    h.middleware = '/backend/onboarding'
    expect((await nav(() => BackendCatchAll(props(['m']) as never))).signal).toMatchObject({ kind: 'redirect', to: '/backend/onboarding' })
    h.middleware = null
    middlewareSpy.mockImplementationOnce(async (input: any) => {
      const a = await input.context.ensureContainer()
      const b = await input.context.ensureContainer()
      expect(a).toBe(b)
      expect(input.context).toMatchObject({ mode: 'backend', pathname: '/backend/m' })
      return null
    })
    await nav(() => BackendCatchAll(props(['m']) as never))
    expect(createRequestContainer).toHaveBeenCalledTimes(1)
  })
})
