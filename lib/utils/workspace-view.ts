// What the chat area shows at "/". Nothing asked for means a fresh new chat.
// Home and Project Home only show after the user opens them.
export type WorkspaceView = 'project-home' | 'opening-chat' | 'home' | 'chat'

export function getWorkspaceView(input: {
  hasChat: boolean
  activeProjectHomeId: string | null
  isHomeOpen: boolean
  isOpeningLinkedChat: boolean
}): WorkspaceView {
  if (!input.hasChat && input.activeProjectHomeId) return 'project-home'
  if (input.isOpeningLinkedChat) return 'opening-chat'
  if (!input.hasChat && input.isHomeOpen) return 'home'
  return 'chat'
}
