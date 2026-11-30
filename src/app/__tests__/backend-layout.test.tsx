import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'

const h: Record<string, any> = {}

jest.mock('next/headers', () => ({
  cookies: async () => ({ get: (name: string) => (name === 'om_sidebar_collapsed' ? h.collapsed : undefined), toString: (): string => 'cookie-header' }),
  headers: async () => ({ get: () => h.nextUrl }),
}))
jest.mock('@/.mercato/generated/backend-route-metadata.generated', () => ({
  backendRouteMetadata: [
    { pageContext: 'page', pattern: '/backend/ignored/x/y' },
    { pageContext: 'settings', pattern: '/backend/settings/sub/leaf' },
    { pageContext: 'settings', path: '/backend/settings/short' },
    { pageContext: 'settings', pattern: '/backend/a/settings' },
    { pageContext: 'settings', pattern: '/backend/dyn/[id]/x' },
    { pageContext: 'settings' },
  ],
}))
jest.mock('@open-mercato/shared/modules/registry', () => ({ findRouteManifestMatch: () => h.match }))
jest.mock('@open-mercato/shared/lib/auth/server', () => ({ getAuthFromCookies: async () => h.auth }))
jest.mock('@open-mercato/ui/backend/AppShell', () => ({
  AppShell: (props: any) => {
    h.shell = props
    return <div data-testid="shell">{props.rightHeaderSlot}{props.children}</div>
  },
}))
jest.mock('@open-mercato/shared/lib/i18n/server', () => ({
  resolveSupportedLocalesForRequest: async () => ['en', 'pl'],
  resolveTranslations: async () => ({ translate: (key: string, fallback: string) => `${key}|${fallback}`, locale: 'pl', dict: { d: 1 } }),
}))
jest.mock('@open-mercato/shared/lib/i18n/locale', () => ({ resolveForcedLocale: () => h.forced }))
jest.mock('@open-mercato/shared/lib/i18n/context', () => ({ I18nProvider: (props: any) => { h.i18n = props; return <>{props.children}</> } }))
jest.mock('@open-mercato/shared/security/featurePolicy', () => ({
  authorizeFeatures: (required: string[], options: any) => { h.authorize = { required, options }; return h.canManage },
}))
jest.mock('@open-mercato/core/modules/auth/lib/profile-sections', () => ({ profilePathPrefixes: ['/backend/profile'] }))
jest.mock('@open-mercato/shared/lib/version', () => ({ APP_VERSION: '9.9.9' }))
jest.mock('@open-mercato/ui/backend/injection/PageInjectionBoundary', () => ({ PageInjectionBoundary: (props: any) => { h.boundary = props; return <>{props.children}</> } }))
jest.mock('@open-mercato/telemetry/browser', () => ({ BrowserTelemetry: (props: any) => { h.telemetry = props; return null } }))
jest.mock('@open-mercato/telemetry/browser/server', () => ({ resolveBrowserTelemetryConfig: (input: unknown) => ({ resolved: input }) }))
jest.mock('@/components/DemoFeedbackWidget', () => ({ DemoFeedbackWidget: () => <i data-testid="demo-widget" /> }))
jest.mock('@/components/BackendHeaderChrome', () => ({ BackendHeaderChrome: (props: any) => { h.chrome = props; return <i data-testid="chrome" /> } }))

import BackendLayout, { dynamic } from '../(backend)/backend/layout'

const ENV = ['OPENAI_API_KEY', 'GOOGLE_GENERATIVE_AI_API_KEY', 'MISTRAL_API_KEY', 'COHERE_API_KEY', 'AWS_ACCESS_KEY_ID', 'OLLAMA_BASE_URL', 'DEMO_MODE', 'OM_HIDE_BACKEND_FOOTER', 'DEPLOY_ENV']
const saved: Record<string, string | undefined> = {}

async function render(params: Promise<{ slug?: string[] }> = Promise.resolve({})) {
  const markup = renderToStaticMarkup(await BackendLayout({ children: <p>child</p>, params }))
  return markup
}

beforeEach(() => {
  for (const key of ENV) {
    saved[key] = process.env[key]
    delete process.env[key]
  }
  Object.assign(h, {
    nextUrl: '/backend/customers?x=1',
    collapsed: undefined,
    match: null,
    auth: { sub: 'u1', email: 'a@b.dev', orgId: 'o1', tenantId: 't1', features: ['configs.manage', 5], isSuperAdmin: false },
    forced: null,
    canManage: true,
    shell: null,
  })
})
afterEach(() => {
  for (const key of ENV) {
    if (saved[key] === undefined) delete process.env[key]
    else process.env[key] = saved[key]
  }
})

describe('backend layout', () => {
  it('is force-dynamic and wires the shell, i18n, injection boundary and chrome', async () => {
    const markup = await render()
    expect(dynamic).toBe('force-dynamic')
    expect(markup).toContain('child')
    expect(h.i18n).toMatchObject({ locale: 'pl', dict: { d: 1 }, localeLocked: false, supportedLocales: ['en', 'pl'] })
    expect(h.shell).toMatchObject({ adminNavApi: '/api/auth/admin/nav', version: '9.9.9', email: 'a@b.dev', hideFooter: false, sidebarCollapsedDefault: false })
    expect(h.shell.settingsSectionTitle).toBe('backend.nav.settings|Settings')
    expect(h.shell.profileSectionTitle).toBe('profile.page.title|Profile')
    expect(h.shell.profilePathPrefixes).toEqual(['/backend/profile'])
    expect(h.boundary.path).toBe('/backend/customers')
    expect(h.boundary.context).toEqual({ path: '/backend/customers', userId: 'u1', tenantId: 't1', organizationId: 'o1' })
    expect(h.chrome).toMatchObject({ email: 'a@b.dev', userId: 'u1', tenantId: 't1', organizationId: 'o1', embeddingConfigured: false, missingConfigMessage: expect.stringContaining('search.messages.missingConfig') })
    expect(h.telemetry.config).toEqual({ resolved: { cookieHeader: 'cookie-header' } })
  })

  it('collects only static settings paths and their parent groups', async () => {
    await render()
    expect([...h.shell.settingsPathPrefixes].sort()).toEqual(['/backend/a/settings', '/backend/settings', '/backend/settings/short', '/backend/settings/sub', '/backend/settings/sub/leaf'].sort())
  })

  describe('path resolution', () => {
    it('falls back to the route params when the proxy header is missing', async () => {
      h.nextUrl = null
      await render(Promise.resolve({ slug: ['a', 'b'] }))
      expect(h.boundary.path).toBe('/backend/a/b')
      await render(Promise.resolve({ slug: [] }))
      expect(h.boundary.path).toBe('/backend')
      await render(Promise.resolve({}))
      expect(h.boundary.path).toBe('/backend')
    })

    it('survives params that reject, and keeps header paths without a query string intact', async () => {
      h.nextUrl = ''
      await render(Promise.reject(new Error('no params')))
      expect(h.boundary.path).toBe('/backend')
      h.nextUrl = '/backend/plain'
      await render()
      expect(h.boundary.path).toBe('/backend/plain')
    })
  })

  describe('title and breadcrumb', () => {
    it('translates titles and breadcrumb labels when keys exist', async () => {
      h.match = { route: { titleKey: 'k.title', title: 'Title', breadcrumb: [{ label: 'L', labelKey: 'k.l' }, { labelKey: 'k.only' }, { label: 'Plain' }] } }
      await render()
      expect(h.shell.currentTitle).toBe('k.title|Title')
      expect(h.shell.breadcrumb.map((b: any) => b.label)).toEqual(['k.l|L', 'k.only|k.only', 'Plain'])
    })

    it('falls back to the plain title, or an empty one without a match', async () => {
      h.match = { route: { title: 'Plain title' } }
      await render()
      expect(h.shell.currentTitle).toBe('Plain title')
      expect(h.shell.breadcrumb).toBeUndefined()
      h.match = { route: {} }
      await render()
      expect(h.shell.currentTitle).toBe('')
      h.match = null
      await render()
      expect(h.shell.currentTitle).toBe('')
    })
  })

  describe('environment', () => {
    it.each(ENV.slice(0, 6))('treats %s as an embedding provider', async (key) => {
      process.env[key] = 'x'
      await render()
      expect(h.chrome.embeddingConfigured).toBe(true)
    })

    it('honors the sidebar cookie, footer flag and forced locale', async () => {
      h.collapsed = { value: '1' }
      process.env.OM_HIDE_BACKEND_FOOTER = 'true'
      h.forced = 'en'
      await render()
      expect(h.shell).toMatchObject({ sidebarCollapsedDefault: true, hideFooter: true })
      expect(h.i18n.localeLocked).toBe(true)
      h.collapsed = { value: '0' }
      await render()
      expect(h.shell.sidebarCollapsedDefault).toBe(false)
    })

    it('shows the demo widget unless demo mode is off', async () => {
      expect(await render()).toContain('demo-widget')
      process.env.DEMO_MODE = 'false'
      expect(await render()).not.toContain('demo-widget')
    })

    it('labels non-local deployments in the product name', async () => {
      await render()
      expect(h.shell.productName).toBe('appShell.productName|Open Mercato')
      process.env.DEPLOY_ENV = 'local'
      await render()
      expect(h.shell.productName).toBe('appShell.productName|Open Mercato')
      process.env.DEPLOY_ENV = 'staging'
      await render()
      expect(h.shell.productName).toBe('appShell.productName|Open Mercato (Staging)')
    })
  })

  describe('authorization context', () => {
    it('passes only string features and the super-admin flag to the policy', async () => {
      await render()
      expect(h.authorize).toEqual({ required: ['configs.manage'], options: { grantedFeatures: ['configs.manage'], unrestricted: false } })
      expect(h.shell.canManageUpgradeActions).toBe(true)
      h.auth = { ...h.auth, isSuperAdmin: true, features: 'nope' }
      h.canManage = false
      await render()
      expect(h.authorize.options).toEqual({ grantedFeatures: [], unrestricted: true })
      expect(h.shell.canManageUpgradeActions).toBe(false)
    })

    it('renders for anonymous sessions with null identifiers', async () => {
      h.auth = null
      await render()
      expect(h.authorize.options).toEqual({ grantedFeatures: [], unrestricted: false })
      expect(h.boundary.context).toMatchObject({ userId: null, tenantId: null, organizationId: null })
      expect(h.chrome).toMatchObject({ userId: null, tenantId: null, organizationId: null })
      expect(h.shell.email).toBeUndefined()
    })
  })
})
