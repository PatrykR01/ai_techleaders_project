/** @jest-environment jsdom */
import * as React from 'react'
import { act, fireEvent, render } from '@testing-library/react'
import { beforeEach, describe, expect, it, jest } from '@jest/globals'

jest.mock('next/link', () => ({ __esModule: true, default: ({ href, children, className }: any) => <a href={href} className={className}>{children}</a> }))
jest.mock('lucide-react', () => ({ X: () => <svg data-testid="x" /> }))
jest.mock('@/components/ui/button', () => ({ Button: ({ children, onClick }: any) => <button type="button" onClick={onClick}>{children}</button> }))
jest.mock('@open-mercato/ui/primitives/icon-button', () => ({ IconButton: ({ children, onClick, ...rest }: any) => <button type="button" onClick={onClick} aria-label={rest['aria-label']}>{children}</button> }))
jest.mock('@open-mercato/shared/lib/i18n/context', () => ({ useT: () => (key: string, fallback?: string) => fallback ?? key }))

import { GlobalNoticeBars } from '../GlobalNoticeBars'

function clearCookies() {
  for (const cookie of document.cookie.split(';')) {
    const name = cookie.split('=')[0]?.trim()
    if (name) document.cookie = `${name}=; path=/; max-age=0`
  }
}

beforeEach(() => clearCookies())

describe('GlobalNoticeBars', () => {
  it('shows both notices on a first visit in demo mode', async () => {
    const { container } = render(<GlobalNoticeBars demoModeEnabled />)
    await act(async () => undefined)
    expect(container.textContent).toContain('Demo Environment')
    expect(container.textContent).toContain('essential cookies')
    expect(container.querySelectorAll('a[href="/privacy"]').length).toBe(2)
    expect(container.querySelector('a[href="/terms"]')).not.toBeNull()
  })

  it('hides the demo notice outside demo mode', async () => {
    const { container } = render(<GlobalNoticeBars demoModeEnabled={false} />)
    await act(async () => undefined)
    expect(container.textContent).not.toContain('Demo Environment')
    expect(container.textContent).toContain('essential cookies')
  })

  it('renders nothing once both notices were acknowledged', async () => {
    document.cookie = 'om_demo_notice_ack=ack; path=/'
    document.cookie = 'om_cookie_notice_ack=ack; path=/'
    const { container } = render(<GlobalNoticeBars demoModeEnabled />)
    await act(async () => undefined)
    expect(container.firstChild).toBeNull()
  })

  it('dismisses the demo notice and remembers it', async () => {
    const { container, getByLabelText } = render(<GlobalNoticeBars demoModeEnabled />)
    await act(async () => undefined)
    fireEvent.click(getByLabelText('Dismiss demo notice'))
    expect(container.textContent).not.toContain('Demo Environment')
    expect(document.cookie).toContain('om_demo_notice_ack=ack')
  })

  it('records the cookie choice for accept and dismiss separately', async () => {
    const accept = render(<GlobalNoticeBars demoModeEnabled={false} />)
    await act(async () => undefined)
    fireEvent.click(accept.getByText('Accept cookies'))
    expect(document.cookie).toContain('om_cookie_notice_ack=ack')
    expect(accept.container.firstChild).toBeNull()
    accept.unmount()
    clearCookies()
    const dismiss = render(<GlobalNoticeBars demoModeEnabled={false} />)
    await act(async () => undefined)
    fireEvent.click(dismiss.getByText('Dismiss'))
    expect(document.cookie).toContain('om_cookie_notice_ack=dismissed')
  })

  it('shows only the demo notice when cookies were already acknowledged', async () => {
    document.cookie = 'om_cookie_notice_ack=ack; path=/'
    const { container } = render(<GlobalNoticeBars demoModeEnabled />)
    await act(async () => undefined)
    expect(container.textContent).toContain('Demo Environment')
    expect(container.textContent).not.toContain('essential cookies')
  })

  it('preserves cookie values containing "="', async () => {
    document.cookie = 'om_cookie_notice_ack=a=b; path=/'
    document.cookie = 'om_demo_notice_ack=x=y; path=/'
    const { container } = render(<GlobalNoticeBars demoModeEnabled />)
    await act(async () => undefined)
    expect(container.firstChild).toBeNull()
  })
})
