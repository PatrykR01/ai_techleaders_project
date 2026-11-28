import { beforeEach, describe, expect, it, jest } from '@jest/globals'

const t = jest.fn((key: string, fallback?: string) => `T(${key}|${fallback})`)
jest.mock('@open-mercato/shared/lib/i18n/server', () => ({ resolveTranslations: async () => ({ t }) }))

import { buildHomeQuickLinks } from '../homeQuickLinks'
import { resolveLocalizedAppMetadata, resolveLocalizedTitleMetadata } from '../metadata'

beforeEach(() => {
  t.mockClear()
})

describe('buildHomeQuickLinks', () => {
  it('shows only login without the example module', () => {
    expect(buildHomeQuickLinks([{ id: 'auth' }]).map((l) => l.href)).toEqual(['/login'])
  })

  it('adds the example links when the example module is enabled', () => {
    expect(buildHomeQuickLinks([{ id: 'example' }]).map((l) => l.href)).toEqual(['/login', '/example', '/backend/example', '/backend/todos', '/blog/123'])
  })
})

describe('metadata', () => {
  it('localizes app metadata', async () => {
    const meta = await resolveLocalizedAppMetadata()
    expect(meta.title).toBe('T(app.metadata.title|Open Mercato)')
    expect(String(meta.description)).toContain('app.metadata.description')
  })

  it('uses the translation key when provided', async () => {
    expect((await resolveLocalizedTitleMetadata({ titleKey: 'k', title: 'Title' })).title).toBe('T(k|Title)')
    expect((await resolveLocalizedTitleMetadata({ titleKey: 'k', fallback: 'Fb' })).title).toBe('T(k|Fb)')
    expect((await resolveLocalizedTitleMetadata({ titleKey: 'k' })).title).toBe('T(k|Open Mercato)')
  })

  it('falls back to the plain title without a key', async () => {
    expect((await resolveLocalizedTitleMetadata({ title: 'Plain' })).title).toBe('Plain')
    expect((await resolveLocalizedTitleMetadata({ fallback: 'Fb' })).title).toBe('Fb')
    expect((await resolveLocalizedTitleMetadata({})).title).toBe('Open Mercato')
    expect(t).not.toHaveBeenCalled()
  })
})
