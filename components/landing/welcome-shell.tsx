'use client'

import { useEffect, useState } from 'react'
import { LoadingScreen } from '@/components/chat/loading-screen'
import { ChatProvider, useChatContext } from '@/lib/chat-context'
import { hasSessionHint, sessionHintCookie } from '@/lib/utils/session-hint'
import LandingPage from './landing-page'

// "/" for browsers without the session hint (see proxy.ts). Once a session is
// found, set the hint and reload so the proxy serves the workspace instead.
function Welcome() {
  const { authState } = useChatContext()
  const isSignedIn = authState.status === 'authenticated'
  const [isReloading, setIsReloading] = useState(false)

  useEffect(() => {
    if (!isSignedIn) return
    document.cookie = sessionHintCookie(true, window.location.protocol === 'https:')
    // A browser that refuses the cookie would get this page again, so it stays here.
    if (!hasSessionHint(document.cookie)) return
    setIsReloading(true)
    window.location.reload()
  }, [isSignedIn])

  return isReloading ? <LoadingScreen /> : <LandingPage />
}

export function WelcomeShell() {
  return (
    <ChatProvider>
      <Welcome />
    </ChatProvider>
  )
}
