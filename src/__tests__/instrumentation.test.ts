import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'

const assertJwtSecretPolicy = jest.fn()
const registerTelemetryForNextjs = jest.fn<() => Promise<void>>(async () => undefined)
const isTelemetryBackendEnabled = jest.fn(() => false)

jest.mock('@open-mercato/shared/lib/telemetry/runtime', () => ({ isTelemetryBackendEnabled: () => isTelemetryBackendEnabled() }))
jest.mock('@open-mercato/shared/lib/auth/jwt', () => ({ assertJwtSecretPolicy: () => assertJwtSecretPolicy() }))
jest.mock('@open-mercato/telemetry/nextjs', () => ({ registerTelemetryForNextjs: () => registerTelemetryForNextjs() }))

import { register } from '../instrumentation'

const saved = { runtime: process.env.NEXT_RUNTIME, phase: process.env.NEXT_PHASE }
let write: jest.SpiedFunction<typeof process.stderr.write>
let exit: jest.SpiedFunction<typeof process.exit>

beforeEach(() => {
  jest.clearAllMocks()
  isTelemetryBackendEnabled.mockReturnValue(false)
  delete process.env.NEXT_RUNTIME
  delete process.env.NEXT_PHASE
  write = jest.spyOn(process.stderr, 'write').mockImplementation(() => true)
  exit = jest.spyOn(process, 'exit').mockImplementation((() => undefined) as never)
})

afterEach(() => {
  write.mockRestore()
  exit.mockRestore()
  for (const [key, value] of [['NEXT_RUNTIME', saved.runtime], ['NEXT_PHASE', saved.phase]] as const) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
})

describe('instrumentation register', () => {
  it('does nothing outside the Node.js runtime', async () => {
    await register()
    expect(assertJwtSecretPolicy).not.toHaveBeenCalled()
    expect(registerTelemetryForNextjs).not.toHaveBeenCalled()
  })

  it('enforces the JWT secret policy on the Node.js runtime, but not during the production build', async () => {
    process.env.NEXT_RUNTIME = 'nodejs'
    await register()
    expect(assertJwtSecretPolicy).toHaveBeenCalledTimes(1)
    process.env.NEXT_PHASE = 'phase-production-build'
    await register()
    expect(assertJwtSecretPolicy).toHaveBeenCalledTimes(1)
  })

  it('exits non-zero with the policy message when the secret is unsafe', async () => {
    process.env.NEXT_RUNTIME = 'nodejs'
    assertJwtSecretPolicy.mockImplementationOnce(() => { throw new Error('weak secret') })
    await register()
    expect(write).toHaveBeenCalledWith('weak secret\n')
    expect(exit).toHaveBeenCalledWith(1)
    assertJwtSecretPolicy.mockImplementationOnce(() => { throw 'string failure' })
    await register()
    expect(write).toHaveBeenCalledWith('string failure\n')
  })

  it('starts telemetry only on Node.js with a backend configured', async () => {
    process.env.NEXT_RUNTIME = 'nodejs'
    await register()
    expect(registerTelemetryForNextjs).not.toHaveBeenCalled()
    isTelemetryBackendEnabled.mockReturnValue(true)
    await register()
    expect(registerTelemetryForNextjs).toHaveBeenCalledTimes(1)
    delete process.env.NEXT_RUNTIME
    await register()
    expect(registerTelemetryForNextjs).toHaveBeenCalledTimes(1)
  })

  it('exits when telemetry fails to start', async () => {
    process.env.NEXT_RUNTIME = 'nodejs'
    isTelemetryBackendEnabled.mockReturnValue(true)
    registerTelemetryForNextjs.mockRejectedValueOnce(new Error('otel down'))
    await register()
    expect(write).toHaveBeenCalledWith('otel down\n')
    registerTelemetryForNextjs.mockRejectedValueOnce('plain')
    await register()
    expect(write).toHaveBeenCalledWith('plain\n')
    expect(exit).toHaveBeenCalledTimes(2)
  })
})
