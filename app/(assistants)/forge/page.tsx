import type { Metadata } from 'next'
import { AssistantBrandPage } from '@/components/assistants/assistant-brand-page'

export const metadata: Metadata = { alternates: { canonical: '/forge' } }

export default function ForgePage() {
  return <AssistantBrandPage family="forge" />
}
