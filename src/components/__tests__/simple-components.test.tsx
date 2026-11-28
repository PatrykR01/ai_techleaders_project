/** @jest-environment jsdom */
import * as React from 'react'
import { render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'

const notificationBell = jest.fn((_props: unknown) => <span data-testid="bell" />)
jest.mock('@open-mercato/ui/primitives/button', () => ({ Button: 'btn', buttonVariants: 'variants' }))
jest.mock('@open-mercato/ui/primitives/checkbox', () => ({ Checkbox: 'chk', checkboxVariants: 'chkv' }))
jest.mock('@open-mercato/ui/backend/notifications', () => ({ NotificationBell: (props: unknown) => notificationBell(props) }))
jest.mock('@/.mercato/generated/notifications.client.generated', () => ({ getNotificationRenderers: () => ({ custom: true }) }))
jest.mock('@open-mercato/shared/lib/i18n/context', () => ({
  useT: () => 'translator',
  I18nProvider: ({ children, ...rest }: any) => <div data-testid="i18n" data-props={JSON.stringify(rest)}>{children}</div>,
}))
jest.mock('next/navigation', () => ({ usePathname: () => '/backend/x' }))
jest.mock('@open-mercato/ui/theme/ThemeProvider', () => ({ ThemeProvider: ({ children }: any) => <div data-testid="theme">{children}</div> }))
jest.mock('@open-mercato/ui/theme/QueryProvider', () => ({ QueryProvider: ({ children }: any) => <div data-testid="query">{children}</div> }))
jest.mock('@open-mercato/ui/frontend/Layout', () => ({ FrontendLayout: ({ children, footer }: any) => <main>{children}{footer}</main> }))
jest.mock('@open-mercato/ui/frontend/AuthFooter', () => ({ AuthFooter: () => <footer data-testid="footer" /> }))
jest.mock('@/components/ClientBootstrap', () => ({
  ClientBootstrapProvider: ({ children, profile }: any) => <div data-testid="bootstrap" data-profile={profile}>{children}</div>,
  resolveClientBootstrapProfile: (path: string) => `profile:${path}`,
}))
jest.mock('@/components/GlobalNoticeBars', () => ({ GlobalNoticeBars: ({ demoModeEnabled }: any) => <aside data-testid="notice" data-demo={String(demoModeEnabled)} /> }))
jest.mock('@/components/ComponentOverridesBootstrap', () => ({ ComponentOverridesBootstrap: ({ children, profile }: any) => <div data-testid="overrides" data-profile={profile}>{children}</div> }))

import { Button, buttonVariants } from '../ui/button'
import { Checkbox, checkboxVariants } from '../ui/checkbox'
import { Input } from '../ui/input'
import { Label } from '../ui/label'
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '../ui/card'
import { NotificationBellWrapper } from '../NotificationBellWrapper'
import { HIDE_CONTACT_FLAG_KEY, isContactWidgetHidden } from '../demoFeedbackFlag'
import { AppProviders } from '../AppProviders'

describe('ui re-exports and primitives', () => {
  it('re-exports the shared button and checkbox', () => {
    expect([Button, buttonVariants, Checkbox, checkboxVariants]).toEqual(['btn', 'variants', 'chk', 'chkv'])
  })

  it('Input renders with data-slot and merges classes', () => {
    const { container } = render(<Input type="email" className="extra" placeholder="p" />)
    const input = container.querySelector('input')!
    expect(input.getAttribute('data-slot')).toBe('input')
    expect(input.getAttribute('type')).toBe('email')
    expect(input.className).toContain('extra')
  })

  it('Label renders with data-slot', () => {
    const { container } = render(<Label className="x" htmlFor="a">Name</Label>)
    const label = container.querySelector('label')!
    expect(label.getAttribute('data-slot')).toBe('label')
    expect(label.textContent).toBe('Name')
    expect(label.className).toContain('x')
  })

  it('Card parts render their slots with custom classes', () => {
    const { container } = render(
      <Card className="c1">
        <CardHeader className="c2"><CardTitle className="c3">T</CardTitle><CardDescription className="c4">D</CardDescription><CardAction className="c5">A</CardAction></CardHeader>
        <CardContent className="c6">C</CardContent>
        <CardFooter className="c7">F</CardFooter>
      </Card>,
    )
    const slots = Array.from(container.querySelectorAll('[data-slot]')).map((el) => el.getAttribute('data-slot'))
    expect(slots).toEqual(['card', 'card-header', 'card-title', 'card-description', 'card-action', 'card-content', 'card-footer'])
    for (const cls of ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7']) expect(container.querySelector(`.${cls}`)).not.toBeNull()
  })
})

describe('NotificationBellWrapper', () => {
  it('passes the translator and the generated renderers', () => {
    const { getByTestId } = render(<NotificationBellWrapper />)
    expect(getByTestId('bell')).toBeTruthy()
    expect(notificationBell).toHaveBeenCalledWith({ t: 'translator', customRenderers: { custom: true } })
  })
})

describe('isContactWidgetHidden', () => {
  beforeEach(() => window.localStorage.clear())
  afterEach(() => jest.restoreAllMocks())

  it('is false without a stored flag', () => {
    expect(isContactWidgetHidden()).toBe(false)
  })

  it('parses the stored flag, treating unknown values as true', () => {
    window.localStorage.setItem(HIDE_CONTACT_FLAG_KEY, 'true')
    expect(isContactWidgetHidden()).toBe(true)
    window.localStorage.setItem(HIDE_CONTACT_FLAG_KEY, 'false')
    expect(isContactWidgetHidden()).toBe(false)
    window.localStorage.setItem(HIDE_CONTACT_FLAG_KEY, 'whatever')
    expect(isContactWidgetHidden()).toBe(true)
  })

  it('is false when storage throws', () => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied') })
    expect(isContactWidgetHidden()).toBe(false)
  })
})

describe('AppProviders', () => {
  const props = { locale: 'en', dict: {}, localeLocked: false, supportedLocales: ['en'], demoModeEnabled: true } as never

  it('nests the providers around the page and shows the notice bars when enabled', () => {
    const { getByTestId, queryByTestId } = render(<AppProviders {...(props as object)} noticeBarsEnabled><p>page</p></AppProviders>)
    expect(getByTestId('bootstrap').getAttribute('data-profile')).toBe('profile:/backend/x')
    expect(getByTestId('overrides').getAttribute('data-profile')).toBe('profile:/backend/x')
    expect(getByTestId('footer')).toBeTruthy()
    expect(getByTestId('notice').getAttribute('data-demo')).toBe('true')
    expect(JSON.parse(getByTestId('i18n').getAttribute('data-props')!)).toMatchObject({ locale: 'en', localeLocked: false })
    expect(queryByTestId('theme')).not.toBeNull()
    expect(queryByTestId('query')).not.toBeNull()
  })

  it('omits the notice bars when disabled', () => {
    const { queryByTestId } = render(<AppProviders {...(props as object)} noticeBarsEnabled={false}><p>page</p></AppProviders>)
    expect(queryByTestId('notice')).toBeNull()
  })
})
