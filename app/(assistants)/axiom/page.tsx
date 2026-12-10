import type { Metadata } from 'next'
import { AssistantBrandPage } from '@/components/assistants/assistant-brand-page'

export const metadata: Metadata = { alternates: { canonical: '/axiom' } }

export default function AxiomPage() {
  return <AssistantBrandPage family="axiom" />
}
