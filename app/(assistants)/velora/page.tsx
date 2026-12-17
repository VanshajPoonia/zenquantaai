import type { Metadata } from 'next'
import { ASSISTANT_PUBLIC_PAGES } from '@/lib/config'
import { AssistantBrandPage } from '@/components/assistants/assistant-brand-page'

export const metadata: Metadata = {
  title: 'Velora: Creative Writing AI Assistant | Zenquanta AI',
  description: ASSISTANT_PUBLIC_PAGES.velora.subheadline,
  alternates: { canonical: '/velora' },
}

export default function VeloraPage() {
  return <AssistantBrandPage family="velora" />
}
