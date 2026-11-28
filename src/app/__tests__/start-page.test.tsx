import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, jest } from '@jest/globals'

const h = {
  cookie: undefined as { value: string } | undefined,
  counts: { users: 3, tenants: 2, orgs: 1 },
  containerError: null as unknown,
  emailConfigured: true,
}
const bootstrap = jest.fn()

jest.mock('@/bootstrap', () => ({ bootstrap: () => bootstrap() }))
jest.mock('@/.mercato/generated/modules.app.generated', () => ({
  modules: [
    { id: 'a', info: { title: 'Alpha', version: '1.0', description: 'first module' }, translations: { en: {}, pl: {} } },
    { id: 'b' },
    { id: 'c', info: { version: '' } },
  ],
}))
jest.mock('@/.mercato/generated/frontend-routes.generated', () => ({ frontendRoutes: [{ moduleId: 'a' }, { moduleId: 'ghost' }] }))
jest.mock('@/.mercato/generated/backend-route-metadata.generated', () => ({ backendRouteMetadata: [{ moduleId: 'a' }, { moduleId: 'ghost' }] }))
jest.mock('@/.mercato/generated/api-route-metadata.generated', () => ({ apiRouteMetadata: [{ moduleId: 'a', methods: ['GET', 'POST'] }, { moduleId: 'ghost', methods: ['GET'] }] }))
jest.mock('@/components/StartPageContent', () => ({
  StartPageContent: (p: any) => <div data-testid="content" data-show={String(p.showStartPage)} data-cta={String(p.showOnboardingCta)} data-api={p.apiBaseUrl} />,
}))
jest.mock('@open-mercato/core/modules/api_docs/lib/resources', () => ({ resolveApiDocsBaseUrl: () => 'https://api.example.com' }))
jest.mock('@/lib/metadata', () => ({ resolveLocalizedAppMetadata: async () => ({ title: 'localized' }) }))
jest.mock('next/headers', () => ({ cookies: async () => ({ get: () => h.cookie }) }))
jest.mock('next/image', () => ({ __esModule: true, default: (p: any) => <img src={p.src} alt={p.alt} /> }))
jest.mock('next/link', () => ({ __esModule: true, default: ({ href, children }: any) => <a href={href}>{children}</a> }))
jest.mock('@open-mercato/shared/lib/i18n/server', () => ({
  resolveTranslations: async () => ({
    t: (_key: string, fallback: string, vars?: Record<string, string>) => (vars ? fallback.replace('{message}', vars.message) : fallback),
  }),
}))
jest.mock('@open-mercato/shared/lib/di/container', () => ({
  createRequestContainer: async () => {
    if (h.containerError) throw h.containerError
    return {
      resolve: () => ({ count: async (entity: { name: string }) => (entity.name === 'User' ? h.counts.users : entity.name === 'Tenant' ? h.counts.tenants : h.counts.orgs) }),
    }
  },
}))
jest.mock('@open-mercato/shared/lib/email/config', () => ({ isEmailDeliveryConfigured: () => h.emailConfigured }))
jest.mock('@open-mercato/core/modules/auth/data/entities', () => ({ User: class User {} }))
jest.mock('@open-mercato/core/modules/directory/data/entities', () => ({ Tenant: class Tenant {}, Organization: class Organization {} }))
jest.mock('@/lib/homeQuickLinks', () => ({
  buildHomeQuickLinks: () => [
    { href: '/login', translationKey: 'k.login', fallbackLabel: 'Login' },
    { href: '/example', translationKey: 'k.example', fallbackLabel: 'Example' },
  ],
}))

import StartPage, { generateMetadata } from '../start/page'

const ENV = ['SELF_SERVICE_ONBOARDING_ENABLED', 'APP_URL']
beforeEach(() => {
  h.cookie = undefined
  h.containerError = null
  h.emailConfigured = true
  for (const key of ENV) delete process.env[key]
})

const render = async () => renderToStaticMarkup(await StartPage())

describe('start page', () => {
  it('bootstraps at import time and exposes localized metadata', async () => {
    expect(bootstrap).toHaveBeenCalledTimes(1)
    expect(await generateMetadata()).toEqual({ title: 'localized' })
  })

  it('shows connected database counts, module badges and quick links', async () => {
    const html = await render()
    expect(html).toContain('Connected')
    expect(html).toMatch(/Users:<\/span><span[^>]*>3</)
    expect(html).toMatch(/Tenants:<\/span><span[^>]*>2</)
    expect(html).toMatch(/Organizations:<\/span><span[^>]*>1</)
    expect(html).toContain('Alpha')
    expect(html).toContain('v1.0')
    expect(html).toContain('first module')
    expect(html).toContain('FE:1')
    expect(html).toContain('BE:1')
    expect(html).toContain('API:2')
    expect(html).toContain('i18n:2')
    expect(html).not.toContain('FE:0')
    expect(html).toContain('>b<')
    expect(html).toContain('href="/login"')
    expect(html).toContain('href="/example"')
    expect(html).toContain('data-api="https://api.example.com"')
  })

  it('reflects the dismissal cookie in the start-page toggle', async () => {
    expect(await render()).toContain('data-show="true"')
    h.cookie = { value: '1' }
    expect(await render()).toContain('data-show="false"')
    h.cookie = { value: '0' }
    expect(await render()).toContain('data-show="true"')
  })

  it('reports database failures with the error message or a generic one', async () => {
    h.containerError = new Error('connection refused')
    expect(await render()).toContain('Error: connection refused')
    h.containerError = 'weird'
    expect(await render()).toContain('Error: no connection')
  })

  it('offers onboarding only when enabled, email is configured and APP_URL is set', async () => {
    expect(await render()).toContain('data-cta="false"')
    process.env.SELF_SERVICE_ONBOARDING_ENABLED = 'true'
    expect(await render()).toContain('data-cta="false"')
    process.env.APP_URL = '   '
    expect(await render()).toContain('data-cta="false"')
    process.env.APP_URL = 'https://app.example.com'
    expect(await render()).toContain('data-cta="true"')
    h.emailConfigured = false
    expect(await render()).toContain('data-cta="false"')
  })
})
