import { beforeEach, describe, expect, it, jest } from '@jest/globals'

class RedirectSignal extends Error {
  constructor(public readonly to: string) {
    super(`NEXT_REDIRECT:${to}`)
  }
}
const redirect = jest.fn((to: string): never => {
  throw new RedirectSignal(to)
})
const cookiesGet = jest.fn<(name: string) => { value: string } | undefined>()
const getAuthFromCookies = jest.fn<() => Promise<unknown>>()
const buildDoc = jest.fn<(input: unknown) => Promise<unknown>>(async () => ({ openapi: '3' }))
const exposeMeta = jest.fn<(req: unknown) => Promise<boolean>>(async () => true)
const resolveRedirect = jest.fn<(input: unknown) => Promise<string | null>>(async () => null)
const createRequestContainer = jest.fn(async () => ({ id: 'container' }))
const bootstrapApi = jest.fn()

jest.mock('next/navigation', () => ({ redirect: (to: string) => redirect(to) }))
jest.mock('next/headers', () => ({ cookies: async () => ({ get: (name: string) => cookiesGet(name) }) }))
jest.mock('next/server', () => ({ NextResponse: { json: (body: unknown, init: unknown) => ({ kind: 'json', body, init }) } }))
jest.mock('@open-mercato/shared/lib/auth/server', () => ({ getAuthFromCookies: () => getAuthFromCookies() }))
jest.mock('@open-mercato/shared/lib/dev-runtime/routes', () => ({
  createDevRuntimeActionsRoute: () => 'actions-handler',
  createDevRuntimeStatusRoute: () => 'status-handler',
  createDevRuntimeLogsRoute: () => 'logs-handler',
  createDevRuntimeDiagnosticsRoute: () => 'diagnostics-handler',
}))
jest.mock('@/bootstrap-api', () => ({ bootstrap: () => bootstrapApi() }))
jest.mock('@open-mercato/core/modules/auth/api/login', () => ({ POST: 'login-post', metadata: { m: 1 }, openApi: { o: 1 } }))
jest.mock('@/.mercato/generated/modules.runtime.generated', () => ({ modules: ['mods'] }))
jest.mock('@/.mercato/generated/api-routes.generated', () => ({ apiRoutes: ['routes'] }))
jest.mock('@open-mercato/core/modules/api_docs/lib/document', () => ({
  API_DOCS_CALLER_SCOPED_HEADERS: { vary: 'cookie' },
  buildApiDocsOpenApiDocument: (input: unknown) => buildDoc(input),
  shouldExposeAccessControlMetadata: (req: unknown) => exposeMeta(req),
}))
jest.mock('@open-mercato/shared/lib/openapi', () => ({ generateMarkdownFromOpenApi: (doc: unknown) => `# md ${JSON.stringify(doc)}` }))
jest.mock('@open-mercato/ui/backend/dashboard', () => ({ DashboardScreen: 'DashboardScreen' }))
jest.mock('@open-mercato/shared/lib/di/container', () => ({ createRequestContainer: () => createRequestContainer() }))
jest.mock('@open-mercato/shared/lib/middleware/page-executor', () => ({ resolvePageMiddlewareRedirect: (input: unknown) => resolveRedirect(input) }))
jest.mock('@/.mercato/generated/backend-middleware.generated', () => ({ backendMiddlewareEntries: ['mw'] }))

async function redirectOf(fn: () => Promise<unknown>): Promise<string> {
  try {
    await fn()
  } catch (error) {
    if (error instanceof RedirectSignal) return error.to
    throw error
  }
  throw new Error('expected a redirect')
}

beforeEach(() => {
  jest.clearAllMocks()
  delete process.env.OM_AUTOLOGIN_EMAIL
  delete process.env.OM_AUTOLOGIN_PASSWORD
})

describe('dev-runtime routes', () => {
  it('export the force-dynamic shared handlers', async () => {
    const actions = await import('../api/dev-runtime/actions/[action]/route')
    const status = await import('../api/dev-runtime/status/route')
    const logs = await import('../api/dev-runtime/logs/route')
    const diagnostics = await import('../api/dev-runtime/diagnostics/route')
    expect(actions.POST).toBe('actions-handler')
    expect(status.GET).toBe('status-handler')
    expect(logs.GET).toBe('logs-handler')
    expect(diagnostics.POST).toBe('diagnostics-handler')
    for (const mod of [actions, status, logs, diagnostics]) expect(mod.dynamic).toBe('force-dynamic')
  })
})

describe('login route', () => {
  it('bootstraps the API runtime and re-exports the core login handler', async () => {
    const mod = await import('../api/auth/login/route')
    expect(bootstrapApi).toHaveBeenCalledTimes(1)
    expect(mod.POST).toBe('login-post')
    expect(mod.metadata).toEqual({ m: 1 })
    expect(mod.openApi).toEqual({ o: 1 })
  })
})

describe('API docs routes', () => {
  it('serves the OpenAPI document with caller-scoped headers', async () => {
    const { GET, dynamic } = await import('../api/docs/openapi/route')
    const req = {} as Request
    const response = (await GET(req)) as unknown as { body: unknown; init: { headers: unknown } }
    expect(dynamic).toBe('force-dynamic')
    expect(buildDoc).toHaveBeenCalledWith({ modules: ['mods'], apiRoutes: ['routes'], includeAccessControlMetadata: true })
    expect(exposeMeta).toHaveBeenCalledWith(req)
    expect(response.body).toEqual({ openapi: '3' })
    expect(response.init.headers).toEqual({ vary: 'cookie' })
  })

  it('serves the same document as markdown', async () => {
    exposeMeta.mockResolvedValueOnce(false)
    const { GET } = await import('../api/docs/markdown/route')
    const response = await GET({} as Request)
    expect(buildDoc).toHaveBeenCalledWith(expect.objectContaining({ includeAccessControlMetadata: false }))
    expect(response.headers.get('content-type')).toBe('text/markdown; charset=utf-8')
    expect(response.headers.get('vary')).toBe('cookie')
    expect(await response.text()).toBe('# md {"openapi":"3"}')
  })
})

describe('home route', () => {
  it('sends unauthenticated visitors to autologin only when both credentials are configured', async () => {
    const Home = (await import('../page')).default
    getAuthFromCookies.mockResolvedValue(null)
    cookiesGet.mockReturnValue({ value: '1' })
    process.env.OM_AUTOLOGIN_EMAIL = 'demo@x.dev'
    expect(await redirectOf(Home)).toBe('/login')
    process.env.OM_AUTOLOGIN_PASSWORD = 'pw'
    expect(await redirectOf(Home)).toBe('/api/auth/autologin')
    process.env.OM_AUTOLOGIN_EMAIL = '   '
    expect(await redirectOf(Home)).toBe('/login')
  })

  it('shows the start page until dismissed, then routes by session', async () => {
    const Home = (await import('../page')).default
    getAuthFromCookies.mockResolvedValue({ sub: 'u' })
    cookiesGet.mockReturnValueOnce(undefined)
    expect(await redirectOf(Home)).toBe('/start')
    cookiesGet.mockReturnValueOnce({ value: '0' })
    expect(await redirectOf(Home)).toBe('/start')
    cookiesGet.mockReturnValue({ value: '1' })
    expect(await redirectOf(Home)).toBe('/backend')
    getAuthFromCookies.mockResolvedValue(null)
    expect(await redirectOf(Home)).toBe('/login')
  })

  it('does not autologin an authenticated visitor even with credentials configured', async () => {
    const Home = (await import('../page')).default
    process.env.OM_AUTOLOGIN_EMAIL = 'demo@x.dev'
    process.env.OM_AUTOLOGIN_PASSWORD = 'pw'
    getAuthFromCookies.mockResolvedValue({ sub: 'u' })
    cookiesGet.mockReturnValue({ value: '1' })
    expect(await redirectOf(Home)).toBe('/backend')
  })
})

describe('backend index page', () => {
  it('refreshes the session when unauthenticated', async () => {
    const Page = (await import('../(backend)/backend/page')).default
    getAuthFromCookies.mockResolvedValue(null)
    expect(await redirectOf(Page)).toBe('/api/auth/session/refresh?redirect=/backend')
  })

  it('applies a middleware redirect', async () => {
    const Page = (await import('../(backend)/backend/page')).default
    getAuthFromCookies.mockResolvedValue({ sub: 'u' })
    resolveRedirect.mockResolvedValueOnce('/backend/onboarding')
    expect(await redirectOf(Page)).toBe('/backend/onboarding')
  })

  it('renders the dashboard and creates the container lazily, once', async () => {
    const Page = (await import('../(backend)/backend/page')).default
    getAuthFromCookies.mockResolvedValue({ sub: 'u' })
    resolveRedirect.mockImplementationOnce(async (input: unknown) => {
      const { context } = input as { context: { ensureContainer: () => Promise<unknown>; routeMeta: unknown; mode: string } }
      const first = await context.ensureContainer()
      const second = await context.ensureContainer()
      expect(first).toBe(second)
      expect(context.mode).toBe('backend')
      return null
    })
    const element = (await Page()) as { props: { children: { type: string } } }
    expect(element.props.children.type).toBe('DashboardScreen')
    expect(createRequestContainer).toHaveBeenCalledTimes(1)
  })
})
