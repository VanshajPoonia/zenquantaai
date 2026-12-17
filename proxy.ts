import { NextResponse, type NextRequest } from 'next/server'
import { hasSessionHint } from '@/lib/utils/session-hint'

// Browsers without the session hint get "/" from app/welcome, so the landing page
// is in the server HTML. Browsers with it get the workspace exactly as before.
export function proxy(request: NextRequest) {
  const url = request.nextUrl.clone()

  // /welcome only exists behind "/", never as its own address.
  if (url.pathname === '/welcome') {
    url.pathname = '/'
    return NextResponse.redirect(url, 308)
  }

  const isPageLoad = request.method === 'GET' || request.method === 'HEAD'
  if (!isPageLoad || hasSessionHint(request.headers.get('cookie') ?? '')) {
    return NextResponse.next()
  }

  url.pathname = '/welcome'
  return NextResponse.rewrite(url)
}

export const config = { matcher: ['/', '/welcome'] }
