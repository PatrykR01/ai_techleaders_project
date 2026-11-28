/** @jest-environment jsdom */
import { act, render } from '@testing-library/react'
import * as React from 'react'
import { describe, expect, it, jest } from '@jest/globals'

jest.mock('@open-mercato/shared/lib/logger', () => ({ createLogger: () => ({ child: () => ({ warn: jest.fn(), debug: jest.fn(), error: jest.fn() }) }) }))
jest.mock('@/modules', () => ({ enabledModules: [] }))
jest.mock('@open-mercato/shared/modules/overrides', () => ({ applyModuleOverridesFromEnabledModules: jest.fn() }))
jest.mock('@/.mercato/generated/enabled-module-ids.generated', () => ({ enabledModuleIds: [] }))
jest.mock('@/.mercato/generated/translations-fields.generated', () => ({}))
jest.mock('@/.mercato/generated/messages.client.generated', () => {
  throw new Error('messages chunk failed')
})

import { ClientBootstrapProvider } from '../ClientBootstrap'

describe('ClientBootstrapProvider in the browser', () => {
  it('renders children without registry groups and without suspending', () => {
    const { container } = render(<ClientBootstrapProvider profile="public"><p>child</p></ClientBootstrapProvider>)
    expect(container.textContent).toBe('child')
  })

  it('renders children immediately while registration continues in the background', async () => {
    const { container } = render(<ClientBootstrapProvider profile="portal"><p>child</p></ClientBootstrapProvider>)
    expect(container.textContent).toBe('child')
    await act(async () => undefined)
    expect(container.textContent).toBe('child')
  })

  it('keeps rendering when a registry group fails to load', async () => {
    const { container } = render(<ClientBootstrapProvider profile="message"><p>child</p></ClientBootstrapProvider>)
    await act(async () => undefined)
    expect(container.textContent).toBe('child')
  })
})
