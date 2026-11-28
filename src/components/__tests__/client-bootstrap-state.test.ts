import { beforeEach, describe, expect, it, jest } from '@jest/globals'

const h = {
  logger: { warn: jest.fn(), debug: jest.fn(), error: jest.fn() },
  applyOverrides: jest.fn(),
  calls: [] as string[],
  enabledModules: [{ id: 'a' }] as Array<{ id: string }>,
  generatedIds: ['a'] as string[],
  generatedIdsError: null as unknown,
  failing: null as string | null,
  modulesImportError: null as unknown,
}

function registerMocks() {
  jest.doMock('@open-mercato/shared/lib/logger', () => ({ createLogger: () => ({ child: () => h.logger }) }))
  jest.doMock('@/modules', () => {
    if (h.modulesImportError) throw h.modulesImportError
    return { enabledModules: h.enabledModules }
  })
  jest.doMock('@open-mercato/shared/modules/overrides', () => ({ applyModuleOverridesFromEnabledModules: (...a: unknown[]) => h.applyOverrides(...a) }))
  jest.doMock('@/.mercato/generated/enabled-module-ids.generated', () => {
    if (h.generatedIdsError) throw h.generatedIdsError
    return { enabledModuleIds: h.generatedIds }
  })
  const flagged = (name: string, exports: Record<string, unknown>) => () => {
    if (h.failing === name) {
      h.failing = null
      throw new Error(`${name} failed`)
    }
    h.calls.push(`load:${name}`)
    return exports
  }
  jest.doMock('@/.mercato/generated/translations-fields.generated', flagged('translations', {}))
  jest.doMock('@/.mercato/generated/injection-widgets.generated', flagged('injection-widgets', { injectionWidgetEntries: ['w'] }))
  jest.doMock('@/.mercato/generated/injection-tables.generated', flagged('injection-tables', { injectionTables: ['t'] }))
  jest.doMock('@open-mercato/core/modules/widgets/lib/injection', () => ({
    registerCoreInjectionWidgets: (...a: unknown[]) => h.calls.push(`core-widgets:${JSON.stringify(a)}`),
    registerCoreInjectionTables: (...a: unknown[]) => h.calls.push(`core-tables:${JSON.stringify(a)}`),
    registerEnabledModuleIds: (...a: unknown[]) => h.calls.push(`enabled-ids:${JSON.stringify(a)}`),
  }))
  jest.doMock('@open-mercato/ui/backend/injection/widgetRegistry', () => ({ registerInjectionWidgets: (...a: unknown[]) => h.calls.push(`ui-widgets:${JSON.stringify(a)}`) }))
  jest.doMock('@/.mercato/generated/dashboard-widgets.generated', flagged('dashboard-widgets', { dashboardWidgetEntries: ['d'] }))
  jest.doMock('@open-mercato/ui/backend/dashboard/widgetRegistry', () => ({ registerDashboardWidgets: (...a: unknown[]) => h.calls.push(`dashboard:${JSON.stringify(a)}`) }))
  jest.doMock('@/.mercato/generated/notification-handlers.generated', flagged('notification-handlers', { notificationHandlerEntries: ['n'] }))
  jest.doMock('@open-mercato/shared/lib/notifications/handler-registry', () => ({ registerNotificationHandlers: (...a: unknown[]) => h.calls.push(`notifications:${JSON.stringify(a)}`) }))
  jest.doMock('@/.mercato/generated/messages.client.generated', flagged('messages', {}))
  jest.doMock('@/.mercato/generated/payments.client.generated', flagged('payments', {}))
}

async function load() {
  jest.resetModules()
  registerMocks()
  const React = require('react') as typeof import('react')
  const { prerender } = require('react-dom/static') as typeof import('react-dom/static')
  const mod = require('../ClientBootstrap') as typeof import('../ClientBootstrap')
  const render = async (profile: import('../ClientBootstrap').ClientBootstrapProfile) => {
    const { prelude } = await prerender(React.createElement(mod.ClientBootstrapProvider, { profile } as never, React.createElement('p', null, 'child')))
    return new Response(prelude).text()
  }
  return { mod, render }
}

const env = process.env as Record<string, string | undefined>
const savedEnv = env.NODE_ENV
beforeEach(() => {
  jest.clearAllMocks()
  h.calls.length = 0
  h.enabledModules = [{ id: 'a' }]
  h.generatedIds = ['a']
  h.generatedIdsError = null
  h.failing = null
  h.modulesImportError = null
  env.NODE_ENV = savedEnv
})

describe('ensureModuleOverridesApplied', () => {
  it('applies overrides for the client domains once and caches the result', async () => {
    const { mod } = await load()
    const first = mod.ensureModuleOverridesApplied()
    expect(mod.ensureModuleOverridesApplied()).toBe(first)
    await first
    expect(h.applyOverrides).toHaveBeenCalledTimes(1)
    expect(h.applyOverrides).toHaveBeenCalledWith([{ id: 'a' }], { domains: ['widgets', 'notifications'] })
    expect(h.logger.warn).not.toHaveBeenCalled()
  })

  it('warns, in development, about modules the browser cannot see', async () => {
    h.generatedIds = ['a', 'server-only']
    const { mod } = await load()
    await mod.ensureModuleOverridesApplied()
    expect(h.logger.warn).toHaveBeenCalledWith(expect.stringContaining('missing from the browser-evaluated module list'), expect.objectContaining({ modules: ['server-only'] }))
  })

  it('skips the gating check in production', async () => {
    env.NODE_ENV = 'production'
    h.generatedIds = ['a', 'server-only']
    const { mod } = await load()
    await mod.ensureModuleOverridesApplied()
    expect(h.logger.warn).not.toHaveBeenCalled()
  })

  it('treats a missing generated id list as a debug-level note', async () => {
    h.generatedIdsError = new Error('missing chunk')
    const { mod } = await load()
    await mod.ensureModuleOverridesApplied()
    expect(h.logger.debug).toHaveBeenCalledWith(expect.stringContaining('Skipped the client module-gating check'), { err: expect.any(Error) })
  })

  it('logs a non-fatal error and allows a retry after a failure', async () => {
    h.modulesImportError = new Error('chunk failed')
    const { mod } = await load()
    await expect(mod.ensureModuleOverridesApplied()).resolves.toBeUndefined()
    expect(h.logger.error).toHaveBeenCalledWith(expect.stringContaining('Failed to apply module overrides'), { err: expect.any(Error) })
    h.modulesImportError = null
    jest.resetModules()
  })

  it('forgets the dispatch on request, so tests can run it again', async () => {
    const { mod } = await load()
    const first = mod.ensureModuleOverridesApplied()
    await first
    mod.resetModuleOverridesAppliedForTests()
    expect(mod.ensureModuleOverridesApplied()).not.toBe(first)
  })
})

describe('ClientBootstrapProvider on the server', () => {
  it('renders profiles without registry groups immediately', async () => {
    const { render } = await load()
    expect(await render('public')).toContain('child')
    expect(await render('login')).toContain('child')
    expect(h.calls).toEqual([])
  })

  it('registers every group of the dashboard profile before rendering, translations first', async () => {
    const { render } = await load()
    expect(await render('backend-dashboard')).toContain('child')
    expect(h.calls[0]).toBe('load:translations')
    expect(h.calls).toEqual(expect.arrayContaining([
      'ui-widgets:[["w"]]',
      'core-widgets:[["w"]]',
      'core-tables:[["t"],["w"]]',
      'enabled-ids:[["a"]]',
      'dashboard:[["d"]]',
      'notifications:[["n"]]',
      'load:messages',
    ]))
    expect(h.applyOverrides).toHaveBeenCalled()
  })

  it('registers the payment group for checkout profiles and the message group alone for message pages', async () => {
    const { render } = await load()
    await render('checkout')
    expect(h.calls).toContain('load:payments')
    expect(h.applyOverrides).toHaveBeenCalled()
    h.calls.length = 0
    h.applyOverrides.mockClear()
    await render('message')
    expect(h.calls).toEqual(['load:messages'])
    expect(h.applyOverrides).not.toHaveBeenCalled()
  })

  it('does not reload groups or profiles that were already registered', async () => {
    const { render } = await load()
    await render('portal')
    const loads = h.calls.length
    await render('portal')
    await render('backend')
    expect(h.calls.filter((c) => c === 'load:translations')).toHaveLength(1)
    expect(h.calls.length).toBeGreaterThan(loads)
  })

  it('shares an in-flight group load between profiles that need it concurrently', async () => {
    const { render } = await load()
    await Promise.all([render('backend'), render('backend-messages')])
    expect(h.calls.filter((c) => c === 'load:messages')).toHaveLength(1)
  })

  it('logs a failing group and evicts it so the next render retries', async () => {
    h.failing = 'translations'
    const { render } = await load()
    await expect(render('portal')).rejects.toThrow('translations failed')
    expect(h.logger.error).toHaveBeenCalledWith(expect.stringContaining('Failed to register client registry group'), { group: 'translations', err: expect.any(Error) })
    expect(await render('portal')).toContain('child')
    expect(h.calls.filter((c) => c === 'load:translations')).toHaveLength(1)
  })
})
