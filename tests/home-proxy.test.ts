import { describe, expect, it } from 'vitest'
import { NextRequest } from 'next/server'
import {
  getRedirectUrl,
  getRewrittenUrl,
  isRewrite,
  unstable_doesMiddlewareMatch,
} from 'next/experimental/testing/server'
import { config, proxy } from '@/proxy'
import { PUBLIC_PATHS } from '@/lib/config/site'
import { SESSION_HINT_COOKIE } from '@/lib/utils/session-hint'

const BASE = 'https://zqai.vanshajpoonia.com'
const request = (path: string, cookie?: string, method = 'GET') =>
  new NextRequest(`${BASE}${path}`, { method, headers: cookie ? { cookie } : {} })

describe('home proxy', () => {
  it('serves /welcome at / to a browser without the hint, query kept', () => {
    const response = proxy(request('/?accountDeleted=1'))
    expect(getRewrittenUrl(response)).toBe(`${BASE}/welcome?accountDeleted=1`)
  })

  it('treats an empty hint as signed out', () => {
    expect(isRewrite(proxy(request('/', `${SESSION_HINT_COOKIE}=`)))).toBe(true)
  })

  it('leaves / alone for a browser with the hint', () => {
    const response = proxy(request('/', `a=1; ${SESSION_HINT_COOKIE}=1`))
    expect(isRewrite(response)).toBe(false)
    expect(getRedirectUrl(response)).toBeNull()
  })

  it('only rewrites page loads', () => {
    expect(isRewrite(proxy(request('/', undefined, 'POST')))).toBe(false)
    expect(isRewrite(proxy(request('/', undefined, 'HEAD')))).toBe(true)
  })

  it('sends a direct /welcome to /', () => {
    const response = proxy(request('/welcome?x=1', `${SESSION_HINT_COOKIE}=1`))
    expect(response.status).toBe(308)
    expect(getRedirectUrl(response)).toBe(`${BASE}/?x=1`)
  })

  it('runs only on / and /welcome', () => {
    expect(unstable_doesMiddlewareMatch({ config, url: '/' })).toBe(true)
    expect(unstable_doesMiddlewareMatch({ config, url: '/welcome' })).toBe(true)
    for (const url of ['/c/abc', '/pricing', '/nova', '/api/auth/session', '/llms.txt']) {
      expect(unstable_doesMiddlewareMatch({ config, url })).toBe(false)
    }
  })

  it('keeps /welcome out of the sitemap', () => {
    expect(PUBLIC_PATHS).not.toContain('/welcome')
  })
})
