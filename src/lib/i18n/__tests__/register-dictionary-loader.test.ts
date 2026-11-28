import { beforeEach, describe, expect, it, jest } from '@jest/globals'

const registerAppDictionaryLoader = jest.fn()
const registerModules = jest.fn()
const loadI18nModules = jest.fn<(locale: string) => Promise<unknown[]>>(async () => [])

jest.mock('@open-mercato/shared/lib/i18n/server', () => ({ registerAppDictionaryLoader: (...a: unknown[]) => registerAppDictionaryLoader(...a) }))
jest.mock('@open-mercato/shared/lib/modules/registry', () => ({ registerModules: (...a: unknown[]) => registerModules(...a) }))
jest.mock('@/.mercato/generated/modules.i18n.loaders.generated', () => ({ loadI18nModules: (locale: string) => loadI18nModules(locale) }))

import { createAppDictionaryLoader } from '../register-dictionary-loader'

beforeEach(() => {
  registerModules.mockClear()
  loadI18nModules.mockClear()
})

describe('app dictionary loader', () => {
  it('registers itself with the i18n server on import', () => {
    expect(registerAppDictionaryLoader).toHaveBeenCalledTimes(1)
    expect(typeof registerAppDictionaryLoader.mock.calls[0][0]).toBe('function')
  })

  it.each(['en', 'pl', 'es', 'de', 'ko', 'xx'])('loads the %s dictionary (unknown locales fall back to en)', async (locale) => {
    const loader = createAppDictionaryLoader()
    const dictionary = await loader(locale as never)
    expect(typeof dictionary).toBe('object')
    expect(loadI18nModules).toHaveBeenCalledWith(locale)
  })

  it('registers locale modules only when some were loaded', async () => {
    const custom = jest.fn()
    const loadBaseDictionary = jest.fn(async () => ({ a: 1 }))
    const empty = createAppDictionaryLoader({ loadLocaleModules: (async () => []) as never, loadBaseDictionary, registerLocaleModules: custom })
    expect(await empty('en')).toEqual({ a: 1 })
    expect(custom).not.toHaveBeenCalled()
    const withModules = createAppDictionaryLoader({ loadLocaleModules: (async () => [{ id: 'm' }]) as never, loadBaseDictionary, registerLocaleModules: custom })
    await withModules('en')
    expect(custom).toHaveBeenCalledWith([{ id: 'm' }])
  })

  it('uses the shared registrar by default', async () => {
    loadI18nModules.mockResolvedValueOnce([{ id: 'm' }])
    await createAppDictionaryLoader()('en')
    expect(registerModules).toHaveBeenCalledWith([{ id: 'm' }])
  })
})
