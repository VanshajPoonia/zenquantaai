import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { readNdjsonStream } from '@/lib/utils/stream'
import type { StreamEvent } from '@/types'

const mocks = vi.hoisted(() => ({
  subscription: {
    id: 'sub-a',
    userId: 'user-a',
    tier: 'free',
    status: 'active',
    displayMultiplier: 1,
    planPriceUsd: 0,
    coreTokensIncluded: 1_000_000,
    coreTokensUsed: 10_000,
    tierTokensIncluded: 0,
    tierTokensUsed: 0,
    imageCreditsIncluded: 50,
    imageCreditsUsed: 0,
    dailyMessageLimit: 50,
    dailyMessageCount: 0,
    maxInputTokensPerRequest: 8_000,
    maxOutputTokensPerRequest: 800,
    maxImagesPerDay: 2,
    dailyImageCount: 0,
    dailyAgentStepCount: 0,
    currentPeriodStartedAt: '2026-12-01T00:00:00.000Z',
    currentPeriodEndsAt: '2026-12-31T00:00:00.000Z',
    lastDailyResetAt: '2026-12-18T00:00:00.000Z',
    notes: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-18T00:00:00.000Z',
  },
  reserveTextUsage: vi.fn(),
  releaseTextUsage: vi.fn().mockName('releaseTextUsage'),
  settleTextUsage: vi.fn().mockName('settleTextUsage'),
  generateAssistantStream: vi.fn().mockName('generateAssistantStream'),
  searchWebForContext: vi.fn(),
  saveTurnStart: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth/session', () => ({
  appendAuthCookies: vi.fn(),
  requireAuthenticatedUser: vi.fn(async () => ({
    user: { id: 'user-a', role: 'user' },
    session: { refreshed: false },
  })),
}))
vi.mock('@/lib/db/repositories', () => ({
  neonProfilesRepository: { ensureFromAuthUser: vi.fn() },
  neonSettingsRepository: { get: vi.fn(async () => ({ sessionDefaults: {} })) },
  neonCustomAssistantsRepository: { get: vi.fn(async () => null) },
  neonConversationRepository: {
    get: vi.fn(async () => null),
    saveTurnStart: mocks.saveTurnStart,
    saveAssistantCompletion: vi.fn(async (_userId: string, conversation: unknown) => conversation),
    markAssistantMessageError: vi.fn(async () => null),
  },
  neonSubscriptionsRepository: {
    ensureForUser: vi.fn(async () => mocks.subscription),
    reserveTextUsage: mocks.reserveTextUsage,
    releaseTextUsage: mocks.releaseTextUsage,
  },
  neonUsageLimitOverridesRepository: { getByUserId: vi.fn(async () => null) },
  neonAgentRunsRepository: { create: vi.fn(), finish: vi.fn(), recordStep: vi.fn() },
}))
vi.mock('@/lib/billing/log-usage', () => ({ settleTextUsage: mocks.settleTextUsage }))
vi.mock('@/lib/security/ownership', () => ({
  resolveOwnedProjectScope: vi.fn(async () => ({ ok: true, projectId: null })),
}))
vi.mock('@/lib/ai/chat', () => ({
  buildAgentPromptParts: vi.fn(() => ({})),
  buildPromptTextForUsage: vi.fn(() => 'p'.repeat(8_000)),
  clampSessionSettingsMaxTokens: vi.fn((settings: { maxTokens: number }, max: number) => ({
    ...settings,
    maxTokens: Math.min(settings.maxTokens, max),
  })),
  completeConversationWithAssistant: vi.fn(
    async (conversation: { messages: unknown[] }, placeholder: object, text: string) => ({
      ...conversation,
      messages: [...conversation.messages, { ...placeholder, content: text, status: 'complete' }],
    })
  ),
  generateAssistantStream: mocks.generateAssistantStream,
  prepareConversationForChat: vi.fn(
    async (payload: { mode: string; content?: string; settings: unknown }) => {
      const userMessage = { id: 'm-user', role: 'user', content: payload.content ?? '', attachments: [] }
      const conversation = { id: 'c-1', projectId: null, messages: [userMessage] }
      return {
        conversation,
        generationConversation: conversation,
        userMessage,
        assistantPlaceholder: { id: 'm-asst', role: 'assistant', content: '', status: 'streaming' },
        assistantMode: payload.mode,
        responseSettings: payload.settings,
      }
    }
  ),
  resolveSessionSettings: vi.fn(
    (_mode: string, requested: object | undefined, defaults: object) => ({ ...defaults, ...requested })
  ),
}))
vi.mock('@/lib/ai/memory-summary', () => ({ maybeUpdateRollingSummary: vi.fn() }))
vi.mock('@/lib/ai/memory-extraction', () => ({ maybeExtractDurableMemories: vi.fn() }))
vi.mock('@/lib/ai/memory-retrieval', () => ({ retrieveDurableMemoryContext: vi.fn(async () => undefined) }))
vi.mock('@/lib/ai/cross-chat-recall', () => ({ retrieveCrossChatContext: vi.fn(async () => undefined) }))
vi.mock('@/lib/search/web-search', () => ({
  buildWebSearchQuery: (content: string) => content,
  searchWebForContext: mocks.searchWebForContext,
  shouldUseWebSearch: (_mode: string, settings: { webSearch: boolean }) => settings.webSearch,
}))
vi.mock('@/lib/rag/retrieval', () => ({
  linkAttachmentKnowledgeScope: vi.fn(async () => []),
  retrieveFileKnowledgeContext: vi.fn(async () => undefined),
}))
vi.mock('@/lib/ai/openrouter', () => ({ hasOpenRouterConfig: () => true }))
vi.mock('@/lib/agent/runtime', () => ({ runAgentTurn: vi.fn() }))
vi.mock('@/lib/agent/tools', () => ({ createServerTools: vi.fn(() => []), getToolNamesForMode: vi.fn(() => []) }))
vi.mock('@/lib/agent/tools/urls', () => ({ collectReadableUrls: vi.fn(() => new Set()), collectUrls: vi.fn() }))

import { POST } from '@/app/api/chat/route'

const searchResult = (query: string) => ({
  query,
  sources: [{ id: '1', title: 'Result', url: 'https://example.test', snippet: 'text' }],
  costUsd: 0.005,
})
// 2,000 prompt tokens plus the Free plan's 800 output tokens.
const release = { userId: 'user-a', walletType: 'core_tokens', reservedTokens: 2_800 }

async function send(controller: AbortController, webSearch = false, onEvent?: (event: StreamEvent) => void) {
  const request = new NextRequest('http://localhost/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      action: 'send',
      mode: 'general',
      content: 'hello',
      settings: { maxTokens: 800, webSearch, memory: false, fileContext: false },
    }),
    signal: controller.signal,
  })
  const response = await POST(request)
  if (!response) throw new Error('Route did not return a response.')
  const events: StreamEvent[] = []
  await readNdjsonStream<StreamEvent>(response, (event) => {
    events.push(event)
    onEvent?.(event)
  })
  return events
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'debug').mockImplementation(() => {})
  mocks.reserveTextUsage.mockResolvedValue(mocks.subscription)
  mocks.releaseTextUsage.mockResolvedValue(undefined)
  mocks.settleTextUsage.mockResolvedValue({})
  mocks.saveTurnStart.mockImplementation(async (_userId: string, input: { conversation: unknown }) => input.conversation)
  mocks.searchWebForContext.mockImplementation(async (query: string) => searchResult(query))
  mocks.generateAssistantStream.mockImplementation(async function* (input: { signal?: AbortSignal }) {
    input.signal?.throwIfAborted()
    yield 'r'.repeat(400)
  })
})

describe('stopping a chat before the model call', () => {
  it('charges nothing when the stop comes after the turn is saved', async () => {
    const controller = new AbortController()
    mocks.saveTurnStart.mockImplementation(async (_userId: string, input: { conversation: unknown }) => {
      controller.abort()
      return input.conversation
    })
    const events = await send(controller)
    expect(mocks.settleTextUsage).not.toHaveBeenCalled()
    expect(mocks.generateAssistantStream).not.toHaveBeenCalled()
    expect(mocks.releaseTextUsage).toHaveBeenCalledWith(release)
    expect(events.at(-1)?.type).toBe('error')
  })

  it('charges nothing when stopped during a web search that returns no sources', async () => {
    const controller = new AbortController()
    mocks.searchWebForContext.mockImplementation(async (query: string) => {
      controller.abort()
      return { query, sources: [] }
    })
    const events = await send(controller, true)
    expect(events.some((event) => event.type === 'sources')).toBe(false)
    expect(mocks.generateAssistantStream).not.toHaveBeenCalled()
    expect(mocks.settleTextUsage).not.toHaveBeenCalled()
    expect(mocks.releaseTextUsage).toHaveBeenCalledWith(release)
  })

  it('charges only the search and keeps the daily message when stopped after sources stream', async () => {
    const controller = new AbortController()
    const events = await send(controller, true, (event) => {
      if (event.type === 'sources') controller.abort()
    })
    expect(events.find((event) => event.type === 'sources')?.sources).toEqual(searchResult('hello').sources)
    expect(mocks.generateAssistantStream).not.toHaveBeenCalled()
    expect(mocks.settleTextUsage).toHaveBeenCalledTimes(1)
    expect(mocks.settleTextUsage.mock.calls[0][0]).toMatchObject({
      reservedTokens: 2_800,
      walletType: 'core_tokens',
      event: {
        usage: { promptTokens: 0, completionTokens: 0, totalTokens: 8_000, rawCostUsd: 0.005 },
      },
    })
    expect(mocks.releaseTextUsage).not.toHaveBeenCalled()
  })

  it('still charges what was used when the stop comes after the model call began', async () => {
    const controller = new AbortController()
    mocks.generateAssistantStream.mockImplementation(async function* () {
      yield 'r'.repeat(400)
      controller.abort()
      throw new DOMException('This operation was aborted', 'AbortError')
    })
    await send(controller)
    expect(mocks.settleTextUsage).toHaveBeenCalledTimes(1)
    expect(mocks.settleTextUsage.mock.calls[0][0]).toMatchObject({
      reservedTokens: 2_800,
      event: { usage: { totalTokens: 2_100 } },
    })
    expect(mocks.releaseTextUsage).not.toHaveBeenCalled()
  })

  it('charges a normal reply once', async () => {
    const events = await send(new AbortController())
    expect(events.at(-1)?.type).toBe('done')
    expect(mocks.settleTextUsage).toHaveBeenCalledTimes(1)
    expect(mocks.settleTextUsage.mock.calls[0][0]).toMatchObject({
      reservedTokens: 2_800,
      event: { usage: { totalTokens: 2_100 } },
    })
    expect(mocks.releaseTextUsage).not.toHaveBeenCalled()
  })
})
