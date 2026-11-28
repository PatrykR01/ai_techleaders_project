/** @jest-environment jsdom */
import * as React from 'react'
import { act, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'

const reloadPage = jest.fn()
const reportDevRuntimeError = jest.fn()
jest.mock('../global-error-reload', () => ({ reloadPage: () => reloadPage() }))
jest.mock('@open-mercato/shared/lib/dev-runtime/report', () => ({ reportDevRuntimeError: (...a: unknown[]) => reportDevRuntimeError(...a) }))
jest.mock('@open-mercato/ui/primitives/button', () => ({ Button: ({ children, onClick }: any) => <button type="button" onClick={onClick}>{children}</button> }))

import GlobalError, { isNetworkError } from '../global-error'

let consoleError: jest.SpiedFunction<typeof console.error>
beforeEach(() => {
  jest.clearAllMocks()
  // <html>/<body> inside a test container triggers React DOM-nesting warnings that are irrelevant here.
  consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
})
afterEach(() => {
  consoleError.mockRestore()
  Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
})

describe('isNetworkError', () => {
  it.each([
    [{ name: 'ChunkLoadError' }],
    [new Error('Loading chunk 5 failed')],
    [new Error('Loading CSS chunk 9 failed')],
    [new Error('Failed to fetch')],
    [new Error('NetworkError when attempting')],
    [{ code: 'ERR_INTERNET_DISCONNECTED' }],
    [{ message: 'net::ERR_NETWORK_CHANGED' }],
    [{ message: 'err_network' }],
    [new Error('Network request failed')],
  ])('detects %j', (error) => {
    expect(isNetworkError(error)).toBe(true)
  })

  it.each([[null], [undefined], [''], [new Error('boom')], [{ name: 5, message: {}, code: [] }]])('ignores %j', (error) => {
    expect(isNetworkError(error)).toBe(false)
  })
})

describe('GlobalError', () => {
  it('shows a retry for generic errors and calls reset', () => {
    const reset = jest.fn()
    const error = new Error('boom')
    const { getByText } = render(<GlobalError error={error} reset={reset} />)
    expect(getByText('Something went wrong')).toBeTruthy()
    fireEvent.click(getByText('Try again'))
    expect(reset).toHaveBeenCalledTimes(1)
    expect(reloadPage).not.toHaveBeenCalled()
    expect(reportDevRuntimeError).toHaveBeenCalledWith({ kind: 'global-error', error })
  })

  it('shows the offline view for network errors and retries with a page reload', () => {
    const reset = jest.fn()
    const { getByText } = render(<GlobalError error={new Error('Failed to fetch')} reset={reset} />)
    expect(getByText('You appear to be offline')).toBeTruthy()
    fireEvent.click(getByText('Retry now'))
    expect(reloadPage).toHaveBeenCalledTimes(1)
    expect(reset).not.toHaveBeenCalled()
  })

  it('starts in the offline view when the browser reports offline, and recovers on "online"', () => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true })
    const { getByText, queryByText } = render(<GlobalError error={new Error('boom')} reset={jest.fn()} />)
    expect(getByText('You appear to be offline')).toBeTruthy()
    act(() => { window.dispatchEvent(new Event('online')) })
    expect(queryByText('You appear to be offline')).toBeNull()
    expect(reloadPage).not.toHaveBeenCalled()
  })

  it('goes offline on the "offline" event and reloads when the connection returns after a network error', () => {
    const { getByText } = render(<GlobalError error={new Error('boom')} reset={jest.fn()} />)
    act(() => { window.dispatchEvent(new Event('offline')) })
    expect(getByText('You appear to be offline')).toBeTruthy()
    const network = render(<GlobalError error={new Error('Failed to fetch')} reset={jest.fn()} />)
    act(() => { window.dispatchEvent(new Event('online')) })
    expect(reloadPage).toHaveBeenCalledTimes(1)
    network.unmount()
  })

  it('tolerates a browser that does not expose navigator.onLine', () => {
    Object.defineProperty(navigator, 'onLine', { value: undefined, configurable: true })
    const { getByText } = render(<GlobalError error={new Error('boom')} reset={jest.fn()} />)
    expect(getByText('Something went wrong')).toBeTruthy()
  })

  it('stops listening to connectivity events after unmount', () => {
    const view = render(<GlobalError error={new Error('Failed to fetch')} reset={jest.fn()} />)
    view.unmount()
    act(() => { window.dispatchEvent(new Event('online')) })
    expect(reloadPage).not.toHaveBeenCalled()
  })
})
