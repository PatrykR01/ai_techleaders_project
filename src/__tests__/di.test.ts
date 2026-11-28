import { beforeEach, describe, expect, it, jest } from '@jest/globals'

const coreBootstrap = jest.fn<(c: unknown) => Promise<void>>(async () => undefined)
jest.mock('@open-mercato/core/bootstrap', () => ({ bootstrap: (c: unknown) => coreBootstrap(c) }))
jest.mock('@open-mercato/shared/lib/runtime/events', () => ({
  applicationLifecycleEvents: { bootstrapStarted: 'started', bootstrapCompleted: 'completed', bootstrapFailed: 'failed' },
}))

import { register } from '../di'

const KEYS = [
  '__openMercatoApplicationBootstrapStartedEventEmitted__',
  '__openMercatoApplicationBootstrapCompletedEventEmitted__',
  '__openMercatoApplicationBootstrapFailedEventEmitted__',
]

function container(eventBus: unknown, registrations: Record<string, unknown> | undefined = {}) {
  return { registrations, resolve: () => eventBus } as never
}

let warn: jest.SpiedFunction<typeof console.warn>

beforeEach(() => {
  jest.clearAllMocks()
  for (const key of KEYS) delete (globalThis as Record<string, unknown>)[key]
  warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
})

describe('app DI register', () => {
  it('bootstraps core and emits started then completed via emit()', async () => {
    const emit = jest.fn<(e: string, p: unknown) => Promise<void>>(async () => undefined)
    await register(container({ emit }))
    expect(coreBootstrap).toHaveBeenCalledTimes(1)
    expect(emit.mock.calls.map((c) => c[0])).toEqual(['started', 'completed'])
    expect(emit.mock.calls[0][1]).toMatchObject({ source: 'apps/mercato' })
  })

  it('emits each lifecycle event once per process', async () => {
    const emit = jest.fn<(e: string, p: unknown) => Promise<void>>(async () => undefined)
    await register(container({ emit }))
    await register(container({ emit }))
    expect(emit).toHaveBeenCalledTimes(2)
  })

  it('falls back to emitEvent, and ignores buses with neither', async () => {
    const emitEvent = jest.fn<(e: string, p: unknown) => Promise<void>>(async () => undefined)
    await register(container({ emitEvent }))
    expect(emitEvent).toHaveBeenCalledTimes(2)
    for (const key of KEYS) delete (globalThis as Record<string, unknown>)[key]
    await register(container({}))
    expect((globalThis as Record<string, unknown>)[KEYS[0]]).toBeUndefined()
  })

  it('warns instead of failing when emitting throws', async () => {
    const emit = jest.fn(async () => { throw new Error('bus down') })
    await register(container({ emit }))
    expect(warn).toHaveBeenCalledWith('[application] Failed to emit lifecycle event', { event: 'started', error: 'bus down' })
    for (const key of KEYS) delete (globalThis as Record<string, unknown>)[key]
    const emitString = jest.fn(async () => { throw 'oops' })
    await register(container({ emit: emitString }))
    expect(warn).toHaveBeenCalledWith('[application] Failed to emit lifecycle event', { event: 'started', error: 'oops' })
  })

  it('skips core bootstrap when the event bus is already registered, and tolerates missing registrations', async () => {
    const emit = jest.fn<(e: string, p: unknown) => Promise<void>>(async () => undefined)
    await register(container({ emit }, { eventBus: {} }))
    expect(coreBootstrap).not.toHaveBeenCalled()
    await register(container({ emit }, undefined))
    expect(coreBootstrap).toHaveBeenCalledTimes(1)
  })

  it('emits a failure event and rethrows when core bootstrap fails', async () => {
    const emit = jest.fn<(e: string, p: unknown) => Promise<void>>(async () => undefined)
    const boom = new Error('boot failed')
    coreBootstrap.mockRejectedValueOnce(boom)
    await expect(register(container({ emit }))).rejects.toBe(boom)
    expect(emit).toHaveBeenCalledWith('failed', expect.objectContaining({ errorMessage: 'boot failed' }))
    for (const key of KEYS) delete (globalThis as Record<string, unknown>)[key]
    coreBootstrap.mockRejectedValueOnce('str')
    await expect(register(container({ emit }))).rejects.toBe('str')
    expect(emit).toHaveBeenCalledWith('failed', expect.objectContaining({ errorMessage: 'str' }))
  })
})
