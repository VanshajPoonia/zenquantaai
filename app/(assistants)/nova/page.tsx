import type { Metadata } from 'next'
import { ASSISTANT_PUBLIC_PAGES } from '@/lib/config'
import { AssistantBrandPage } from '@/components/assistants/assistant-brand-page'

export const metadata: Metadata = {
  title: 'Nova: General Intelligence AI Assistant | Zenquanta AI',
  description: ASSISTANT_PUBLIC_PAGES.nova.subheadline,
  alternates: { canonical: '/nova' },
}

export default function NovaPage() {
  return <AssistantBrandPage family="nova" />
}
