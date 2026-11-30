/** @jest-environment jsdom */
import * as React from 'react'
import { fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'

jest.mock('@/components/ui/button', () => ({
  Button: ({ children, asChild, disabled, variant }: any) => (asChild ? <span data-variant={variant}>{children}</span> : <button type="button" disabled={disabled} data-variant={variant}>{children}</button>),
}))
jest.mock('@/components/ui/checkbox', () => ({
  Checkbox: ({ id, checked, onCheckedChange }: any) => <input id={id} type="checkbox" checked={checked} onChange={(e) => onCheckedChange(e.target.checked)} />,
}))
jest.mock('lucide-react', () => {
  const icon = (name: string) => () => <i data-icon={name} />
  return { Shield: icon('shield'), Users: icon('users'), Briefcase: icon('briefcase'), Info: icon('info'), Rocket: icon('rocket'), ArrowRight: icon('arrow'), BookOpen: icon('book') }
})
jest.mock('@open-mercato/core/modules/api_docs/lib/resources', () => ({
  getApiDocsResources: () => [
    { href: 'https://docs.example.com', label: 'Docs', description: 'Read', external: true, actionLabel: 'Open docs' },
    { href: '/api/docs/openapi', label: 'OpenAPI', description: 'Spec' },
  ],
}))
jest.mock('next/link', () => ({ __esModule: true, default: ({ href, children }: any) => <a href={href}>{children}</a> }))
jest.mock('@open-mercato/shared/lib/i18n/context', () => ({
  useT: () => (_key: string, fallback: string, vars?: Record<string, string>) =>
    vars ? Object.entries(vars).reduce((text, [k, v]) => text.replace(`{${k}}`, v), fallback) : fallback,
}))

import { RoleTile, StartPageContent } from '../StartPageContent'

beforeEach(() => {
  document.cookie = 'start_page_dismissed=; path=/; max-age=0'
})
afterEach(() => { jest.restoreAllMocks() })

describe('StartPageContent', () => {
  it('shows the three role logins, the API resources and the base URL', () => {
    const { container, getByText } = render(<StartPageContent showStartPage apiBaseUrl="https://api.example.com" />)
    const hrefs = Array.from(container.querySelectorAll('a')).map((a) => a.getAttribute('href'))
    expect(hrefs).toEqual(expect.arrayContaining(['/login?role=superadmin', '/login?role=admin', '/login?role=employee', 'https://docs.example.com', '/api/docs/openapi']))
    expect(container.querySelector('a[href="https://docs.example.com"]')?.getAttribute('target')).toBe('_blank')
    expect(container.querySelector('a[href="https://docs.example.com"]')?.getAttribute('rel')).toBe('noreferrer')
    expect(container.querySelector('a[href="/api/docs/openapi"]')?.getAttribute('target')).toBeNull()
    expect(getByText('Open docs')).toBeTruthy()
    expect(getByText('Open link')).toBeTruthy()
    expect(getByText('https://api.example.com')).toBeTruthy()
    expect(getByText('Login as Super Admin')).toBeTruthy()
    expect(container.textContent).not.toContain('Launch your own workspace')
    expect((container.querySelector('#show-start-page') as HTMLInputElement).checked).toBe(true)
  })

  it('offers onboarding and disables the superadmin login when onboarding is available', () => {
    const { container, getByText, queryByText } = render(<StartPageContent showStartPage={false} showOnboardingCta apiBaseUrl="x" />)
    expect(container.querySelector('a[href="/onboarding"]')).not.toBeNull()
    expect(getByText('Superadmin login disabled')).toBeTruthy()
    expect(container.textContent).toContain('Superadmin demo access is not enabled')
    expect(container.querySelector('a[href="https://github.com/open-mercato"]')).not.toBeNull()
    expect(queryByText('Login as Super Admin')).toBeNull()
    expect((container.querySelector('#show-start-page') as HTMLInputElement).checked).toBe(false)
  })

  it('re-enables the start page by clearing the dismissal cookie', () => {
    document.cookie = 'start_page_dismissed=1; path=/'
    const { container } = render(<StartPageContent showStartPage={false} apiBaseUrl="x" />)
    fireEvent.click(container.querySelector('#show-start-page')!)
    expect(document.cookie).not.toContain('start_page_dismissed=1')
    expect((container.querySelector('#show-start-page') as HTMLInputElement).checked).toBe(true)
  })

  it('dismisses the start page with a cookie and navigates away', () => {
    // jsdom reports unimplemented navigation through console.error, which proves location.assign('/') was reached.
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    window.history.pushState({}, '', '/start')
    const { container } = render(<StartPageContent showStartPage apiBaseUrl="x" />)
    fireEvent.click(container.querySelector('#show-start-page')!)
    expect(document.cookie).toContain('start_page_dismissed=1')
    expect(error.mock.calls.some((call) => String((call[0] as { message?: string })?.message ?? call[0]).includes('navigation'))).toBe(true)
  })
})

describe('RoleTile', () => {
  const base = { icon: <i />, title: 'Role', description: 'Desc', features: ['one', 'two'], loginUrl: '/login?role=x' }

  it('renders features and a login link using the given variant', () => {
    const { container, getByText } = render(<RoleTile {...base} variant="outline" />)
    expect(container.querySelectorAll('li').length).toBe(2)
    expect(getByText('Login as Role')).toBeTruthy()
    expect(container.querySelector('[data-variant="outline"]')).not.toBeNull()
  })

  it('falls back to the default variant', () => {
    expect(render(<RoleTile {...base} />).container.querySelector('[data-variant="default"]')).not.toBeNull()
  })

  it('renders a disabled button with the default label and no message', () => {
    const { getByText, container } = render(<RoleTile {...base} disabled />)
    expect((getByText('Login unavailable') as HTMLButtonElement).disabled).toBe(true)
    expect(container.querySelector('p.text-center')).toBeNull()
  })

  it('renders a custom disabled label and message', () => {
    const { getByText } = render(<RoleTile {...base} disabled disabledCtaLabel="Nope" disabledMessage={<b>why</b>} />)
    expect(getByText('Nope')).toBeTruthy()
    expect(getByText('why')).toBeTruthy()
  })
})
