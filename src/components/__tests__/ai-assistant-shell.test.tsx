/** @jest-environment jsdom */
import * as React from 'react'
import { act, render } from '@testing-library/react'
import { describe, expect, it, jest } from '@jest/globals'

jest.mock('@open-mercato/ai-assistant/frontend', () => ({
  AiAssistantIntegration: ({ tenantId, organizationId, children }: any) => (
    <div data-testid="integration" data-tenant={tenantId} data-org={organizationId}>{children}</div>
  ),
}))

import { AiAssistantShellIntegration } from '../AiAssistantShellIntegration'

describe('AiAssistantShellIntegration', () => {
  it('renders nothing until the integration module loads, then wraps the children with the scope', async () => {
    const { container, getByTestId } = render(
      <AiAssistantShellIntegration tenantId="t1" organizationId="o1"><button type="button">chat</button></AiAssistantShellIntegration>,
    )
    expect(container.firstChild).toBeNull()
    await act(async () => undefined)
    const integration = getByTestId('integration')
    expect(integration.getAttribute('data-tenant')).toBe('t1')
    expect(integration.getAttribute('data-org')).toBe('o1')
    expect(integration.textContent).toBe('chat')
  })

  it('ignores a module that finishes loading after unmount', async () => {
    const view = render(<AiAssistantShellIntegration tenantId={null} organizationId={null}><i /></AiAssistantShellIntegration>)
    view.unmount()
    await act(async () => undefined)
    expect(view.container.firstChild).toBeNull()
  })
})
