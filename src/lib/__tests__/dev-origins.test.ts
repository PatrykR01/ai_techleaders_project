import { describe, expect, it } from '@jest/globals'
import { resolveAllowedDevOrigins } from '../dev-origins'

const sorted = (values: string[]) => [...values].sort()

describe('resolveAllowedDevOrigins', () => {
  it('returns nothing without configuration', () => {
    expect(resolveAllowedDevOrigins({} as never)).toEqual([])
  })

  it('reads hostnames from APP_URL and NEXT_PUBLIC_APP_URL, ignoring blanks and invalid URLs', () => {
    expect(resolveAllowedDevOrigins({ APP_URL: 'https://app.example.com/path', NEXT_PUBLIC_APP_URL: '   ' } as never)).toEqual(['app.example.com'])
    expect(resolveAllowedDevOrigins({ APP_URL: 'not a url', NEXT_PUBLIC_APP_URL: 'also bad' } as never)).toEqual([])
  })

  it('expands every local alias when a local host is configured', () => {
    expect(sorted(resolveAllowedDevOrigins({ APP_URL: 'http://localhost:3000' } as never))).toEqual(
      sorted(['localhost', '127.0.0.1', '[::1]', '0.0.0.0', 'host.docker.internal']),
    )
    expect(resolveAllowedDevOrigins({ APP_URL: 'http://[::1]:3000' } as never)).toContain('localhost')
  })

  it('accepts URLs, bare hostnames and wildcard entries from APP_ALLOWED_ORIGINS', () => {
    const origins = resolveAllowedDevOrigins({
      APP_ALLOWED_ORIGINS: 'https://a.example.com, b.example.com:3000, *.wild.dev, **.deep.dev , ::1',
    } as never)
    expect(origins).toEqual(expect.arrayContaining(['a.example.com', 'b.example.com', '*.wild.dev', '**.deep.dev', '[::1]', 'localhost']))
  })

  it('rejects dotless non-local hosts, whitespace entries and empty values', () => {
    expect(resolveAllowedDevOrigins({ APP_ALLOWED_ORIGINS: 'intranet, bad entry,,  ' } as never)).toEqual([])
  })

  it('falls back to normalizing hostnames that URL cannot parse', () => {
    expect(resolveAllowedDevOrigins({ APP_ALLOWED_ORIGINS: '*.example.com' } as never)).toEqual(['*.example.com'])
    expect(resolveAllowedDevOrigins({ APP_ALLOWED_ORIGINS: 'a b' } as never)).toEqual([])
    expect(resolveAllowedDevOrigins({ APP_ALLOWED_ORIGINS: '[bad' } as never)).toEqual([])
    expect(resolveAllowedDevOrigins({ APP_ALLOWED_ORIGINS: 'foo:99999' } as never)).toEqual([])
    expect(resolveAllowedDevOrigins({ APP_ALLOWED_ORIGINS: 'foo.bar:99999' } as never)).toEqual(['foo.bar:99999'])
  })

  it('defaults to process.env', () => {
    const previous = process.env.APP_ALLOWED_ORIGINS
    process.env.APP_ALLOWED_ORIGINS = 'env.example.com'
    try {
      expect(resolveAllowedDevOrigins()).toContain('env.example.com')
    } finally {
      if (previous === undefined) delete process.env.APP_ALLOWED_ORIGINS
      else process.env.APP_ALLOWED_ORIGINS = previous
    }
  })
})
