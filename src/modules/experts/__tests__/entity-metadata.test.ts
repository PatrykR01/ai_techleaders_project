import { describe, expect, it } from '@jest/globals'
import { MetadataStorage } from '@mikro-orm/core'
import { Expert, ExpertSpecialization } from '../data/entities'

describe('experts entities', () => {
  it('can be instantiated', () => {
    const expert = new Expert()
    expert.displayName = 'Jan'
    const spec = new ExpertSpecialization()
    spec.code = 'kpa'
    expect(expert.displayName).toBe('Jan')
    expect(spec.code).toBe('kpa')
  })

  it('stamps timestamps through the column hooks', () => {
    const metas = Object.values(MetadataStorage.getMetadata()).filter((m: any) => ['Expert', 'ExpertSpecialization'].includes(m.className)) as any[]
    expect(metas.length).toBe(2)
    for (const meta of metas) {
      for (const prop of Object.values(meta.properties) as any[]) {
        if (typeof prop.onCreate === 'function') expect(prop.onCreate()).toBeInstanceOf(Date)
        if (typeof prop.onUpdate === 'function') expect(prop.onUpdate()).toBeInstanceOf(Date)
      }
    }
  })
})
