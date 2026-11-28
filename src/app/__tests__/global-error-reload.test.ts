/** @jest-environment jsdom */
import { describe, expect, it, jest } from '@jest/globals'
import { reloadPage } from '../global-error-reload'

describe('reloadPage', () => {
  it('asks the browser to reload the current page', () => {
    // jsdom does not implement navigation and reports it through console.error, which proves reload() was reached.
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    reloadPage()
    expect(error).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('navigation') }))
    error.mockRestore()
  })
})
