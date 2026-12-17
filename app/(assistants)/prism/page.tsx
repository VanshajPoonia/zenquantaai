import type { Metadata } from 'next'
import { ASSISTANT_PUBLIC_PAGES } from '@/lib/config'
import { AssistantBrandPage } from '@/components/assistants/assistant-brand-page'

export const metadata: Metadata = {
  title: 'Prism: AI Image Generation Assistant | Zenquanta AI',
  description: ASSISTANT_PUBLIC_PAGES.prism.subheadline,
  alternates: { canonical: '/prism' },
}

export default function PrismPage() {
  return <AssistantBrandPage family="prism" />
}
