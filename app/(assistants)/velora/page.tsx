import type { Metadata } from 'next'
import { AssistantBrandPage } from '@/components/assistants/assistant-brand-page'

export const metadata: Metadata = { alternates: { canonical: '/velora' } }

export default function VeloraPage() {
  return <AssistantBrandPage family="velora" />
}
