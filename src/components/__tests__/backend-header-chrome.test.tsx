/** @jest-environment jsdom */
import * as React from 'react'
import { act, fireEvent, render } from '@testing-library/react'
import { beforeEach, describe, expect, it, jest } from '@jest/globals'

const h = {
  chrome: { payload: null as any, isReady: false },
  t: (_key: string, fallback?: string) => fallback ?? _key,
}

jest.mock('next/dynamic', () => ({
  __esModule: true,
  default: (loader: () => Promise<any>, options: { loading?: () => unknown }) => {
    const Lazy = (props: Record<string, unknown>) => {
      const [Component, setComponent] = React.useState<any>(null)
      React.useEffect(() => {
        void loader().then((resolved) => setComponent(() => (resolved && resolved.default ? resolved.default : resolved)))
      }, [])
      if (!Component) return options.loading ? (options.loading() as React.ReactElement | null) : null
      return <Component {...props} />
    }
    return Lazy
  },
}))
jest.mock('next/link', () => ({ __esModule: true, default: ({ href, children, onClick }: any) => <a href={href} onClick={onClick}>{children}</a> }))
jest.mock('lucide-react', () => ({
  MoreHorizontal: () => <i data-icon="more" />,
  PlugZap: () => <i data-icon="plug" />,
  Settings: () => <i data-icon="settings" />,
  Mail: () => <i data-icon="mail" />,
}))
jest.mock('@open-mercato/shared/security/features', () => ({ hasFeature: (granted: string[], feature: string) => granted.includes(feature) }))
jest.mock('@open-mercato/ui/backend/AuthSessionGuard', () => ({ AuthSessionGuard: ({ serverUserId }: any) => <i data-testid="guard" data-user={String(serverUserId)} /> }))
jest.mock('@open-mercato/ui/primitives/icon-button', () => ({ IconButton: ({ children, ...rest }: any) => <button type="button" {...rest}>{children}</button> }))
jest.mock('@open-mercato/ui/primitives/popover', () => ({
  Popover: ({ open, onOpenChange, children }: any) => <div data-testid="popover" data-open={String(open)} onClick={() => onOpenChange(!open)}>{children}</div>,
  PopoverTrigger: ({ children }: any) => <>{children}</>,
  PopoverContent: ({ children }: any) => <div data-testid="popover-content">{children}</div>,
}))
jest.mock('@open-mercato/ui/backend/IntegrationsButton', () => ({ IntegrationsButton: () => <i data-testid="integrations-btn" /> }))
jest.mock('@open-mercato/ui/backend/ProfileDropdown', () => ({ ProfileDropdown: ({ email }: any) => <i data-testid="profile" data-email={String(email)} /> }))
jest.mock('@open-mercato/ui/backend/SettingsButton', () => ({ SettingsButton: () => <i data-testid="settings-btn" /> }))
jest.mock('@open-mercato/ui/backend/BackendChromeProvider', () => ({ useBackendChrome: () => h.chrome }))
jest.mock('@open-mercato/shared/lib/i18n/context', () => ({ useT: () => h.t }))
jest.mock('@/components/AiAssistantShellIntegration', () => ({ AiAssistantShellIntegration: ({ tenantId, organizationId, children }: any) => <div data-testid="ai-shell" data-tenant={tenantId} data-org={organizationId}>{children}</div> }))
jest.mock('@open-mercato/ai-assistant/frontend', () => ({ AiChatHeaderButton: () => <i data-testid="ai-chat" /> }))
jest.mock('@open-mercato/search/modules/search/frontend', () => ({ TopbarSearchInline: ({ embeddingConfigured, missingConfigMessage }: any) => <i data-testid="search" data-embed={String(embeddingConfigured)} data-msg={missingConfigMessage} /> }))
jest.mock('@/components/OrganizationSwitcher', () => ({ __esModule: true, default: () => <i data-testid="org-switcher" /> }))
jest.mock('@/components/NotificationBellWrapper', () => ({ NotificationBellWrapper: () => <i data-testid="bell" /> }))
jest.mock('@open-mercato/ui/backend/messages', () => ({ MessagesIcon: () => <i data-testid="messages-icon" /> }))

import { BackendHeaderChrome } from '../BackendHeaderChrome'

const props = { email: 'a@b.dev', userId: 'u1', embeddingConfigured: true, missingConfigMessage: 'configure me', tenantId: 't', organizationId: 'o' }
const everything = ['ai_assistant.view', 'search.global', 'notifications.view']
const routes = (...hrefs: string[]) => [{ items: hrefs.map((href) => ({ href })) }]

async function renderChrome(chrome: typeof h.chrome) {
  h.chrome = chrome
  let view!: ReturnType<typeof render>
  await act(async () => {
    view = render(<BackendHeaderChrome {...props} />)
  })
  return view
}

beforeEach(() => {
  h.chrome = { payload: null, isReady: false }
})

describe('BackendHeaderChrome', () => {
  it('renders only the always-on controls before the chrome payload is ready', async () => {
    const { getByTestId, queryByTestId, container } = await renderChrome({ payload: null, isReady: false })
    expect(getByTestId('guard').getAttribute('data-user')).toBe('u1')
    expect(getByTestId('settings-btn')).toBeTruthy()
    expect(getByTestId('profile').getAttribute('data-email')).toBe('a@b.dev')
    for (const id of ['ai-shell', 'search', 'org-switcher', 'messages-icon', 'bell', 'integrations-btn']) expect(queryByTestId(id)).toBeNull()
    expect(container.querySelectorAll('a').length).toBe(1)
  })

  it('shows every lazy control the user is granted once ready', async () => {
    const { getByTestId } = await renderChrome({ payload: { grantedFeatures: everything, groups: routes('/backend/integrations', '/backend/messages') }, isReady: true })
    expect(getByTestId('ai-shell').getAttribute('data-tenant')).toBe('t')
    expect(getByTestId('ai-shell').getAttribute('data-org')).toBe('o')
    expect(getByTestId('ai-chat')).toBeTruthy()
    expect(getByTestId('search').getAttribute('data-embed')).toBe('true')
    expect(getByTestId('search').getAttribute('data-msg')).toBe('configure me')
    for (const id of ['org-switcher', 'messages-icon', 'bell', 'integrations-btn']) expect(getByTestId(id)).toBeTruthy()
  })

  it('omits controls the user lacks features or routes for', async () => {
    const { queryByTestId, getByTestId } = await renderChrome({ payload: { grantedFeatures: [], groups: [] }, isReady: true })
    for (const id of ['ai-shell', 'search', 'messages-icon', 'bell', 'integrations-btn']) expect(queryByTestId(id)).toBeNull()
    expect(getByTestId('org-switcher')).toBeTruthy()
  })

  it('treats hidden, disabled and missing routes as not visible, and finds nested ones', async () => {
    const groups = [
      { items: [{ href: '/backend/integrations', hidden: true }, { href: '/backend/messages', enabled: false }] },
      { items: [{ href: '/other', children: [{ href: '/x', children: [{ href: '/backend/messages' }] }] }] },
      {},
    ]
    const { queryByTestId, getByTestId } = await renderChrome({ payload: { groups }, isReady: true })
    expect(queryByTestId('integrations-btn')).toBeNull()
    expect(getByTestId('messages-icon')).toBeTruthy()
  })

  it('lists mobile actions and closes the menu when one is chosen', async () => {
    const { container, getByTestId, getAllByTestId } = await renderChrome({ payload: { groups: routes('/backend/integrations', '/backend/messages') }, isReady: true })
    const hrefs = Array.from(getByTestId('popover-content').querySelectorAll('a')).map((a) => a.getAttribute('href'))
    expect(hrefs).toEqual(['/backend/integrations', '/backend/settings', '/backend/messages'])
    const popover = getAllByTestId('popover')[0]
    fireEvent.click(popover.querySelector('button')!)
    expect(popover.getAttribute('data-open')).toBe('true')
    fireEvent.click(popover.querySelector('a')!)
    expect(popover.getAttribute('data-open')).toBe('false')
    expect(container.querySelector('button[aria-label="More actions"]')).not.toBeNull()
  })

  it('keeps messages out of the mobile menu until ready', async () => {
    const { getByTestId } = await renderChrome({ payload: { groups: routes('/backend/messages') }, isReady: false })
    const hrefs = Array.from(getByTestId('popover-content').querySelectorAll('a')).map((a) => a.getAttribute('href'))
    expect(hrefs).toEqual(['/backend/settings'])
  })
})
