import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, jest } from '@jest/globals'

const h = {
  supported: ['en', 'pl'],
  locale: 'pl',
  forced: null as string | null,
  layout: { meta: [{ name: 'om-dev', content: '1' }], enabled: true, bannerEnabled: true },
}

jest.mock('../globals.css', () => ({}), { virtual: true })
jest.mock('@/lib/i18n/register-dictionary-loader', () => ({}))
jest.mock('@open-mercato/core/modules/auth/frontend/login', () => ({ __esModule: true, default: () => <b>login-page</b> }))
jest.mock('@/components/AppProviders', () => ({
  AppProviders: (props: any) => (
    <section data-locale={props.locale} data-locked={String(props.localeLocked)} data-demo={String(props.demoModeEnabled)} data-notices={String(props.noticeBarsEnabled)} data-supported={props.supportedLocales.join(',')} data-dict={JSON.stringify(props.dict)}>
      {props.children}
    </section>
  ),
}))
jest.mock('@open-mercato/ui/theme/theme-init-script', () => ({ THEME_INIT_SCRIPT: 'window.__theme=1' }))
jest.mock('@open-mercato/shared/lib/i18n/server', () => ({
  resolveSupportedLocalesForRequest: async () => h.supported,
  detectLocale: async (input: { supportedLocales: string[] }) => (input.supportedLocales.includes(h.locale) ? h.locale : 'en'),
  loadDictionary: async (locale: string) => ({ loaded: locale }),
}))
jest.mock('@open-mercato/shared/lib/i18n/locale', () => ({ resolveForcedLocale: () => h.forced }))
jest.mock('@open-mercato/shared/lib/dev-runtime/layout', () => ({ resolveDevRuntimeLayoutConfig: () => h.layout }))
jest.mock('@open-mercato/ui/backend/dev/DevRuntimeDiagnosticsBanner', () => ({ DevRuntimeDiagnosticsBanner: () => <i>banner</i> }))
jest.mock('@open-mercato/ui/backend/dev/DevRuntimeReporter', () => ({ DevRuntimeReporter: () => <i>reporter</i> }))

import LoginRoutePage from '../login/page'
import RootLayout, { metadata } from '../layout'

beforeEach(() => {
  h.layout = { meta: [{ name: 'om-dev', content: '1' }], enabled: true, bannerEnabled: true }
  h.forced = null
  h.locale = 'pl'
  delete process.env.DEMO_MODE
  delete process.env.OM_INTEGRATION_TEST
})

describe('login route page', () => {
  it('renders the core login page inside a Suspense boundary', () => {
    expect(renderToStaticMarkup(<LoginRoutePage />)).toContain('login-page')
  })
})

describe('root layout', () => {
  it('declares static metadata', () => {
    expect(metadata.title).toBe('Open Mercato')
    expect(metadata.icons).toEqual({ icon: '/open-mercato.svg' })
  })

  it('renders the document with the detected locale, theme script, dev tooling and providers', async () => {
    const html = renderToStaticMarkup(await RootLayout({ children: <p>content</p> }))
    expect(html).toContain('<html lang="pl"')
    expect(html).toContain('<meta name="om-dev" content="1"/>')
    expect(html).toContain('id="om-theme-init"')
    expect(html).toContain('window.__theme=1')
    expect(html).toContain('data-locale="pl"')
    expect(html).toContain('data-locked="false"')
    expect(html).toContain('data-demo="true"')
    expect(html).toContain('data-notices="true"')
    expect(html).toContain('data-supported="en,pl"')
    expect(html).toContain('reporter')
    expect(html).toContain('banner')
    expect(html).toContain('<p>content</p>')
  })

  it('reflects the forced locale, demo flag and integration-test mode', async () => {
    h.forced = 'en'
    process.env.DEMO_MODE = 'false'
    process.env.OM_INTEGRATION_TEST = 'true'
    h.layout = { meta: [], enabled: false, bannerEnabled: false }
    const html = renderToStaticMarkup(await RootLayout({ children: <p>content</p> }))
    expect(html).toContain('data-locked="true"')
    expect(html).toContain('data-demo="false"')
    expect(html).toContain('data-notices="false"')
    expect(html).not.toContain('reporter')
    expect(html).not.toContain('banner')
    expect(html).not.toContain('om-dev')
  })
})
