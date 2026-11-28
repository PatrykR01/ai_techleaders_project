import { beforeEach, describe, expect, it, jest } from '@jest/globals'

const next = jest.fn((init: unknown) => ({ init }))
jest.mock('next/server', () => ({ NextResponse: { next: (init: unknown) => next(init) } }))

const createBootstrap = jest.fn((data: unknown, options: unknown) => ({ data, options }))
jest.mock('@open-mercato/shared/lib/bootstrap', () => ({
  createBootstrap: (data: unknown, options: unknown) => createBootstrap(data, options),
  isBootstrapped: 'isBootstrapped-fn',
}))
jest.mock('@/di', () => ({ register: 'register-fn' }))
jest.mock('@/bootstrap-common', () => ({ serverFoundationBootstrapData: { foundation: true } }))
jest.mock('@/.mercato/generated/dashboard-widgets.generated', () => ({ dashboardWidgetEntries: ['d'] }))
jest.mock('@/.mercato/generated/injection-widgets.generated', () => ({ injectionWidgetEntries: ['i'] }))
jest.mock('@/.mercato/generated/component-overrides.generated', () => ({ componentOverrideEntries: ['c'] }))
jest.mock('@/.mercato/generated/notification-handlers.generated', () => ({ notificationHandlerEntries: ['n'] }))

describe('proxy', () => {
  it('forwards the pathname in x-next-url and keeps the other headers', async () => {
    const { proxy, config } = await import('../proxy')
    proxy({ headers: new Headers({ a: 'b' }), nextUrl: { pathname: '/backend/x' } } as never)
    const init = next.mock.calls[0][0] as { request: { headers: Headers } }
    expect(init.request.headers.get('x-next-url')).toBe('/backend/x')
    expect(init.request.headers.get('a')).toBe('b')
    const matcher = new RegExp(`^${config.matcher[0]}$`)
    expect(matcher.test('/backend/x')).toBe(true)
    expect(matcher.test('/api/x')).toBe(false)
    expect(matcher.test('/_next/x')).toBe(false)
    expect(matcher.test('/logo.png')).toBe(false)
  })
})

describe('bootstrap entrypoints', () => {
  beforeEach(() => {
    createBootstrap.mockClear()
  })

  it('API bootstrap skips UI registries', async () => {
    const mod = await import('../bootstrap-api')
    expect(mod.isBootstrapped).toBe('isBootstrapped-fn')
    const [data, options] = createBootstrap.mock.calls[0] as [Record<string, unknown>, Record<string, unknown>]
    expect(data).toMatchObject({ foundation: true, dashboardWidgetEntries: [], injectionWidgetEntries: [] })
    expect(options).toMatchObject({ appDiRegistrar: 'register-fn', registrationKey: 'api', skipUiRegistries: true, skipCoreInjectionWidgets: true })
  })

  it('full bootstrap wires every generated registry', async () => {
    const full = await import('../bootstrap')
    expect(full.isBootstrapped).toBe('isBootstrapped-fn')
    const call = createBootstrap.mock.calls.find((c) => (c[1] as { registrationKey: string }).registrationKey === 'full')!
    expect(call[0]).toMatchObject({
      foundation: true,
      dashboardWidgetEntries: ['d'],
      injectionWidgetEntries: ['i'],
      componentOverrideEntries: ['c'],
      notificationHandlerEntries: ['n'],
    })
  })
})
