import type { Metadata } from 'next'
import { AssistantBrandPage } from '@/components/assistants/assistant-brand-page'

export const metadata: Metadata = { alternates: { canonical: '/prism' } }

export default function PrismPage() {
  return <AssistantBrandPage family="prism" />
}
