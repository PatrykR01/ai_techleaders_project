import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'

jest.mock('@open-mercato/core/modules/customer_accounts/lib/hostname', () => {
  const normalizeHostname = (h: string) => h.trim().toLowerCase()
  return {
    normalizeHostname,
    tryNormalizeHostname: (h: string) => {
      const n = normalizeHostname(h)
      return n && !/\s/.test(n) ? n : null
    },
  }
})

import {
  createCustomDomainCache,
  readMaxEntries,
  readNegativeTtlMs,
  readPositiveTtlMs,
  type DomainResolution,
} from '../customDomainCache'

const resolution = (hostname: string): DomainResolution => ({ hostname, tenantId: 't', organizationId: 'o', orgSlug: null, status: 'active' })

function setup(overrides: Record<string, unknown> = {}) {
  let clock = 1_000
  const resolver = jest.fn<(h: string) => Promise<DomainResolution | null>>(async (h) => resolution(h))
  const cache = createCustomDomainCache({
    positiveTtlMs: 100,
    negativeTtlMs: 50,
    maxEntries: 3,
    resolver,
    now: () => clock,
    ...overrides,
  } as never)
  return { cache, resolver, advance: (ms: number) => { clock += ms } }
}

describe('env readers', () => {
  const keys = ['DOMAIN_CACHE_TTL_SECONDS', 'DOMAIN_NEGATIVE_CACHE_TTL_SECONDS', 'DOMAIN_CACHE_MAX_ENTRIES']
  const saved: Record<string, string | undefined> = {}
  beforeEach(() => {
    for (const key of keys) {
      saved[key] = process.env[key]
      delete process.env[key]
    }
  })
  afterEach(() => {
    for (const key of keys) {
      if (saved[key] === undefined) delete process.env[key]
      else process.env[key] = saved[key]
    }
  })

  it('uses defaults when unset or invalid', () => {
    expect(readPositiveTtlMs()).toBe(60_000)
    expect(readNegativeTtlMs()).toBe(60_000)
    expect(readMaxEntries()).toBe(10_000)
    process.env.DOMAIN_CACHE_TTL_SECONDS = 'abc'
    process.env.DOMAIN_NEGATIVE_CACHE_TTL_SECONDS = '-5'
    process.env.DOMAIN_CACHE_MAX_ENTRIES = '0'
    expect(readPositiveTtlMs()).toBe(60_000)
    expect(readNegativeTtlMs()).toBe(60_000)
    expect(readMaxEntries()).toBe(10_000)
    process.env.DOMAIN_CACHE_MAX_ENTRIES = 'x'
    expect(readMaxEntries()).toBe(10_000)
  })

  it('honors valid values, capping the negative TTL at one minute', () => {
    process.env.DOMAIN_CACHE_TTL_SECONDS = '120'
    process.env.DOMAIN_NEGATIVE_CACHE_TTL_SECONDS = '30'
    process.env.DOMAIN_CACHE_MAX_ENTRIES = '42.9'
    expect(readPositiveTtlMs()).toBe(120_000)
    expect(readNegativeTtlMs()).toBe(30_000)
    expect(readMaxEntries()).toBe(42)
    process.env.DOMAIN_NEGATIVE_CACHE_TTL_SECONDS = '600'
    expect(readNegativeTtlMs()).toBe(60_000)
  })
})

describe('custom domain cache', () => {
  it('returns null for unusable hostnames without calling the resolver', async () => {
    const { cache, resolver } = setup()
    expect(await cache.resolve('   ')).toBeNull()
    expect(await cache.resolve('bad host')).toBeNull()
    expect(resolver).not.toHaveBeenCalled()
  })

  it('resolves on a cold miss, then serves fresh hits from memory', async () => {
    const { cache, resolver } = setup()
    expect(await cache.resolve('Shop.Example.com ')).toEqual(resolution('shop.example.com'))
    expect(await cache.resolve('shop.example.com')).toEqual(resolution('shop.example.com'))
    expect(resolver).toHaveBeenCalledTimes(1)
    expect(cache.size()).toBe(1)
    expect(cache.peek('SHOP.example.com')).toMatchObject({ isNegative: false })
  })

  it('caches unknown hosts negatively with their own TTL', async () => {
    const { cache, resolver, advance } = setup()
    resolver.mockResolvedValue(null)
    expect(await cache.resolve('nope.dev')).toBeNull()
    expect(await cache.resolve('nope.dev')).toBeNull()
    expect(resolver).toHaveBeenCalledTimes(1)
    expect(cache.peek('nope.dev')).toMatchObject({ isNegative: true })
    advance(51)
    expect(await cache.resolve('nope.dev')).toBeNull()
    await Promise.resolve()
    expect(resolver).toHaveBeenCalledTimes(2)
  })

  it('serves stale entries immediately and refreshes in the background', async () => {
    const { cache, resolver, advance } = setup()
    await cache.resolve('a.dev')
    advance(101)
    resolver.mockResolvedValueOnce({ ...resolution('a.dev'), orgSlug: 'new' })
    expect(await cache.resolve('a.dev')).toEqual(resolution('a.dev'))
    await new Promise((r) => setImmediate(r))
    expect(await cache.resolve('a.dev')).toMatchObject({ orgSlug: 'new' })
  })

  it('swallows background refresh failures after reporting them, keeping the stale value', async () => {
    const onResolveError = jest.fn()
    const { cache, resolver, advance } = setup({ onResolveError })
    await cache.resolve('a.dev')
    advance(101)
    const boom = new Error('down')
    resolver.mockRejectedValueOnce(boom)
    expect(await cache.resolve('a.dev')).toEqual(resolution('a.dev'))
    await new Promise((r) => setImmediate(r))
    expect(onResolveError).toHaveBeenCalledWith('a.dev', boom)
    expect(cache.size()).toBe(1)
  })

  it('propagates cold-miss failures without poisoning the cache', async () => {
    const { cache, resolver } = setup()
    resolver.mockRejectedValueOnce(new Error('fail'))
    await expect(cache.resolve('a.dev')).rejects.toThrow('fail')
    expect(cache._internals.inFlight.size).toBe(0)
    expect(cache.size()).toBe(0)
    expect(await cache.resolve('a.dev')).toEqual(resolution('a.dev'))
  })

  it('de-duplicates concurrent lookups for one hostname', async () => {
    const { cache, resolver } = setup()
    const [a, b] = await Promise.all([cache.resolve('a.dev'), cache.resolve('a.dev')])
    expect(a).toBe(b)
    expect(resolver).toHaveBeenCalledTimes(1)
  })

  it('drops new hostnames when the in-flight cap is saturated, via hook or rate-limited warning', async () => {
    const hook = jest.fn()
    const pending: Array<(v: DomainResolution | null) => void> = []
    const resolver = jest.fn(() => new Promise<DomainResolution | null>((resolve) => pending.push(resolve)))
    const a = setup({ resolver, maxInFlight: 1, onInFlightCapReached: hook })
    const first = a.cache.resolve('one.dev')
    expect(await a.cache.resolve('two.dev')).toBeNull()
    expect(hook).toHaveBeenCalledWith('two.dev')
    pending[0](null)
    await first

    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    const b = setup({ resolver, maxInFlight: 1 })
    b.advance(60_000)
    const pendingFirst = b.cache.resolve('one.dev')
    expect(await b.cache.resolve('two.dev')).toBeNull()
    expect(await b.cache.resolve('three.dev')).toBeNull()
    expect(warn).toHaveBeenCalledTimes(1)
    b.advance(60_000)
    expect(await b.cache.resolve('four.dev')).toBeNull()
    expect(warn).toHaveBeenCalledTimes(2)
    pending[1](null)
    await pendingFirst
    warn.mockRestore()
  })

  it('evicts the least recently used entry beyond maxEntries', async () => {
    const { cache } = setup()
    for (const host of ['a.dev', 'b.dev', 'c.dev']) await cache.resolve(host)
    await cache.resolve('a.dev')
    await cache.resolve('d.dev')
    expect(cache.peek('b.dev')).toBeUndefined()
    expect(cache.peek('a.dev')).toBeDefined()
    expect(cache.size()).toBe(3)
  })

  it('stops evicting if the store reports no oldest key', () => {
    const { cache } = setup({ maxEntries: 0 })
    cache._internals.writePositive(undefined as never, resolution('x'))
    expect(cache.size()).toBe(1)
  })

  it('primes from a list, skipping unusable hostnames, and can be cleared', async () => {
    const { cache, resolver } = setup()
    cache.primeFromList([resolution(' Primed.DEV '), resolution('bad host')])
    expect(cache.size()).toBe(1)
    expect(await cache.resolve('primed.dev')).toMatchObject({ hostname: 'primed.dev' })
    expect(resolver).not.toHaveBeenCalled()
    cache.clear()
    expect(cache.size()).toBe(0)
    expect(cache.peek('bad host')).toBeUndefined()
  })

  it('defaults to the real clock and maxInFlight = maxEntries', async () => {
    const cache = createCustomDomainCache({ positiveTtlMs: 1000, negativeTtlMs: 1000, maxEntries: 2, resolver: async (h) => resolution(h) })
    expect(await cache.resolve('real.dev')).toMatchObject({ hostname: 'real.dev' })
    expect(cache._internals.normalize(' X ')).toBe('x')
    cache._internals.writeNegative('neg.dev')
    expect(cache.peek('neg.dev')).toMatchObject({ isNegative: true })
  })
})
