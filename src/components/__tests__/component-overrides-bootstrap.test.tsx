/** @jest-environment jsdom */
import * as React from 'react'
import { act, render } from '@testing-library/react'
import { describe, expect, it, jest } from '@jest/globals'

const h = {
  ensure: jest.fn<() => Promise<void>>(async () => undefined),
  error: jest.fn(),
}

jest.mock('@open-mercato/shared/lib/logger', () => ({ createLogger: () => ({ child: () => ({ error: (...a: unknown[]) => h.error(...a) }) }) }))
jest.mock('@open-mercato/ui/backend/injection/ComponentOverrideProvider', () => ({
  ComponentOverrideProvider: ({ overrides, children }: any) => <div data-testid="provider" data-overrides={JSON.stringify(overrides)}>{children}</div>,
}))
jest.mock('@/components/ClientBootstrap', () => ({
  ensureModuleOverridesApplied: () => h.ensure(),
  profileUsesComponentOverrides: (profile: string) => profile === 'backend',
}))
jest.mock('@open-mercato/shared/modules/overrides', () => ({ applyComponentOverridesToEntries: (entries: unknown[]) => entries }))
jest.mock('@/.mercato/generated/component-overrides.generated', () => ({
  componentOverrideEntries: [{ componentOverrides: [{ id: 'o1' }, { id: 'o2' }] }, {}],
}))

import ComponentOverridesBootstrap, { ComponentOverridesBootstrap as Named } from '../ComponentOverridesBootstrap'

const overridesOf = (el: HTMLElement) => JSON.parse(el.getAttribute('data-overrides')!)

// Module-level state caches the load promise, so the cases below run in a deliberate order:
// failure (promise is reset) -> success via the login profile -> cached reuse -> disabled profile.
describe('ComponentOverridesBootstrap', () => {
  it('exports the component as default and named', () => {
    expect(ComponentOverridesBootstrap).toBe(Named)
  })

  it('logs a failed load, keeps rendering children with no overrides, and allows a retry', async () => {
    h.ensure.mockRejectedValueOnce(new Error('dispatch failed'))
    const { getByTestId } = render(<ComponentOverridesBootstrap profile={'backend' as never}><p>child</p></ComponentOverridesBootstrap>)
    await act(async () => undefined)
    expect(h.error).toHaveBeenCalledWith('Failed to load component overrides', { err: expect.any(Error) })
    expect(overridesOf(getByTestId('provider'))).toEqual([])
  })

  it('suspends the login profile until overrides load, then provides the flattened list', async () => {
    let resolve!: () => void
    h.ensure.mockImplementationOnce(() => new Promise<void>((r) => { resolve = r }))
    let view!: ReturnType<typeof render>
    await act(async () => {
      view = render(
        <React.Suspense fallback={<span data-testid="fallback" />}>
          <ComponentOverridesBootstrap profile={'login' as never}><p>child</p></ComponentOverridesBootstrap>
        </React.Suspense>,
      )
    })
    expect(view.queryByTestId('fallback')).not.toBeNull()
    await act(async () => resolve())
    expect(overridesOf(await view.findByTestId('provider'))).toEqual([{ id: 'o1' }, { id: 'o2' }])
  })

  it('loads overrides after mount for override-using profiles, reusing the cached load', async () => {
    const { getByTestId } = render(<ComponentOverridesBootstrap profile={'backend' as never}><p>child</p></ComponentOverridesBootstrap>)
    await act(async () => undefined)
    expect(overridesOf(getByTestId('provider'))).toEqual([{ id: 'o1' }, { id: 'o2' }])
  })

  it('provides no overrides for profiles that do not use them, and resets when disabled', async () => {
    const { getByTestId, rerender } = render(<ComponentOverridesBootstrap profile={'backend' as never}><p>child</p></ComponentOverridesBootstrap>)
    await act(async () => undefined)
    rerender(<ComponentOverridesBootstrap profile={'portal' as never}><p>child</p></ComponentOverridesBootstrap>)
    await act(async () => undefined)
    expect(overridesOf(getByTestId('provider'))).toEqual([])
  })

  it('ignores a load that finishes after unmount', async () => {
    const view = render(<ComponentOverridesBootstrap profile={'backend' as never}><p>child</p></ComponentOverridesBootstrap>)
    view.unmount()
    await act(async () => undefined)
  })
})
