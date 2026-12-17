import type { Metadata } from 'next'
import { WelcomeShell } from '@/components/landing/welcome-shell'
import { jsonLdHtml, workspaceStructuredData } from '@/lib/seo/structured-data'

// proxy.ts serves this page at "/" to signed out browsers, so it describes "/".
// No noindex here: this HTML is the home page crawlers read.
export const metadata: Metadata = { alternates: { canonical: '/' } }

export default function Welcome() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdHtml(workspaceStructuredData())} />
      <WelcomeShell />
    </>
  )
}
