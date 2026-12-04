import { describe, expect, it } from 'vitest'
import { getWorkspaceView } from '@/lib/utils/workspace-view'

const idle = {
  hasChat: false,
  activeProjectHomeId: null,
  isHomeOpen: false,
  isOpeningLinkedChat: false,
}

describe('workspace view', () => {
  it('lands on a new chat when nothing was asked for', () => {
    expect(getWorkspaceView(idle)).toBe('chat')
  })

  it('shows Home only after it is opened', () => {
    expect(getWorkspaceView({ ...idle, isHomeOpen: true })).toBe('home')
  })

  it('shows Project Home over Home', () => {
    expect(
      getWorkspaceView({ ...idle, isHomeOpen: true, activeProjectHomeId: 'p1' })
    ).toBe('project-home')
  })

  it('waits for a linked chat to load instead of showing a new chat', () => {
    expect(getWorkspaceView({ ...idle, isOpeningLinkedChat: true })).toBe('opening-chat')
  })

  it('shows the open chat even if Home was open before', () => {
    expect(getWorkspaceView({ ...idle, hasChat: true, isHomeOpen: true })).toBe('chat')
  })
})
