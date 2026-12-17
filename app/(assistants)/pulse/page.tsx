import type { Metadata } from 'next'
import { ASSISTANT_PUBLIC_PAGES } from '@/lib/config'
import { AssistantBrandPage } from '@/components/assistants/assistant-brand-page'

export const metadata: Metadata = {
  title: 'Pulse: Live Research AI Assistant | Zenquanta AI',
  description: ASSISTANT_PUBLIC_PAGES.pulse.subheadline,
  alternates: { canonical: '/pulse' },
}

export default function PulsePage() {
  return <AssistantBrandPage family="pulse" />
}
