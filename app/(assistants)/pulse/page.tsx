import type { Metadata } from 'next'
import { AssistantBrandPage } from '@/components/assistants/assistant-brand-page'

export const metadata: Metadata = { alternates: { canonical: '/pulse' } }

export default function PulsePage() {
  return <AssistantBrandPage family="pulse" />
}
