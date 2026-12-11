import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AgentPlanLimits } from '@/types'

const mocks = vi.hoisted(() => ({
  reserveAgentStep: vi.fn(),
  releaseAgentStep: vi.fn(),
  settleTextUsage: vi.fn(),
  recordStep: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/db/repositories', () => ({
  neonSubscriptionsRepository: {
    reserveAgentStep: mocks.reserveAgentStep,
    releaseAgentStep: mocks.releaseAgentStep,
  },
  neonAgentRunsRepository: { recordStep: mocks.recordStep },
}))
vi.mock('@/lib/billing/log-usage', () => ({ settleTextUsage: mocks.settleTextUsage }))

import { AgentMeter } from '@/lib/agent/metering'

const limits: AgentPlanLimits = {
  agentStepsPerDay: 100,
  maxStepsPerRun: 8,
  maxAgentInputTokens: 100_000,
  maxAgentOutputTokens: 4_000,
  cliAccess: true,
}
const stepUsage = {
  inputTokens: 100,
  outputTokens: 50,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  rawCostUsd: 0.001,
  costFromProvider: true,
}

function newMeter() {
  return new AgentMeter({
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
}

type SettleInput = { reservedTokens: number; event: { usage: { totalTokens: number } } }

// What Neon throws when Postgres rejects a statement: the SQLSTATE sits on `code`.
function rejected(code: string) {
  return Object.assign(new Error('event insert failed'), { code })
}

function settleIntoLedger(ledger: { used: number; eventTokens: number }, input: SettleInput) {
  ledger.used = Math.max(ledger.used + input.event.usage.totalTokens - input.reservedTokens, 0)
  ledger.eventTokens += input.event.usage.totalTokens
}

describe('agent step settlement', () => {
  const ledger = { used: 0, steps: 0, eventTokens: 0 }

  beforeEach(() => {
    vi.clearAllMocks()
    Object.assign(ledger, { used: 0, steps: 0, eventTokens: 0 })
    mocks.reserveAgentStep.mockImplementation(async (input: { estimatedTokens: number }) => {
      ledger.used += input.estimatedTokens
      ledger.steps += 1
      return { id: 'sub-1' }
    })
    mocks.releaseAgentStep.mockImplementation(async (input: { reservedTokens: number }) => {
      ledger.used = Math.max(ledger.used - input.reservedTokens, 0)
      ledger.steps = Math.max(ledger.steps - 1, 0)
    })
  })

  it('gives the step back when its charge and event cannot be saved together', async () => {
    mocks.settleTextUsage.mockRejectedValue(rejected('23503'))

    const meter = newMeter()
    await meter.reserveStep(1_000)
    await expect(meter.finalizeStep(stepUsage)).rejects.toThrow('event insert failed')
    await meter.releasePending()

    expect(ledger.used).toBe(ledger.eventTokens)
    expect(ledger.steps).toBe(0)
    expect(meter.stepCount).toBe(0)
  })

  it('reads the SQLSTATE from a wrapped cause too', async () => {
    mocks.settleTextUsage.mockRejectedValue(new Error('Failed query', { cause: rejected('23503') }))

    const meter = newMeter()
    await meter.reserveStep(1_000)
    await expect(meter.finalizeStep(stepUsage)).rejects.toThrow('Failed query')

    expect(ledger.used).toBe(0)
    expect(mocks.releaseAgentStep).toHaveBeenCalledTimes(1)
  })

  it('keeps the charge for a Node error code that is not a SQLSTATE', async () => {
    mocks.settleTextUsage.mockImplementation(async (input: SettleInput) => {
      settleIntoLedger(ledger, input)
      throw Object.assign(new Error('write EPIPE'), { code: 'EPIPE' })
    })

    const meter = newMeter()
    await meter.reserveStep(1_000)
    await expect(meter.finalizeStep(stepUsage)).rejects.toThrow('write EPIPE')

    expect(ledger.used).toBe(150)
    expect(mocks.releaseAgentStep).not.toHaveBeenCalled()
  })

  it('refunds on a SQLSTATE whose class holds a letter, like 0A000', async () => {
    mocks.settleTextUsage.mockRejectedValue(rejected('0A000'))

    const meter = newMeter()
    await meter.reserveStep(1_000)
    await expect(meter.finalizeStep(stepUsage)).rejects.toThrow('event insert failed')

    expect(ledger.used).toBe(0)
    expect(mocks.releaseAgentStep).toHaveBeenCalledTimes(1)
  })

  it('keeps the charge when the settle reply is lost after a commit', async () => {
    mocks.settleTextUsage.mockImplementation(async (input: SettleInput) => {
      settleIntoLedger(ledger, input)
      throw new TypeError('fetch failed')
    })

    const meter = newMeter()
    await meter.reserveStep(1_000)
    await expect(meter.finalizeStep(stepUsage)).rejects.toThrow('fetch failed')
    await meter.releasePending()

    expect(ledger.used).toBe(150)
    expect(ledger.used).toBe(ledger.eventTokens)
    expect(mocks.releaseAgentStep).not.toHaveBeenCalled()
  })

  it('settles a step against the reserved subscription', async () => {
    mocks.settleTextUsage.mockImplementation(async (input: SettleInput) => {
      settleIntoLedger(ledger, input)
      return { id: 'event-1' }
    })

    const meter = newMeter()
    await meter.reserveStep(1_000)
    await meter.finalizeStep(stepUsage)

    expect(mocks.settleTextUsage).toHaveBeenCalledWith(
      expect.objectContaining({ subscriptionId: 'sub-1', reservedTokens: 5_000 })
    )
    expect(ledger.used).toBe(150)
    expect(ledger.used).toBe(ledger.eventTokens)
    expect(mocks.recordStep).toHaveBeenCalledTimes(1)
  })
})
