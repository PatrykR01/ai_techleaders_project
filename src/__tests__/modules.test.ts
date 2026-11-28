import { jest } from '@jest/globals'
import { describe, expect, it } from '@jest/globals'

const ENV_KEYS = [
  'OM_ENABLE_ENTERPRISE_MODULES',
  'OM_ENABLE_ENTERPRISE_MODULES_SSO',
  'OM_ENABLE_ENTERPRISE_MODULES_SECURITY',
  'OM_ENABLE_ENTERPRISE_MODULES_AGENTS',
] as const

function loadModules(env: Partial<Record<(typeof ENV_KEYS)[number], string>>): string[] {
  const saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]))
  for (const key of ENV_KEYS) delete process.env[key]
  Object.assign(process.env, env)
  try {
    let ids: string[] = []
    jest.isolateModules(() => {
      ids = (require('../modules') as { enabledModules: Array<{ id: string }> }).enabledModules.map((m) => m.id)
    })
    return ids
  } finally {
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key]
      else process.env[key] = saved[key]
    }
  }
}

describe('enabledModules', () => {
  it('always enables the core set plus the PCC overlay modules, in order', () => {
    const ids = loadModules({})
    expect(ids.slice(0, 5)).toEqual(['auth', 'api_keys', 'directory', 'configs', 'entities'])
    expect(ids.slice(-2)).toEqual(['b2g_clients', 'experts'])
    expect(ids).not.toContain('record_locks')
  })

  it('adds enterprise modules only behind the master flag', () => {
    expect(loadModules({ OM_ENABLE_ENTERPRISE_MODULES: 'true' })).toEqual(expect.arrayContaining(['record_locks', 'system_status_overlays']))
    const withoutMaster = loadModules({ OM_ENABLE_ENTERPRISE_MODULES_SSO: 'true', OM_ENABLE_ENTERPRISE_MODULES_SECURITY: 'true', OM_ENABLE_ENTERPRISE_MODULES_AGENTS: 'true' })
    for (const id of ['sso', 'security', 'agent_orchestrator', 'agent_examples']) expect(withoutMaster).not.toContain(id)
  })

  it('enables each enterprise feature flag independently', () => {
    const master = { OM_ENABLE_ENTERPRISE_MODULES: 'true' }
    expect(loadModules({ ...master, OM_ENABLE_ENTERPRISE_MODULES_SSO: 'true' })).toContain('sso')
    expect(loadModules({ ...master, OM_ENABLE_ENTERPRISE_MODULES_SECURITY: 'true' })).toContain('security')
    const agents = loadModules({ ...master, OM_ENABLE_ENTERPRISE_MODULES_AGENTS: 'true' })
    expect(agents).toEqual(expect.arrayContaining(['agent_orchestrator', 'agent_examples']))
    const none = loadModules(master)
    for (const id of ['sso', 'security', 'agent_orchestrator']) expect(none).not.toContain(id)
  })
})
