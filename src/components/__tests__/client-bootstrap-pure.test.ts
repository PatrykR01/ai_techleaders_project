import { jest } from '@jest/globals'
import { describe, expect, it } from '@jest/globals'

jest.mock('@open-mercato/shared/lib/logger', () => ({ createLogger: () => ({ child: () => ({ warn: jest.fn(), debug: jest.fn(), error: jest.fn() }) }) }))

import {
  CLIENT_OVERRIDE_DOMAINS,
  OVERRIDE_DEPENDENT_GROUPS,
  groupsForProfile,
  profileUsesComponentOverrides,
  resolveClientBootstrapProfile,
  type ClientBootstrapProfile,
} from '../ClientBootstrap'

describe('resolveClientBootstrapProfile', () => {
  it.each([
    [null, 'public'],
    ['', 'public'],
    ['/', 'public'],
    ['/something', 'public'],
    ['/login', 'login'],
    ['/login/', 'login'],
    ['/login?next=/backend', 'login'],
    ['/backend', 'backend-dashboard'],
    ['/backend/', 'backend-dashboard'],
    ['/backend/messages', 'backend-messages'],
    ['/backend/messages/inbox', 'backend-messages'],
    ['/backend/messagesx', 'backend'],
    ['/backend/checkout/templates/abc/preview', 'backend-checkout'],
    ['/backend/checkout/templates/abc/preview/step', 'backend-checkout'],
    ['/backend/checkout/templates/abc', 'backend'],
    ['/backend/customers', 'backend'],
    ['/acme/portal', 'portal'],
    ['/acme/portal/orders', 'portal'],
    ['/pay', 'checkout'],
    ['/pay/abc', 'checkout'],
    ['/payx', 'public'],
    ['/messages/view', 'message'],
    ['/messages/view/42', 'message'],
    ['/messages/views', 'public'],
  ] as const)('maps %s to %s', (path, expected) => {
    expect(resolveClientBootstrapProfile(path)).toBe(expected)
  })
})

describe('profile configuration', () => {
  const all: ClientBootstrapProfile[] = ['public', 'login', 'backend', 'backend-dashboard', 'backend-messages', 'backend-checkout', 'portal', 'checkout', 'message']

  it('uses component overrides everywhere except public and message pages', () => {
    expect(all.filter(profileUsesComponentOverrides)).toEqual(['login', 'backend', 'backend-dashboard', 'backend-messages', 'backend-checkout', 'portal', 'checkout'])
  })

  it('loads registry groups per profile, translations first when present', () => {
    expect(groupsForProfile('backend-dashboard')).toEqual(['translations', 'injection', 'notifications', 'messages', 'dashboard'])
    expect(groupsForProfile('backend-messages')).toEqual(['translations', 'injection', 'notifications', 'messages'])
    expect(groupsForProfile('backend-checkout')).toEqual(['translations', 'injection', 'notifications', 'messages', 'payments'])
    expect(groupsForProfile('backend')).toEqual(['translations', 'injection', 'notifications', 'messages'])
    expect(groupsForProfile('portal')).toEqual(['translations', 'injection'])
    expect(groupsForProfile('checkout')).toEqual(['translations', 'injection', 'payments'])
    expect(groupsForProfile('message')).toEqual(['messages'])
    expect(groupsForProfile('public')).toEqual([])
    expect(groupsForProfile('login')).toEqual([])
  })

  it('only dispatches overrides for the domains and groups they affect', () => {
    expect([...CLIENT_OVERRIDE_DOMAINS]).toEqual(['widgets', 'notifications'])
    expect([...OVERRIDE_DEPENDENT_GROUPS].sort()).toEqual(['dashboard', 'injection', 'notifications'])
  })
})
