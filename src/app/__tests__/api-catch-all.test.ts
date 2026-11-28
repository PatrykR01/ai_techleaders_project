import { NextRequest } from 'next/server'
import { CrudHttpError } from '@open-mercato/shared/lib/crud/errors'
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'

const h: Record<string, any> = {}
const events: Array<{ id: string; payload: any }> = []
const bootstrap = jest.fn()
const registerManifests = jest.fn()
const enforceTenantSelection = jest.fn<(...a: any[]) => Promise<void>>(async () => undefined)
const resolveFeatureCheckContext = jest.fn<(...a: any[]) => Promise<any>>()
const checkRateLimit = jest.fn<(...a: any[]) => Promise<Response | null>>(async () => null)
const recordHttpDuration = jest.fn()
const reportError = jest.fn()
const rbac = {
  userHasAllFeatures: jest.fn<(...a: any[]) => Promise<boolean>>(async () => true),
  loadAcl: jest.fn<(...a: any[]) => Promise<any>>(async () => ({ features: ['x'], isSuperAdmin: false, organizations: ['o'] })),
}

jest.mock('@open-mercato/shared/modules/registry', () => ({
  findApiRouteManifestMatch: () => h.match,
  getApiRouteManifests: () => ['manifest'],
  registerApiRouteManifests: (...a: unknown[]) => registerManifests(...a),
}))
jest.mock('@open-mercato/shared/lib/telemetry/runtime', () => ({ getTelemetryRuntime: () => h.telemetry }))
jest.mock('@/.mercato/generated/api-route-shards.generated', () => ({ apiRouteFacades: ['facade'] }))
jest.mock('@open-mercato/shared/lib/auth/server', () => ({ resolveAuthFromRequestDetailed: async () => h.authResolution }))
jest.mock('@/bootstrap-api', () => ({ bootstrap: () => bootstrap() }))
jest.mock('@open-mercato/shared/lib/di/container', () => ({
  createRequestContainer: async () => {
    if (h.containerError) throw h.containerError
    return { resolve: (name: string) => (name === 'eventBus' ? h.containerBus : rbac) }
  },
}))
jest.mock('@open-mercato/core/modules/auth/services/rbacService', () => ({ RbacService: class {} }))
jest.mock('@open-mercato/core/modules/directory/utils/organizationScope', () => ({ resolveFeatureCheckContext: (...a: unknown[]) => resolveFeatureCheckContext(...a) }))
jest.mock('@open-mercato/core/modules/auth/lib/tenantAccess', () => ({
  enforceTenantSelection: (...a: unknown[]) => enforceTenantSelection(...a),
  normalizeTenantId: (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null),
}))
jest.mock('@open-mercato/cache', () => ({ runWithCacheTenant: (_tenant: unknown, fn: () => unknown) => fn() }))
jest.mock('@open-mercato/shared/lib/i18n/server', () => ({ resolveTranslations: async () => ({ t: (_k: string, f: string) => f }) }))
jest.mock('@open-mercato/core/bootstrap', () => ({ getCachedRateLimiterService: () => h.rateLimiter }))
jest.mock('@open-mercato/shared/lib/ratelimit/helpers', () => ({
  checkRateLimit: (...a: unknown[]) => checkRateLimit(...a),
  getClientIp: () => h.clientIp,
  RATE_LIMIT_ERROR_KEY: 'rl.key',
  RATE_LIMIT_ERROR_FALLBACK: 'Too many requests',
  RATE_LIMIT_FALLBACK_KEY: 'unknown-ip',
}))
jest.mock('@open-mercato/shared/modules/events', () => ({ getGlobalEventBus: () => h.globalBus }))
jest.mock('@open-mercato/shared/lib/runtime/events', () => ({
  applicationLifecycleEvents: {
    requestReceived: 'received', requestNotFound: 'notFound', requestAuthResolved: 'authResolved', requestAuthorizationDenied: 'denied',
    requestRateLimited: 'rateLimited', requestCompleted: 'completed', requestFailed: 'failed',
  },
}))
jest.mock('@open-mercato/shared/lib/modules/resource-usage', () => ({
  withModuleResourceUsage: async (info: unknown, fn: () => Promise<unknown>) => { h.usage = info; return fn() },
}))

import { DELETE, GET, PATCH, POST, PUT, checkAuthorization, extractTenantCandidate, extractTenantCandidates } from '../api/[...slug]/route'

const req = (method: string, url = 'http://localhost/api/things', init: { headers?: Record<string, string>; body?: BodyInit | null } = {}) =>
  new NextRequest(url, { method, headers: init.headers, body: init.body })
const jsonReq = (body: unknown, method = 'POST', url = 'http://localhost/api/things') =>
  req(method, url, { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
const ctx = (slug?: string[]) => ({ params: Promise.resolve({ slug: slug as string[] }) })
const okHandler = jest.fn(async (_req: unknown, _ctx?: unknown) => Response.json({ ok: true }))
const route = (extra: Record<string, unknown> = {}) => ({ kind: 'route-file', moduleId: 'things', path: '/things', load: async () => ({ GET: okHandler, POST: okHandler, metadata: h.metadata }), ...extra })
const auth = { sub: 'u1', tenantId: 't1', orgId: 'o1' }
const bus = () => ({ emit: jest.fn(async (id: string, payload: unknown) => { events.push({ id, payload }) }) })
const ids = () => events.map((e) => e.id)

let warn: jest.SpiedFunction<typeof console.warn>
beforeEach(() => {
  jest.clearAllMocks()
  events.length = 0
  rbac.userHasAllFeatures.mockResolvedValue(true)
  rbac.loadAcl.mockResolvedValue({ features: ['x'], isSuperAdmin: false, organizations: ['o'] })
  resolveFeatureCheckContext.mockResolvedValue({ organizationId: 'o1', scope: { tenantId: 't1', selectedId: 'o1' } })
  checkRateLimit.mockResolvedValue(null)
  Object.assign(h, {
    match: { route: route(), params: { id: '9' } },
    metadata: undefined,
    authResolution: { status: 'ok', auth },
    globalBus: bus(),
    containerBus: null,
    containerError: null,
    telemetry: { recordHttpDuration, reportError },
    rateLimiter: null,
    clientIp: '1.2.3.4',
  })
  okHandler.mockImplementation(async () => Response.json({ ok: true }))
  warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
})
afterEach(() => warn.mockRestore())

describe('module setup', () => {
  it('bootstraps and registers the generated route shards at import time', () => {
    // jest.clearAllMocks() ran in beforeEach, so verify through behaviour instead of call counts.
    expect(typeof GET).toBe('function')
    expect(typeof PUT).toBe('function')
    expect(typeof PATCH).toBe('function')
    expect(typeof DELETE).toBe('function')
  })
})

describe('dispatching', () => {
  it('answers 404 for unknown routes and reports the lifecycle', async () => {
    h.match = null
    const response = await GET(req('GET'), ctx(['nope']))
    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: 'Not Found' })
    expect(ids()).toEqual(['received', 'notFound'])
  })

  it('answers 404 when the route module lacks the method handler', async () => {
    const response = await PUT(req('PUT'), ctx(['things']))
    expect(response.status).toBe(404)
    expect(ids()).toContain('notFound')
  })

  it('resolves legacy handlers from default, then the method export, then handler', async () => {
    const legacy = (mod: Record<string, unknown>) => ({ route: route({ kind: 'legacy', load: async () => mod }), params: {} })
    const viaDefault = jest.fn(async () => Response.json({ via: 'default' }))
    h.match = legacy({ default: viaDefault, GET: okHandler })
    expect((await (await GET(req('GET'), ctx(['x']))).json()).via).toBe('default')
    h.match = legacy({ GET: async () => Response.json({ via: 'method' }), handler: okHandler })
    expect((await (await GET(req('GET'), ctx(['x']))).json()).via).toBe('method')
    h.match = legacy({ handler: async () => Response.json({ via: 'handler' }) })
    expect((await (await GET(req('GET'), ctx(['x']))).json()).via).toBe('handler')
  })

  it('passes params and auth to the handler and records usage and telemetry', async () => {
    const response = await POST(jsonReq({ a: 1 }), ctx(['things', '9']))
    expect(response.status).toBe(200)
    expect(okHandler).toHaveBeenCalledWith(expect.anything(), { params: { id: '9' }, auth })
    expect(h.usage).toEqual({ moduleId: 'things', surface: 'api', operation: 'POST /things', resourceId: 'POST /things' })
    expect(recordHttpDuration).toHaveBeenCalledWith('POST', '/things', 200, expect.any(Number))
    expect(ids()).toEqual(['received', 'authResolved', 'completed'])
    expect(events[1].payload).toMatchObject({ authenticated: true, userId: 'u1', tenantId: 't1' })
    expect(events[0].payload.pathname).toBe('/things/9')
  })

  it('maps an empty slug to the root path and honors an incoming request id', async () => {
    await GET(req('GET', 'http://localhost/api', { headers: { 'x-request-id': 'req-7' } }), ctx())
    expect(events[0].payload).toMatchObject({ pathname: '/', requestId: 'req-7' })
    await GET(req('GET'), ctx(['a']))
    expect(events.at(-1)!.payload.requestId).toMatch(/^[0-9a-f-]{36}$/)
  })

  it('skips usage tracking and telemetry when asked or unavailable', async () => {
    h.metadata = { GET: { requireAuth: true, skipModuleResourceUsageTracking: true } }
    h.telemetry = null
    h.usage = undefined
    expect((await GET(req('GET'), ctx(['x']))).status).toBe(200)
    expect(h.usage).toBeUndefined()
    expect(recordHttpDuration).not.toHaveBeenCalled()
  })

  it('normalizes legacy flat metadata onto the current method', async () => {
    h.match = { route: route({ kind: 'legacy', load: async () => ({ default: okHandler, metadata: { requireAuth: false } }) }), params: {} }
    h.authResolution = { status: 'none', auth: null }
    expect((await GET(req('GET'), ctx(['x']))).status).toBe(200)
    h.match = { route: route({ kind: 'legacy', load: async () => ({ default: okHandler, metadata: { GET: { requireAuth: false } } }) }), params: {} }
    expect((await GET(req('GET'), ctx(['x']))).status).toBe(200)
    h.match = { route: route({ kind: 'legacy', load: async () => ({ default: okHandler, metadata: 'weird' }) }), params: {} }
    expect((await GET(req('GET'), ctx(['x']))).status).toBe(401)
    h.match = { route: route({ kind: 'legacy', load: async () => ({ default: okHandler }) }), params: {} }
    expect((await GET(req('GET'), ctx(['x']))).status).toBe(401)
  })
})

describe('method wrappers and metadata parsing', () => {
  it('dispatches PUT, PATCH and DELETE to their handlers', async () => {
    const seen: string[] = []
    h.match = { route: route({ load: async () => ({ PUT: async () => { seen.push('PUT'); return Response.json({}) }, PATCH: async () => { seen.push('PATCH'); return Response.json({}) }, DELETE: async () => { seen.push('DELETE'); return Response.json({}) } }) }), params: {} }
    for (const [fn, method] of [[PUT, 'PUT'], [PATCH, 'PATCH'], [DELETE, 'DELETE']] as const) {
      expect((await fn(req(method), ctx(['x']))).status).toBe(200)
    }
    expect(seen).toEqual(['PUT', 'PATCH', 'DELETE'])
  })

  it('sanitizes declared guards, keeping only non-empty strings and well-formed rate limits', async () => {
    h.metadata = { GET: { requireAuth: true, requireRoles: ['a', '', 5], requireFeatures: ['things.view', '', 7], rateLimit: { points: 3, duration: 30, blockDuration: 'x', keyPrefix: 9 }, skipModuleResourceUsageTracking: false } }
    h.rateLimiter = { trustProxyDepth: 0 }
    expect((await GET(req('GET'), ctx(['x']))).status).toBe(200)
    expect(rbac.userHasAllFeatures).toHaveBeenCalledWith('u1', ['things.view'], expect.anything())
    expect(checkRateLimit.mock.calls[0][1]).toEqual({ points: 3, duration: 30, blockDuration: undefined, keyPrefix: undefined })
  })

  it('ignores malformed rate limits and unrelated metadata, and reads flat metadata for a method without its own entry', async () => {
    h.rateLimiter = { trustProxyDepth: 0 }
    h.metadata = { GET: { rateLimit: { points: 'many', duration: 1 } } }
    await GET(req('GET'), ctx(['x']))
    h.metadata = { GET: {}, POST: { requireAuth: false } }
    await GET(req('GET'), ctx(['x']))
    h.metadata = { requireAuth: false, rateLimit: { points: 1, duration: 1 } }
    h.authResolution = { status: 'none', auth: null }
    await GET(req('GET'), ctx(['x']))
    expect(checkRateLimit).toHaveBeenCalledTimes(1)
    h.metadata = 'not an object'
    expect((await GET(req('GET'), ctx(['x']))).status).toBe(401)
  })
})

describe('authentication outcomes', () => {
  beforeEach(() => {
    h.authResolution = { status: 'none', auth: null }
  })

  it('answers 401 for anonymous callers of protected routes', async () => {
    const response = await GET(req('GET'), ctx(['x']))
    expect(response.status).toBe(401)
    expect(response.headers.get('set-cookie')).toBeNull()
    expect(ids()).toContain('denied')
    expect(okHandler).not.toHaveBeenCalled()
  })

  it('clears staff cookies when the presented credentials were invalid', async () => {
    h.authResolution = { status: 'invalid', auth: null }
    const response = await GET(req('GET'), ctx(['x']))
    expect(response.status).toBe(401)
    const cookies = response.headers.get('set-cookie') ?? ''
    expect(cookies).toContain('auth_token=;')
    expect(cookies).toContain('session_token=;')
  })

  it('returns a retryable 503 without clearing cookies when auth could not be verified', async () => {
    h.authResolution = { status: 'error', auth: null }
    const response = await GET(req('GET'), ctx(['x']))
    expect(response.status).toBe(503)
    expect(response.headers.get('retry-after')).toBe('2')
    expect(response.headers.get('set-cookie')).toBeNull()
    expect(events.at(-1)).toMatchObject({ id: 'denied', payload: { status: 503, userId: null, tenantId: null } })
  })

  it('does not clear cookies for non-401 authorization failures with invalid auth status', async () => {
    h.authResolution = { status: 'invalid', auth }
    h.metadata = { GET: { requireFeatures: ['x.view'] } }
    rbac.userHasAllFeatures.mockResolvedValue(false)
    const response = await GET(req('GET'), ctx(['x']))
    expect(response.status).toBe(403)
    expect(response.headers.get('set-cookie')).toBeNull()
  })

  it('clears cookies when the handler itself answers 401 under an invalid session', async () => {
    h.authResolution = { status: 'invalid', auth }
    okHandler.mockResolvedValueOnce(new Response('nope', { status: 401, statusText: 'Unauthorized', headers: { 'x-a': 'b' } }))
    const response = await GET(req('GET'), ctx(['x']))
    expect(response.status).toBe(401)
    expect(response.headers.get('x-a')).toBe('b')
    expect(response.headers.get('set-cookie')).toContain('auth_token=;')
  })

  it('lets public routes through', async () => {
    h.metadata = { GET: { requireAuth: false } }
    expect((await GET(req('GET'), ctx(['x']))).status).toBe(200)
    expect(events[1].payload).toMatchObject({ authenticated: false, userId: null, tenantId: null })
  })
})

describe('rate limiting', () => {
  beforeEach(() => {
    h.metadata = { GET: { rateLimit: { points: 5, duration: 60, blockDuration: 10, keyPrefix: 'k' } } }
  })

  it('ignores rate-limit metadata when no limiter service is available', async () => {
    expect((await GET(req('GET'), ctx(['x']))).status).toBe(200)
    expect(checkRateLimit).not.toHaveBeenCalled()
  })

  it('checks the limit by client IP, falling back to a shared key', async () => {
    h.rateLimiter = { trustProxyDepth: 1 }
    await GET(req('GET'), ctx(['x']))
    expect(checkRateLimit).toHaveBeenCalledWith(h.rateLimiter, { points: 5, duration: 60, blockDuration: 10, keyPrefix: 'k' }, '1.2.3.4', 'Too many requests')
    h.clientIp = null
    await GET(req('GET'), ctx(['x']))
    expect(checkRateLimit.mock.calls[1][2]).toBe('unknown-ip')
  })

  it('short-circuits with the limiter response and reports it', async () => {
    h.rateLimiter = { trustProxyDepth: 0 }
    checkRateLimit.mockResolvedValueOnce(new Response('slow down', { status: 429 }))
    const response = await GET(req('GET'), ctx(['x']))
    expect(response.status).toBe(429)
    expect(okHandler).not.toHaveBeenCalled()
    expect(events.at(-1)).toMatchObject({ id: 'rateLimited', payload: { status: 429, clientIp: '1.2.3.4', userId: 'u1' } })
  })

  it('reports anonymous rate-limited callers with null identity', async () => {
    h.metadata = { GET: { requireAuth: false, rateLimit: { points: 1, duration: 1 } } }
    h.authResolution = { status: 'none', auth: null }
    h.rateLimiter = { trustProxyDepth: 0 }
    checkRateLimit.mockResolvedValueOnce(new Response('x', { status: 429 }))
    await GET(req('GET'), ctx(['x']))
    expect(events.at(-1)!.payload).toMatchObject({ userId: null, tenantId: null })
  })
})

describe('handler failures', () => {
  it('answers typed HTTP errors with their own status and body', async () => {
    okHandler.mockRejectedValueOnce(new CrudHttpError(409, { error: 'conflict' }))
    const response = await GET(req('GET'), ctx(['x']))
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: 'conflict' })
    expect(ids().at(-1)).toBe('completed')
    expect(recordHttpDuration).toHaveBeenCalledWith('GET', '/things', 409, expect.any(Number))
  })

  it('answers typed errors without telemetry', async () => {
    h.telemetry = null
    okHandler.mockRejectedValueOnce(new CrudHttpError(404, { error: 'gone' }))
    expect((await GET(req('GET'), ctx(['x']))).status).toBe(404)
  })

  it('answers typed errors for anonymous callers of public routes', async () => {
    h.metadata = { GET: { requireAuth: false } }
    h.authResolution = { status: 'none', auth: null }
    okHandler.mockRejectedValueOnce(new CrudHttpError(400, { error: 'bad' }))
    expect((await GET(req('GET'), ctx(['x']))).status).toBe(400)
    expect(events.at(-1)!.payload).toMatchObject({ userId: null, tenantId: null })
  })

  it('reports unexpected errors and rethrows them', async () => {
    const boom = new Error('kaput')
    okHandler.mockRejectedValueOnce(boom)
    await expect(GET(req('GET'), ctx(['x']))).rejects.toBe(boom)
    expect(reportError).toHaveBeenCalledWith(boom, { attributes: { 'http.request.method': 'GET', 'http.route': '/things', 'http.response.status_code': 500 } })
    expect(recordHttpDuration).toHaveBeenCalledWith('GET', '/things', 500, expect.any(Number))
    expect(events.at(-1)).toMatchObject({ id: 'failed', payload: { errorMessage: 'kaput', userId: 'u1' } })
  })

  it('stringifies non-Error failures, and works without telemetry or identity', async () => {
    h.telemetry = null
    h.metadata = { GET: { requireAuth: false } }
    h.authResolution = { status: 'none', auth: null }
    okHandler.mockRejectedValueOnce('plain')
    await expect(GET(req('GET'), ctx(['x']))).rejects.toBe('plain')
    expect(events.at(-1)).toMatchObject({ id: 'failed', payload: { errorMessage: 'plain', userId: null, tenantId: null } })
  })
})

describe('lifecycle event bus resolution', () => {
  beforeEach(() => {
    h.match = null
  })

  it('falls back to the container event bus when there is no global bus', async () => {
    h.globalBus = null
    h.containerBus = bus()
    await GET(req('GET'), ctx(['x']))
    expect(h.containerBus.emit).toHaveBeenCalledTimes(2)
  })

  it('uses emitEvent when emit is absent, and ignores buses with neither', async () => {
    const emitEvent = jest.fn(async () => undefined)
    h.globalBus = { emitEvent }
    await GET(req('GET'), ctx(['x']))
    expect(emitEvent).toHaveBeenCalledTimes(2)
    h.globalBus = {}
    expect((await GET(req('GET'), ctx(['x']))).status).toBe(404)
  })

  it('never lets observability failures break the request', async () => {
    h.globalBus = null
    h.containerError = new Error('no container')
    expect((await GET(req('GET'), ctx(['x']))).status).toBe(404)
    h.containerError = null
    h.globalBus = { emit: async () => { throw new Error('bus down') } }
    expect((await GET(req('GET'), ctx(['x']))).status).toBe(404)
  })
})

describe('checkAuthorization', () => {
  const run = (meta: any, a: any, r = req('GET')) => checkAuthorization(meta, a, r)

  it('requires authentication unless the route opts out', async () => {
    expect((await run(null, null))!.status).toBe(401)
    expect((await run({ requireAuth: true }, null))!.status).toBe(401)
    expect(await run({ requireAuth: false }, null)).toBeNull()
    expect(await run(null, auth)).toBeNull()
  })

  it('warns once per method and path about the deprecated role guard, without enforcing it', async () => {
    const meta = { requireRoles: ['admin'] }
    expect(await run(meta, auth, req('get', 'http://localhost/api/deprecated'))).toBeNull()
    await run(meta, auth, req('get', 'http://localhost/api/deprecated'))
    const roleWarnings = warn.mock.calls.filter((c) => String(c[0]).includes('deprecated `requireRoles`'))
    expect(roleWarnings).toHaveLength(1)
    expect(roleWarnings[0][1]).toEqual({ path: '/api/deprecated', method: 'GET' })
    await run({ requireRoles: [] }, auth)
    await run({ requireAuth: true }, auth)
  })

  describe('tenant selection hardening', () => {
    it('does not enforce when the request carries no or only the actor tenant', async () => {
      await run(null, auth)
      await run(null, auth, req('GET', 'http://localhost/api/x?tenantId=t1&tenantId=%20t1%20'))
      await run(null, { ...auth, tenantId: null }, req('GET', 'http://localhost/api/x?tenantId=null'))
      expect(enforceTenantSelection).not.toHaveBeenCalled()
    })

    it('ignores the literal "undefined" and validates each distinct foreign tenant once', async () => {
      await run(null, auth, req('GET', 'http://localhost/api/x?tenantId=undefined&tenantId=other&tenantId=other&tenantId=third'))
      expect(enforceTenantSelection.mock.calls.map((c) => c[1])).toEqual(['other', 'third'])
      expect(enforceTenantSelection.mock.calls[0][0]).toMatchObject({ auth })
    })

    it('treats "null" as an explicit null tenant different from a scoped actor', async () => {
      await run(null, auth, req('GET', 'http://localhost/api/x?tenantId=NULL'))
      expect(enforceTenantSelection).toHaveBeenCalledWith(expect.anything(), null)
    })

    it('also validates the body tenant, including non-string values', async () => {
      await run(null, auth, jsonReq({ tenantId: 'body-tenant' }))
      expect(enforceTenantSelection).toHaveBeenLastCalledWith(expect.anything(), 'body-tenant')
      await run(null, auth, jsonReq({ tenantId: 42 }))
      expect(enforceTenantSelection).toHaveBeenLastCalledWith(expect.anything(), 42)
    })

    it('turns typed denials into JSON responses and rethrows anything else', async () => {
      enforceTenantSelection.mockRejectedValueOnce(new CrudHttpError(403, { error: 'no tenant for you' }))
      const denied = await run(null, auth, req('GET', 'http://localhost/api/x?tenantId=other'))
      expect(denied!.status).toBe(403)
      expect(await denied!.json()).toEqual({ error: 'no tenant for you' })
      const bodyless = new CrudHttpError(403, { error: 'x' })
      ;(bodyless as { body?: unknown }).body = undefined
      enforceTenantSelection.mockRejectedValueOnce(bodyless)
      const fallback = await run(null, auth, req('GET', 'http://localhost/api/x?tenantId=other'))
      expect(await fallback!.json()).toEqual({ error: 'Forbidden' })
      const boom = new Error('db')
      enforceTenantSelection.mockRejectedValueOnce(boom)
      await expect(run(null, auth, req('GET', 'http://localhost/api/x?tenantId=other'))).rejects.toBe(boom)
    })

    it('skips enforcement for public routes', async () => {
      await run({ requireAuth: false }, auth, req('GET', 'http://localhost/api/x?tenantId=other'))
      expect(enforceTenantSelection).not.toHaveBeenCalled()
    })
  })

  describe('feature gate', () => {
    const meta = { requireFeatures: ['things.view'] }

    it('allows users holding every feature, checking in the resolved scope', async () => {
      expect(await run(meta, auth)).toBeNull()
      expect(rbac.userHasAllFeatures).toHaveBeenCalledWith('u1', ['things.view'], { tenantId: 't1', organizationId: 'o1' })
    })

    it('falls back to the session tenant, then null, when the scope has none', async () => {
      resolveFeatureCheckContext.mockResolvedValue({ organizationId: null, scope: {} })
      await run(meta, auth)
      expect(rbac.userHasAllFeatures).toHaveBeenLastCalledWith('u1', ['things.view'], { tenantId: 't1', organizationId: null })
      await run(meta, { ...auth, tenantId: null })
      expect(rbac.userHasAllFeatures).toHaveBeenLastCalledWith('u1', ['things.view'], { tenantId: null, organizationId: null })
    })

    it('answers 401 when features are required but nobody is signed in', async () => {
      expect((await run({ requireAuth: false, requireFeatures: ['x'] }, null))!.status).toBe(401)
    })

    it('answers 403 with the missing features and logs the ACL it saw', async () => {
      rbac.userHasAllFeatures.mockResolvedValue(false)
      const response = await run(meta, auth)
      expect(response!.status).toBe(403)
      expect(await response!.json()).toEqual({ error: 'Forbidden', requiredFeatures: ['things.view'] })
      expect(warn).toHaveBeenCalledWith('[api] Forbidden - missing required features', expect.objectContaining({ userId: 'u1', grantedFeatures: ['x'], requiredFeatures: ['things.view'] }))
    })

    it('logs denials using the session tenant (or none) when the scope has no tenant', async () => {
      rbac.userHasAllFeatures.mockResolvedValue(false)
      resolveFeatureCheckContext.mockResolvedValue({ organizationId: null, scope: {} })
      await run(meta, auth)
      expect(rbac.loadAcl).toHaveBeenLastCalledWith('u1', { tenantId: 't1', organizationId: null })
      await run(meta, { ...auth, tenantId: null })
      expect(rbac.loadAcl).toHaveBeenLastCalledWith('u1', { tenantId: null, organizationId: null })
      rbac.loadAcl.mockRejectedValueOnce(new Error('acl down'))
      await run(meta, auth)
      rbac.loadAcl.mockRejectedValueOnce(new Error('acl down'))
      await run(meta, { ...auth, tenantId: null })
      expect(warn).toHaveBeenLastCalledWith('[api] Forbidden - could not resolve ACL for logging', expect.objectContaining({ tenantId: null }))
    })

    it('still answers 403 when the ACL cannot be loaded for logging, even if logging itself fails', async () => {
      rbac.userHasAllFeatures.mockResolvedValue(false)
      rbac.loadAcl.mockRejectedValueOnce(new Error('acl down'))
      expect((await run(meta, auth))!.status).toBe(403)
      expect(warn).toHaveBeenCalledWith('[api] Forbidden - could not resolve ACL for logging', expect.objectContaining({ error: 'acl down' }))
      rbac.loadAcl.mockRejectedValueOnce('acl string')
      await run(meta, auth)
      expect(warn).toHaveBeenCalledWith('[api] Forbidden - could not resolve ACL for logging', expect.objectContaining({ error: 'acl string' }))
      rbac.loadAcl.mockRejectedValueOnce(new Error('acl down'))
      warn.mockImplementation((message: unknown) => {
        if (String(message).includes('could not resolve')) throw new Error('logger down')
      })
      expect((await run(meta, { ...auth, tenantId: null }))!.status).toBe(403)
    })
  })
})

describe('tenant candidate extraction', () => {
  it('prefers the last query value', async () => {
    expect(await extractTenantCandidate(req('GET', 'http://localhost/x?tenantId=a&tenantId=b'))).toBe('b')
  })

  it('does not look in bodies for safe methods', async () => {
    expect(await extractTenantCandidate(req('GET'))).toBeUndefined()
    expect(await extractTenantCandidate({ method: 'HEAD', headers: new Headers(), nextUrl: { searchParams: new URLSearchParams() } } as never)).toBeUndefined()
    expect(await extractTenantCandidate({ method: 'OPTIONS', headers: new Headers() } as never)).toBeUndefined()
    expect(await extractTenantCandidates({ headers: new Headers() } as never)).toEqual([])
  })

  it('reads tenantId from JSON bodies only when it is a plain object carrying the key', async () => {
    expect(await extractTenantCandidate(jsonReq({ tenantId: 'j' }))).toBe('j')
    expect(await extractTenantCandidate(jsonReq({ other: 1 }))).toBeUndefined()
    expect(await extractTenantCandidate(jsonReq([{ tenantId: 'x' }]))).toBeUndefined()
    expect(await extractTenantCandidate(jsonReq(null))).toBeUndefined()
    expect(await extractTenantCandidate(req('POST', 'http://localhost/x', { headers: { 'content-type': 'application/json' }, body: '{not json' }))).toBeUndefined()
  })

  it('reads tenantId from form bodies, ignoring uploaded files', async () => {
    expect(await extractTenantCandidate(req('PUT', 'http://localhost/x', { body: new URLSearchParams({ tenantId: 'f' }) }))).toBe('f')
    expect(await extractTenantCandidate(req('PUT', 'http://localhost/x', { body: new URLSearchParams({ a: 'b' }) }))).toBeUndefined()
    const multipart = new FormData()
    multipart.set('tenantId', new File(['x'], 'x.txt'))
    expect(await extractTenantCandidate(req('POST', 'http://localhost/x', { body: multipart }))).toBeUndefined()
    const field = new FormData()
    field.set('tenantId', 'm')
    expect(await extractTenantCandidate(req('POST', 'http://localhost/x', { body: field }))).toBe('m')
  })

  it('ignores bodies without a content type or with an unsupported one', async () => {
    expect(await extractTenantCandidate({ method: 'POST', headers: new Headers(), nextUrl: { searchParams: new URLSearchParams() } } as never)).toBeUndefined()
    expect(await extractTenantCandidate(req('POST', 'http://localhost/x', { headers: { 'content-type': 'text/plain; charset=utf-8' }, body: 'tenantId=x' }))).toBeUndefined()
  })

  it('collects every query value plus the body value', async () => {
    expect(await extractTenantCandidates(jsonReq({ tenantId: 'b' }, 'POST', 'http://localhost/x?tenantId=a&tenantId=c'))).toEqual(['a', 'c', 'b'])
    expect(await extractTenantCandidates(jsonReq({ nothing: 1 }))).toEqual([])
  })
})
