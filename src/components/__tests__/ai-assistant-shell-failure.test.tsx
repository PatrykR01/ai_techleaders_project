/** @jest-environment jsdom */
import * as React from 'react'
import { act, render } from '@testing-library/react'
import { afterEach, describe, expect, it, jest } from '@jest/globals'

jest.mock('@open-mercato/ai-assistant/frontend', () => {
  throw new Error('chunk failed')
})

import { AiAssistantShellIntegration } from '../AiAssistantShellIntegration'

afterEach(() => { jest.restoreAllMocks() })

describe('AiAssistantShellIntegration load failure', () => {
  it('logs the error and falls back to rendering the children unwrapped', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    const { getByText } = render(<AiAssistantShellIntegration tenantId="t" organizationId="o"><span>chat</span></AiAssistantShellIntegration>)
    await act(async () => undefined)
    expect(error).toHaveBeenCalledWith('Failed to load AI assistant integration', expect.any(Error))
    expect(getByText('chat')).toBeTruthy()
  })

  it('stays silent when the failure arrives after unmount', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    render(<AiAssistantShellIntegration tenantId="t" organizationId="o"><span>chat</span></AiAssistantShellIntegration>).unmount()
    await act(async () => undefined)
    expect(error).not.toHaveBeenCalled()
  })
})
