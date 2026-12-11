import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { getDatabaseClient } from '@/lib/db/client'
import { buildTextSettlementQueries } from '@/lib/db/repositories/subscriptions'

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

describe('text settlement SQL', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('charges the reserved subscription the tokens the event records', () => {
    // A placeholder URL: toSQL() builds the statements without a connection.
    vi.stubEnv('DATABASE_URL', 'postgres://user:pass@localhost:5432/none')
    const [charge, insert] = buildTextSettlementQueries(getDatabaseClient(), {
      subscriptionId: 'sub-1',
      walletType: 'tier_tokens',
      reservedTokens: 5_000,
      event,
    })

    const chargeSql = charge.toSQL()
    expect(chargeSql.sql).toContain('"tier_tokens_used" = greatest("zen_subscriptions"."tier_tokens_used" + $1, 0)')
    expect(chargeSql.params[0]).toBe(150 - 5_000)
    expect(chargeSql.params).toContain('sub-1')

    const insertSql = insert.toSQL()
    expect(insertSql.sql).toMatch(/^insert into "zen_usage_events"/)
    expect(insertSql.params).toEqual(expect.arrayContaining(['sub-1', 150]))
  })
})
