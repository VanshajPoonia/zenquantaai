import type { Metadata } from 'next'
import { ASSISTANT_PUBLIC_PAGES } from '@/lib/config'
import { AssistantBrandPage } from '@/components/assistants/assistant-brand-page'

export const metadata: Metadata = {
  title: 'Axiom: Reasoning AI Assistant for Decisions | Zenquanta AI',
  description: ASSISTANT_PUBLIC_PAGES.axiom.subheadline,
  alternates: { canonical: '/axiom' },
}

export default function AxiomPage() {
  return <AssistantBrandPage family="axiom" />
}
