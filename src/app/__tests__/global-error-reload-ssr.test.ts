import { describe, expect, it } from '@jest/globals'
import { reloadPage } from '../global-error-reload'

describe('reloadPage without a window', () => {
  it('is a no-op on the server', () => {
    expect(typeof window).toBe('undefined')
    expect(() => reloadPage()).not.toThrow()
  })
})
