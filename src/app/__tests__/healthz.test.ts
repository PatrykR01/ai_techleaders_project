import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'

const bootstrapApi = jest.fn()
const createRequestContainer = jest.fn<() => Promise<unknown>>()
jest.mock('@/bootstrap-api', () => ({ bootstrap: () => bootstrapApi() }))
jest.mock('@open-mercato/shared/lib/di/container', () => ({ createRequestContainer: () => createRequestContainer() }))

import { GET, createHealthcheckHandler, dynamic } from '../api/healthz/route'

type Cache = { has?: () => Promise<boolean>; healthcheck?: () => Promise<void> }

function makeContainer(options: { execute?: () => Promise<unknown>; cache?: Cache } = {}) {
  const em = { getConnection: () => ({ execute: options.execute ?? (async () => [{ '?column?': 1 }]) }) }
  const cache: Cache = options.cache ?? { has: async () => false }
  return { resolve: (name: string) => (name === 'em' ? em : cache) }
}

const NOW = new Date('2026-01-02T03:04:05.000Z')
const logger = () => ({ error: jest.fn() })

async function run(overrides: Parameters<typeof createHealthcheckHandler>[0]) {
  const response = await createHealthcheckHandler({ now: () => NOW, ...overrides })()
  return { status: response.status, body: await response.json() }
}

describe('healthz route module', () => {
  it('bootstraps the API runtime and is force-dynamic', () => {
    expect(bootstrapApi).toHaveBeenCalledTimes(1)
    expect(dynamic).toBe('force-dynamic')
  })

  it('serves a default handler wired to the real clock, console and env cache strategy', async () => {
    createRequestContainer.mockResolvedValue(makeContainer())
    const saved = process.env.CACHE_STRATEGY
    delete process.env.CACHE_STRATEGY
    const response = await GET()
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ status: 'ok' })
    if (saved !== undefined) process.env.CACHE_STRATEGY = saved
  })
})

describe('createHealthcheckHandler', () => {
  let log: ReturnType<typeof logger>
  beforeEach(() => {
    log = logger()
  })
  afterEach(() => { jest.useRealTimers() })

  it('reports ok when the database and the cache respond', async () => {
    const has = jest.fn(async (_key: string) => true)
    const result = await run({ createContainer: (async () => makeContainer({ cache: { has: has as never } })) as never, logger: log })
    expect(result).toEqual({ status: 200, body: { status: 'ok', ts: NOW.toISOString() } })
    expect(has).toHaveBeenCalledWith('__open_mercato_healthcheck__')
    expect(log.error).not.toHaveBeenCalled()
  })

  it('uses the redis healthcheck when the cache strategy is redis', async () => {
    const healthcheck = jest.fn(async () => undefined)
    const result = await run({ createContainer: (async () => makeContainer({ cache: { healthcheck } })) as never, cacheStrategy: () => 'redis', logger: log })
    expect(result.status).toBe(200)
    expect(healthcheck).toHaveBeenCalledTimes(1)
  })

  it('degrades when redis is selected but the cache cannot be probed', async () => {
    const result = await run({ createContainer: (async () => makeContainer({ cache: {} })) as never, cacheStrategy: () => 'redis', logger: log })
    expect(result).toEqual({ status: 503, body: { status: 'degraded', ts: NOW.toISOString() } })
    expect(log.error).toHaveBeenCalledWith('[healthz] Infrastructure probe failed', { component: 'redis', error: 'Redis cache healthcheck is unavailable' })
  })

  it('degrades and names the failing component, for Error and non-Error rejections', async () => {
    const dbDown = await run({ createContainer: (async () => makeContainer({ execute: async () => { throw new Error('db down') } })) as never, logger: log })
    expect(dbDown.status).toBe(503)
    expect(log.error).toHaveBeenCalledWith('[healthz] Infrastructure probe failed', { component: 'database', error: 'db down' })
    await run({ createContainer: (async () => makeContainer({ execute: async () => { throw 'plain failure' } })) as never, logger: log })
    expect(log.error).toHaveBeenCalledWith('[healthz] Infrastructure probe failed', { component: 'database', error: 'plain failure' })
  })

  it('times out probes that never answer', async () => {
    const result = await run({
      createContainer: (async () => makeContainer({ execute: () => new Promise(() => undefined) })) as never,
      timeoutMs: 5,
      logger: log,
    })
    expect(result.status).toBe(503)
    expect(log.error).toHaveBeenCalledWith('[healthz] Infrastructure probe failed', { component: 'database', error: 'database healthcheck timed out' })
  })

  it('degrades when the container cannot be created', async () => {
    const failing = await run({ createContainer: (async () => { throw new Error('no container') }) as never, logger: log })
    expect(failing.status).toBe(503)
    expect(log.error).toHaveBeenCalledWith('[healthz] Healthcheck setup failed', { error: 'no container' })
    await run({ createContainer: (async () => { throw 'string failure' }) as never, logger: log })
    expect(log.error).toHaveBeenCalledWith('[healthz] Healthcheck setup failed', { error: 'string failure' })
  })
})
