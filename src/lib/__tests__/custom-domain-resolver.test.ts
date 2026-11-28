import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'

const platformDomains = jest.fn(() => ['platform.example.com'])
jest.mock('@open-mercato/core/modules/customer_accounts/lib/platformDomains', () => ({ platformDomains: () => platformDomains() }))
jest.mock('@open-mercato/core/modules/customer_accounts/lib/hostname', () => ({
  normalizeHostname: (h: string) => h.trim().toLowerCase(),
  tryNormalizeHostname: (h: string) => (h.trim() && !/\s/.test(h) ? h.trim().toLowerCase() : null),
}))

import {
  createCustomDomainRouter,
  ensureWarmUp,
  getSharedCustomDomainRouter,
  isPlatformHost,
  platformDomainList,
  resetSharedRouterForTests,
} from '../customDomainResolver'

const ENV = ['INTERNAL_APP_ORIGIN', 'NEXT_INTERNAL_APP_ORIGIN', 'PORT', 'DOMAIN_RESOLVE_SECRET']
const saved: Record<string, string | undefined> = {}
const okResponse = (body: unknown, init: { status?: number; ok?: boolean } = {}) =>
  ({ status: init.status ?? 200, ok: init.ok ?? true, json: async () => body }) as unknown as Response

beforeEach(() => {
  for (const key of ENV) {
    saved[key] = process.env[key]
    delete process.env[key]
  }
  resetSharedRouterForTests()
})

afterEach(() => {
  for (const key of ENV) {
    if (saved[key] === undefined) delete process.env[key]
    else process.env[key] = saved[key]
  }
  jest.restoreAllMocks()
})

const logger = () => ({ warn: jest.fn(), error: jest.fn() })

describe('single-host resolution', () => {
  it('returns null when origin or secret are missing', async () => {
    const fetchImpl = jest.fn<typeof fetch>()
    const router = createCustomDomainRouter({ origin: '', secret: 's', fetchImpl })
    expect(await router.resolve('a.dev')).toBeNull()
    expect(await createCustomDomainRouter({ origin: 'http://x', secret: null, fetchImpl }).resolve('a.dev')).toBeNull()
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('calls the internal endpoint with the shared secret and maps the response', async () => {
    const fetchImpl = jest.fn<typeof fetch>(async () => okResponse({ ok: true, tenantId: 't', organizationId: 'o', orgSlug: 'slug', status: 'active' }))
    const router = createCustomDomainRouter({ origin: 'http://app/', secret: 's3', fetchImpl })
    expect(await router.resolve('A.dev')).toEqual({ hostname: 'a.dev', tenantId: 't', organizationId: 'o', orgSlug: 'slug', status: 'active' })
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('http://app/api/customer_accounts/domain-resolve?host=a.dev')
    expect((init.headers as Record<string, string>)['X-Domain-Resolve-Secret']).toBe('s3')
  })

  it('maps 404 and ok=false to null', async () => {
    const fetchImpl = jest.fn<typeof fetch>()
    const router = createCustomDomainRouter({ origin: 'http://app', secret: 's', fetchImpl })
    fetchImpl.mockResolvedValueOnce(okResponse({}, { status: 404, ok: false }))
    expect(await router.resolve('a.dev')).toBeNull()
    fetchImpl.mockResolvedValueOnce(okResponse({ ok: false, error: 'x' }))
    expect(await router.resolve('b.dev')).toBeNull()
  })

  it('logs and throws on HTTP errors and network failures', async () => {
    const log = logger()
    const fetchImpl = jest.fn<typeof fetch>()
    const router = createCustomDomainRouter({ origin: 'http://app', secret: 's', fetchImpl, logger: log })
    fetchImpl.mockResolvedValueOnce(okResponse({}, { status: 500, ok: false }))
    await expect(router.resolve('a.dev')).rejects.toThrow('HTTP 500')
    expect(log.warn).toHaveBeenCalledWith('[custom-domain] resolve failed for a.dev: domain-resolve returned HTTP 500')
    fetchImpl.mockRejectedValueOnce(new Error('ECONNREFUSED'))
    await expect(router.resolve('b.dev')).rejects.toThrow('domain-resolve fetch failed: ECONNREFUSED')
    fetchImpl.mockRejectedValueOnce(null)
    await expect(router.resolve('c.dev')).rejects.toThrow('domain-resolve fetch failed: unknown')
  })

  it('logs a non-Error failure verbatim, and tolerates a logger without warn', async () => {
    const log = logger()
    const bad = { ...okResponse({}), json: async () => { throw 'plain' } } as unknown as Response
    const fetchImpl = jest.fn<typeof fetch>(async () => bad)
    await expect(createCustomDomainRouter({ origin: 'http://app', secret: 's', fetchImpl, logger: log }).resolve('a.dev')).rejects.toBe('plain')
    expect(log.warn).toHaveBeenCalledWith('[custom-domain] resolve failed for a.dev: plain')
    const silent = createCustomDomainRouter({ origin: 'http://app', secret: 's', fetchImpl, logger: { error: jest.fn() } as never })
    await expect(silent.resolve('b.dev')).rejects.toBe('plain')
  })

  it('aborts requests that exceed the timeout', async () => {
    const fetchImpl = jest.fn<typeof fetch>((_url, init) => new Promise((_resolve, reject) => {
      ;(init as RequestInit).signal!.addEventListener('abort', () => reject(new Error('aborted')))
    }))
    const router = createCustomDomainRouter({ origin: 'http://app', secret: 's', fetchImpl, fetchTimeoutMs: 5, logger: logger() })
    await expect(router.resolve('slow.dev')).rejects.toThrow('aborted')
  })

  it('reads origin and secret from the environment', async () => {
    const fetchImpl = jest.fn<typeof fetch>(async () => okResponse({}, { status: 404, ok: false }))
    process.env.DOMAIN_RESOLVE_SECRET = '  env-secret '
    process.env.INTERNAL_APP_ORIGIN = 'http://internal:9000/'
    await createCustomDomainRouter({ fetchImpl }).resolve('a.dev')
    expect(fetchImpl.mock.calls[0][0]).toBe('http://internal:9000/api/customer_accounts/domain-resolve?host=a.dev')
    delete process.env.INTERNAL_APP_ORIGIN
    process.env.NEXT_INTERNAL_APP_ORIGIN = 'http://next:1/'
    await createCustomDomainRouter({ fetchImpl }).resolve('b.dev')
    expect(fetchImpl.mock.calls[1][0]).toContain('http://next:1/api')
    delete process.env.NEXT_INTERNAL_APP_ORIGIN
    process.env.INTERNAL_APP_ORIGIN = '   '
    process.env.PORT = ' 4321 '
    await createCustomDomainRouter({ fetchImpl }).resolve('c.dev')
    expect(fetchImpl.mock.calls[2][0]).toContain('http://127.0.0.1:4321/api')
    delete process.env.PORT
    await createCustomDomainRouter({ fetchImpl }).resolve('d.dev')
    expect(fetchImpl.mock.calls[3][0]).toContain('http://127.0.0.1:3000/api')
    process.env.DOMAIN_RESOLVE_SECRET = '   '
    await createCustomDomainRouter({ fetchImpl }).resolve('e.dev')
    expect(fetchImpl).toHaveBeenCalledTimes(4)
  })
})

describe('warm-up', () => {
  it('reports missing configuration', async () => {
    expect(await createCustomDomainRouter({ origin: null, secret: null, fetchImpl: jest.fn<typeof fetch>() }).warmUp()).toEqual({
      primed: 0,
      error: 'INTERNAL_APP_ORIGIN or DOMAIN_RESOLVE_SECRET is not configured',
    })
  })

  it('primes the cache from the bulk endpoint', async () => {
    const fetchImpl = jest.fn<typeof fetch>(async () => okResponse({
      ok: true,
      domains: [{ hostname: 'A.dev', tenantId: 't', organizationId: 'o', orgSlug: null, status: 'active' }],
    }))
    const router = createCustomDomainRouter({ origin: 'http://app', secret: 's', fetchImpl })
    expect(await router.warmUp()).toEqual({ primed: 1 })
    expect(fetchImpl.mock.calls[0][0]).toBe('http://app/api/customer_accounts/domain-resolve/all')
    expect(router.cache.size()).toBe(1)
    router.reset()
    expect(router.cache.size()).toBe(0)
  })

  it('degrades to an error result on HTTP, body and network failures', async () => {
    const fetchImpl = jest.fn<typeof fetch>()
    const router = createCustomDomainRouter({ origin: 'http://app', secret: 's', fetchImpl })
    fetchImpl.mockResolvedValueOnce(okResponse({}, { status: 503, ok: false }))
    expect(await router.warmUp()).toEqual({ primed: 0, error: 'warm-up returned HTTP 503' })
    fetchImpl.mockResolvedValueOnce(okResponse({ ok: false, error: 'denied' }))
    expect(await router.warmUp()).toEqual({ primed: 0, error: 'denied' })
    fetchImpl.mockResolvedValueOnce(okResponse({ ok: false, error: '' }))
    expect(await router.warmUp()).toEqual({ primed: 0, error: 'warm-up returned ok=false' })
    fetchImpl.mockRejectedValueOnce(new Error('network'))
    expect(await router.warmUp()).toEqual({ primed: 0, error: 'network' })
    fetchImpl.mockRejectedValueOnce(undefined)
    expect(await router.warmUp()).toEqual({ primed: 0, error: 'unknown' })
  })
})

describe('shared router', () => {
  it('is created once and warmed up once, logging the outcome', async () => {
    const info = jest.spyOn(console, 'info').mockImplementation(() => undefined)
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    expect(getSharedCustomDomainRouter()).toBe(getSharedCustomDomainRouter())
    const first = ensureWarmUp()
    expect(ensureWarmUp()).toBe(first)
    await first
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('warm-up skipped'))
    expect(info).not.toHaveBeenCalled()
  })

  it('logs how many domains were primed', async () => {
    const info = jest.spyOn(console, 'info').mockImplementation(() => undefined)
    process.env.DOMAIN_RESOLVE_SECRET = 's'
    process.env.INTERNAL_APP_ORIGIN = 'http://app'
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(okResponse({ ok: true, domains: [] }))
    await ensureWarmUp()
    expect(info).toHaveBeenCalledWith('[custom-domain] warm-up primed 0 domain(s)')
    fetchSpy.mockRestore()
  })
})

describe('platform hosts', () => {
  it('delegates to the platform domain list, case-insensitively', () => {
    expect(platformDomainList()).toEqual(['platform.example.com'])
    expect(isPlatformHost('Platform.Example.com')).toBe(true)
    expect(isPlatformHost('other.dev')).toBe(false)
  })
})
