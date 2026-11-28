import { describe, expect, it } from '@jest/globals'
import { MetadataStorage } from '@mikro-orm/core'
import { Buyer, Recipient } from '../data/entities'

describe.each([
  ['Buyer', Buyer],
  ['Recipient', Recipient],
])('%s entity timestamps', (_name, entity) => {
  it('stamps created_at on create and updated_at on update', () => {
    const meta = Object.values(MetadataStorage.getMetadata()).find((m: any) => m.className === entity.name) as any
    expect(meta.properties.createdAt.onCreate()).toBeInstanceOf(Date)
    expect(meta.properties.updatedAt.onUpdate()).toBeInstanceOf(Date)
  })
})
