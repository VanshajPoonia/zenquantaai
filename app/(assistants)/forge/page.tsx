import type { Metadata } from 'next'
import { ASSISTANT_PUBLIC_PAGES } from '@/lib/config'
import { AssistantBrandPage } from '@/components/assistants/assistant-brand-page'

export const metadata: Metadata = {
  title: 'Forge: Coding AI Assistant for Developers | Zenquanta AI',
  description: ASSISTANT_PUBLIC_PAGES.forge.subheadline,
  alternates: { canonical: '/forge' },
}

export default function ForgePage() {
  return <AssistantBrandPage family="forge" />
}
