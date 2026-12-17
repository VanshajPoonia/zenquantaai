import { ChatLayout } from '@/components/chat'
import { jsonLdHtml, workspaceStructuredData } from '@/lib/seo/structured-data'

// Chats, Home, Dashboard, Files and Plans share this layout, so the sidebar
// and workspace state stay mounted while moving between them.
export default function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdHtml(workspaceStructuredData())} />
      <ChatLayout>{children}</ChatLayout>
    </>
  )
}
