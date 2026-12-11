import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AgentPlanLimits } from '@/types'

const mocks = vi.hoisted(() => ({
  ensureUserReference: vi.fn(),
  batch: vi.fn(),
  recordStep: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/db/client', () => ({ getDatabaseClient: () => ({ batch: mocks.batch }) }))
vi.mock('@/lib/db/repositories/users', () => ({
  neonUsersRepository: { ensureUserReference: mocks.ensureUserReference },
}))
vi.mock('@/lib/db/repositories', async () => {
  const { neonSubscriptionsRepository } = await import('@/lib/db/repositories/subscriptions')
  return { neonSubscriptionsRepository, neonAgentRunsRepository: { recordStep: mocks.recordStep } }
})

import { AgentMeter } from '@/lib/agent/metering'
import { neonSubscriptionsRepository, SettleNotStartedError } from '@/lib/db/repositories/subscriptions'

const limits: AgentPlanLimits = {
  agentStepsPerDay: 100,
  maxStepsPerRun: 8,
  maxAgentInputTokens: 100_000,
  maxAgentOutputTokens: 4_000,
  cliAccess: true,
}
const event = {
  userId: 'user-a',
  conversationId: null,
  messageId: null,
  assistantFamily: 'forge' as const,
  mode: 'code' as const,
  model: 'test/model',
  walletType: 'tier_tokens' as const,
  promptTokens: 100,
  completionTokens: 50,
  totalTokens: 150,
  rawCostUsd: 0.001,
  displayedCostUsd: 0.002,
  displayMultiplier: 2,
  marginUsd: 0.001,
  creditsConsumed: 1,
  surface: 'cli' as const,
  agentRunId: null,
}

describe('a settle that fails before its batch is sent', () => {
  // A fetch failure carries no SQLSTATE, so only the failure point shows nothing was written.
  const networkError = new TypeError('fetch failed')

  beforeEach(() => {
    vi.restoreAllMocks()
    vi.clearAllMocks()
    mocks.ensureUserReference.mockRejectedValue(networkError)
  })

  it('never sends the batch and says it did not start', async () => {
    const settle = neonSubscriptionsRepository.settleTextUsage({
      subscriptionId: 'sub-1',
      walletType: 'tier_tokens',
      reservedTokens: 5_000,
      event,
    })

    await expect(settle).rejects.toMatchObject({ name: 'SettleNotStartedError', cause: networkError })
    await expect(settle).rejects.toBeInstanceOf(SettleNotStartedError)
    expect(mocks.batch).not.toHaveBeenCalled()
  })

  it('refunds the agent step', async () => {
    vi.spyOn(neonSubscriptionsRepository, 'reserveAgentStep').mockResolvedValue({ id: 'sub-1' } as never)
    const release = vi.spyOn(neonSubscriptionsRepository, 'releaseAgentStep').mockResolvedValue()

    const meter = new AgentMeter({
      userId: 'user-a',
      tier: 'pro',
      walletType: 'tier_tokens',
      effectiveIncluded: 1_000_000,
      limits,
      maxSteps: 8,
      maxOutputTokens: 4_000,
      surface: 'cli',
      runId: 'run-1',
      event: { conversationId: null, messageId: null, assistantFamily: 'forge', mode: 'code', model: 'test/model' },
    })
    await meter.reserveStep(1_000)
    await expect(
      meter.finalizeStep({
        inputTokens: 100,
        outputTokens: 50,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        rawCostUsd: 0.001,
        costFromProvider: true,
      })
    ).rejects.toThrow()

    expect(mocks.batch).not.toHaveBeenCalled()
    expect(release).toHaveBeenCalledWith(expect.objectContaining({ reservedTokens: 5_000 }))
    expect(meter.stepCount).toBe(0)
  })
})
