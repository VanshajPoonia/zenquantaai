import type { Metadata } from 'next'

export const metadata: Metadata = { alternates: { canonical: '/' } }

// The workspace itself is rendered by the shared layout so it stays mounted
// when the address changes between "/" and "/c/<id>".
export default function Home() {
  return null
}
