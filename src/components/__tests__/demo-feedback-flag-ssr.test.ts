import { describe, expect, it } from '@jest/globals'
import { isContactWidgetHidden } from '../demoFeedbackFlag'

describe('isContactWidgetHidden without a window', () => {
  it('is false on the server', () => {
    expect(typeof window).toBe('undefined')
    expect(isContactWidgetHidden()).toBe(false)
  })
})
