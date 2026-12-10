import type { Metadata } from 'next'
import { AssistantBrandPage } from '@/components/assistants/assistant-brand-page'

export const metadata: Metadata = { alternates: { canonical: '/nova' } }

export default function NovaPage() {
  return <AssistantBrandPage family="nova" />
}
