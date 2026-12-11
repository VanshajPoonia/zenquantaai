import 'server-only'

import { and, desc, eq, lt, sql } from 'drizzle-orm'
import {
  AuthUser,
  Subscription,
  SubscriptionTier,
  UsageEvent,
  UsageLimitOverride,
} from '@/types'
import { PLAN_CONFIGS } from '@/lib/config'
import { getDatabaseClient } from '../client'
import { zenSubscriptions, zenUsageEvents, zenUsageLimitOverrides } from '../schema'
import { compactObject, toIsoString, toNumber } from './helpers'
import { neonProfilesRepository } from './profiles'
import { rowToUsageEvent, toUsageEventValues } from './usage-events'
import { neonUsersRepository } from './users'

type SubscriptionRow = typeof zenSubscriptions.$inferSelect
type SubscriptionInsert = typeof zenSubscriptions.$inferInsert
type OverrideRow = typeof zenUsageLimitOverrides.$inferSelect
type OverrideInsert = typeof zenUsageLimitOverrides.$inferInsert

type RebasableUsageLimitField =
  | 'coreTokensIncluded'
  | 'tierTokensIncluded'
  | 'imageCreditsIncluded'
  | 'dailyMessageLimit'
  | 'maxInputTokensPerRequest'
  | 'maxOutputTokensPerRequest'
  | 'maxImagesPerDay'

const REBASABLE_USAGE_LIMIT_FIELDS: RebasableUsageLimitField[] = [
  'coreTokensIncluded',
  'tierTokensIncluded',
  'imageCreditsIncluded',
  'dailyMessageLimit',
  'maxInputTokensPerRequest',
  'maxOutputTokensPerRequest',
  'maxImagesPerDay',
]

function addDays(date: Date, days: number): Date {
  const next = new Date(date)
  next.setDate(next.getDate() + days)
  return next
}

function rowToSubscription(row: SubscriptionRow): Subscription {
  return {
    id: row.id,
    userId: row.userId,
    tier: row.tier as SubscriptionTier,
    status: row.status as Subscription['status'],
    displayMultiplier: toNumber(row.displayMultiplier),
    planPriceUsd: toNumber(row.planPriceUsd),
    coreTokensIncluded: row.coreTokensIncluded,
    coreTokensUsed: row.coreTokensUsed,
    tierTokensIncluded: row.tierTokensIncluded,
    tierTokensUsed: row.tierTokensUsed,
    imageCreditsIncluded: row.imageCreditsIncluded,
    imageCreditsUsed: row.imageCreditsUsed,
    dailyMessageLimit: row.dailyMessageLimit,
    dailyMessageCount: row.dailyMessageCount,
    maxInputTokensPerRequest: row.maxInputTokensPerRequest,
    maxOutputTokensPerRequest: row.maxOutputTokensPerRequest,
    maxImagesPerDay: row.maxImagesPerDay,
    dailyImageCount: row.dailyImageCount,
    dailyAgentStepCount: row.dailyAgentStepCount,
    currentPeriodStartedAt: toIsoString(row.currentPeriodStartedAt),
    currentPeriodEndsAt: toIsoString(row.currentPeriodEndsAt),
    lastDailyResetAt: toIsoString(row.lastDailyResetAt),
    notes: row.notes,
    createdAt: toIsoString(row.createdAt),
    updatedAt: toIsoString(row.updatedAt),
  }
}

function rowToOverride(row: OverrideRow): UsageLimitOverride {
  return {
    id: row.id,
    userId: row.userId,
    coreTokensIncluded: row.coreTokensIncluded,
    tierTokensIncluded: row.tierTokensIncluded,
    imageCreditsIncluded: row.imageCreditsIncluded,
    dailyMessageLimit: row.dailyMessageLimit,
    maxInputTokensPerRequest: row.maxInputTokensPerRequest,
    maxOutputTokensPerRequest: row.maxOutputTokensPerRequest,
    maxImagesPerDay: row.maxImagesPerDay,
    allowedModelOverrides: row.allowedModelOverrides,
    notes: row.notes,
    createdAt: toIsoString(row.createdAt),
    updatedAt: toIsoString(row.updatedAt),
  }
}

function buildPlanInsert(
  userId: string,
  tier: SubscriptionTier,
  now = new Date()
): Omit<SubscriptionInsert, 'id' | 'createdAt' | 'updatedAt'> {
  const plan = PLAN_CONFIGS[tier]
  const periodEnd = addDays(now, 30)

  return {
    userId,
    tier,
    status: 'active',
    displayMultiplier: String(plan.displayMultiplier),
    planPriceUsd: String(plan.priceUsd),
    coreTokensIncluded: plan.coreTokens,
    coreTokensUsed: 0,
    tierTokensIncluded: plan.tierTokens,
    tierTokensUsed: 0,
    imageCreditsIncluded: plan.imageCredits,
    imageCreditsUsed: 0,
    dailyMessageLimit: plan.dailyMessageLimit,
    dailyMessageCount: 0,
    maxInputTokensPerRequest: plan.maxInputTokensPerRequest,
    maxOutputTokensPerRequest: plan.maxOutputTokensPerRequest,
    maxImagesPerDay: plan.maxImagesPerDay,
    dailyImageCount: 0,
    dailyAgentStepCount: 0,
    currentPeriodStartedAt: now,
    currentPeriodEndsAt: periodEnd,
    lastDailyResetAt: now,
    notes: null,
  }
}

function toIsoDay(input: string): string {
  return new Date(input).toISOString().slice(0, 10)
}

function getSubscriptionFieldValue(
  subscription: Subscription,
  field: RebasableUsageLimitField
): number {
  switch (field) {
    case 'coreTokensIncluded':
      return subscription.coreTokensIncluded
    case 'tierTokensIncluded':
      return subscription.tierTokensIncluded
    case 'imageCreditsIncluded':
      return subscription.imageCreditsIncluded
    case 'dailyMessageLimit':
      return subscription.dailyMessageLimit
    case 'maxInputTokensPerRequest':
      return subscription.maxInputTokensPerRequest
    case 'maxOutputTokensPerRequest':
      return subscription.maxOutputTokensPerRequest
    case 'maxImagesPerDay':
      return subscription.maxImagesPerDay
  }
}

function getPlanFieldValue(
  tier: SubscriptionTier,
  field: RebasableUsageLimitField
): number {
  const plan = PLAN_CONFIGS[tier]

  switch (field) {
    case 'coreTokensIncluded':
      return plan.coreTokens
    case 'tierTokensIncluded':
      return plan.tierTokens
    case 'imageCreditsIncluded':
      return plan.imageCredits
    case 'dailyMessageLimit':
      return plan.dailyMessageLimit
    case 'maxInputTokensPerRequest':
      return plan.maxInputTokensPerRequest
    case 'maxOutputTokensPerRequest':
      return plan.maxOutputTokensPerRequest
    case 'maxImagesPerDay':
      return plan.maxImagesPerDay
  }
}

export function buildTierRebasedUsageOverridePatch(input: {
  currentSubscription: Subscription
  currentOverride: UsageLimitOverride | null
  nextTier: SubscriptionTier
  submittedOverrides?: Partial<Record<RebasableUsageLimitField, number | null | undefined>>
}): Partial<UsageLimitOverride> {
  const patch: Partial<UsageLimitOverride> = {}
  const tierChanged = input.currentSubscription.tier !== input.nextTier

  for (const field of REBASABLE_USAGE_LIMIT_FIELDS) {
    const currentPlanValue = getSubscriptionFieldValue(input.currentSubscription, field)
    const nextPlanValue = getPlanFieldValue(input.nextTier, field)
    const currentOverrideValue = input.currentOverride?.[field]
    const submittedValue = input.submittedOverrides?.[field]
    const submittedProvided = typeof submittedValue !== 'undefined'

    if (submittedProvided) {
      if (submittedValue === null) {
        patch[field] = null
        continue
      }

      if (tierChanged && (submittedValue === currentPlanValue || submittedValue === nextPlanValue)) {
        patch[field] = null
        continue
      }

      patch[field] = submittedValue
      continue
    }

    if (!tierChanged || currentOverrideValue == null) {
      continue
    }

    patch[field] = null
  }

  return patch
}

class NeonUsageLimitOverridesRepository {
  async list(): Promise<UsageLimitOverride[]> {
    const rows = await getDatabaseClient()
      .select()
      .from(zenUsageLimitOverrides)
      .orderBy(desc(zenUsageLimitOverrides.updatedAt))

    return rows.map(rowToOverride)
  }

  async getByUserId(userId: string): Promise<UsageLimitOverride | null> {
    const rows = await getDatabaseClient()
      .select()
      .from(zenUsageLimitOverrides)
      .where(eq(zenUsageLimitOverrides.userId, userId))
      .limit(1)

    return rows[0] ? rowToOverride(rows[0]) : null
  }

  async upsert(
    userId: string,
    patch: Partial<UsageLimitOverride>
  ): Promise<UsageLimitOverride> {
    await neonUsersRepository.ensureUserReference(userId)

    const values = compactObject<OverrideInsert>({
      userId,
      coreTokensIncluded: patch.coreTokensIncluded,
      tierTokensIncluded: patch.tierTokensIncluded,
      imageCreditsIncluded: patch.imageCreditsIncluded,
      dailyMessageLimit: patch.dailyMessageLimit,
      maxInputTokensPerRequest: patch.maxInputTokensPerRequest,
      maxOutputTokensPerRequest: patch.maxOutputTokensPerRequest,
      maxImagesPerDay: patch.maxImagesPerDay,
      allowedModelOverrides: patch.allowedModelOverrides,
      notes: patch.notes,
      updatedAt: new Date(),
    }) as OverrideInsert

    const rows = await getDatabaseClient()
      .insert(zenUsageLimitOverrides)
      .values(values)
      .onConflictDoUpdate({
        target: zenUsageLimitOverrides.userId,
        set: {
          ...values,
          updatedAt: new Date(),
        },
      })
      .returning()

    return rowToOverride(rows[0])
  }
}

type TextSettlementInput = {
  subscriptionId: string
  walletType: 'core_tokens' | 'tier_tokens'
  reservedTokens: number
  event: Omit<UsageEvent, 'id' | 'createdAt' | 'subscriptionId'>
}

// The charge and the usage event of one text settlement, built apart so tests can read their SQL.
export function buildTextSettlementQueries(
  db: ReturnType<typeof getDatabaseClient>,
  input: TextSettlementInput
) {
  const delta = input.event.totalTokens - input.reservedTokens
  const charge = db
    .update(zenSubscriptions)
    .set({
      ...(input.walletType === 'tier_tokens'
        ? { tierTokensUsed: sql`greatest(${zenSubscriptions.tierTokensUsed} + ${delta}, 0)` }
        : { coreTokensUsed: sql`greatest(${zenSubscriptions.coreTokensUsed} + ${delta}, 0)` }),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(zenSubscriptions.id, input.subscriptionId),
        eq(zenSubscriptions.userId, input.event.userId)
      )
    )
  const event = db
    .insert(zenUsageEvents)
    .values(toUsageEventValues({ ...input.event, subscriptionId: input.subscriptionId }))
    .returning()
  return [charge, event] as const
}

class NeonSubscriptionsRepository {
  async list(): Promise<Subscription[]> {
    const rows = await getDatabaseClient()
      .select()
      .from(zenSubscriptions)
      .orderBy(desc(zenSubscriptions.updatedAt))

    return rows.map(rowToSubscription)
  }

  async getByUserId(userId: string): Promise<Subscription | null> {
    const rows = await getDatabaseClient()
      .select()
      .from(zenSubscriptions)
      .where(eq(zenSubscriptions.userId, userId))
      .limit(1)

    return rows[0] ? rowToSubscription(rows[0]) : null
  }

  async ensureForUser(user: AuthUser): Promise<Subscription> {
    await neonProfilesRepository.ensureFromAuthUser(user)

    return this.ensureForEnsuredUser(user.id)
  }

  // For callers that already ran neonProfilesRepository.ensureFromAuthUser
  // in this request, so the user rows exist.
  async ensureForEnsuredUser(userId: string): Promise<Subscription> {
    const existing = await this.getByUserId(userId)
    if (existing) {
      return await this.refreshUsageWindow(existing)
    }

    const created = await getDatabaseClient()
      .insert(zenSubscriptions)
      .values(buildPlanInsert(userId, 'free'))
      .onConflictDoNothing({ target: zenSubscriptions.userId })
      .returning()

    return created[0]
      ? rowToSubscription(created[0])
      : (await this.getByUserId(userId))!
  }

  async refreshUsageWindow(subscription: Subscription): Promise<Subscription> {
    const now = new Date()
    const patch: Partial<SubscriptionInsert> = {}

    if (new Date(subscription.currentPeriodEndsAt).getTime() <= now.getTime()) {
      const reset = buildPlanInsert(subscription.userId, subscription.tier, now)
      patch.coreTokensIncluded = reset.coreTokensIncluded
      patch.coreTokensUsed = 0
      patch.tierTokensIncluded = reset.tierTokensIncluded
      patch.tierTokensUsed = 0
      patch.imageCreditsIncluded = reset.imageCreditsIncluded
      patch.imageCreditsUsed = 0
      patch.dailyMessageLimit = reset.dailyMessageLimit
      patch.dailyMessageCount = 0
      patch.maxInputTokensPerRequest = reset.maxInputTokensPerRequest
      patch.maxOutputTokensPerRequest = reset.maxOutputTokensPerRequest
      patch.maxImagesPerDay = reset.maxImagesPerDay
      patch.dailyImageCount = 0
      patch.dailyAgentStepCount = 0
      patch.currentPeriodStartedAt = reset.currentPeriodStartedAt
      patch.currentPeriodEndsAt = reset.currentPeriodEndsAt
      patch.lastDailyResetAt = reset.lastDailyResetAt
      patch.displayMultiplier = reset.displayMultiplier
      patch.planPriceUsd = reset.planPriceUsd
    } else if (
      toIsoDay(subscription.lastDailyResetAt) !== toIsoDay(now.toISOString())
    ) {
      patch.dailyMessageCount = 0
      patch.dailyImageCount = 0
      patch.dailyAgentStepCount = 0
      patch.lastDailyResetAt = now
    }

    if (Object.keys(patch).length === 0) {
      return subscription
    }

    const rows = await getDatabaseClient()
      .update(zenSubscriptions)
      .set({
        ...patch,
        updatedAt: new Date(),
      })
      .where(eq(zenSubscriptions.userId, subscription.userId))
      .returning()

    return rowToSubscription(rows[0])
  }

  async updateTier(
    userId: string,
    tier: SubscriptionTier,
    note?: string | null
  ) {
    await neonUsersRepository.ensureUserReference(userId)

    const values = {
      ...buildPlanInsert(userId, tier),
      notes: note ?? null,
      updatedAt: new Date(),
    }

    const rows = await getDatabaseClient()
      .insert(zenSubscriptions)
      .values(values)
      .onConflictDoUpdate({
        target: zenSubscriptions.userId,
        set: values,
      })
      .returning()

    return rowToSubscription(rows[0])
  }

  async updateStatus(userId: string, status: Subscription['status']) {
    await neonUsersRepository.ensureUserReference(userId)

    const rows = await getDatabaseClient()
      .insert(zenSubscriptions)
      .values({
        ...buildPlanInsert(userId, 'free'),
        status,
      })
      .onConflictDoUpdate({
        target: zenSubscriptions.userId,
        set: {
          status,
          updatedAt: new Date(),
        },
      })
      .returning()

    return rowToSubscription(rows[0])
  }

  async updateManual(
    userId: string,
    patch: Partial<Subscription>
  ): Promise<Subscription> {
    await neonUsersRepository.ensureUserReference(userId)

    const values = compactObject<Partial<SubscriptionInsert>>({
      ...(typeof patch.planPriceUsd !== 'undefined'
        ? { planPriceUsd: String(patch.planPriceUsd) }
        : {}),
      ...(typeof patch.displayMultiplier !== 'undefined'
        ? { displayMultiplier: String(patch.displayMultiplier) }
        : {}),
      coreTokensIncluded: patch.coreTokensIncluded,
      coreTokensUsed: patch.coreTokensUsed,
      tierTokensIncluded: patch.tierTokensIncluded,
      tierTokensUsed: patch.tierTokensUsed,
      imageCreditsIncluded: patch.imageCreditsIncluded,
      imageCreditsUsed: patch.imageCreditsUsed,
      dailyMessageLimit: patch.dailyMessageLimit,
      dailyMessageCount: patch.dailyMessageCount,
      maxInputTokensPerRequest: patch.maxInputTokensPerRequest,
      maxOutputTokensPerRequest: patch.maxOutputTokensPerRequest,
      maxImagesPerDay: patch.maxImagesPerDay,
      dailyImageCount: patch.dailyImageCount,
      notes: patch.notes,
      updatedAt: new Date(),
    })

    const rows = await getDatabaseClient()
      .insert(zenSubscriptions)
      .values({
        ...buildPlanInsert(userId, patch.tier ?? 'free'),
        ...values,
      })
      .onConflictDoUpdate({
        target: zenSubscriptions.userId,
        set: values,
      })
      .returning()

    return rowToSubscription(rows[0])
  }

  async incrementImageUsage(input: {
    userId: string
    imageCreditsConsumed: number
    imageCount: number
  }): Promise<Subscription> {
    const rows = await getDatabaseClient()
      .update(zenSubscriptions)
      .set({
        imageCreditsUsed: sql`${zenSubscriptions.imageCreditsUsed} + ${input.imageCreditsConsumed}`,
        dailyImageCount: sql`${zenSubscriptions.dailyImageCount} + ${input.imageCount}`,
        updatedAt: new Date(),
      })
      .where(eq(zenSubscriptions.userId, input.userId))
      .returning()

    if (!rows[0]) {
      throw new Error('Unable to increment image usage for subscription.')
    }

    return rowToSubscription(rows[0])
  }

  /**
   * Atomically claims worst-case token usage against the wallet/daily-message
   * limit before generation starts. The WHERE clause re-checks the live row,
   * so concurrent requests for the same user serialize on the row lock
   * instead of both reading a stale pre-deduction snapshot. Returns null if
   * the claim was rejected (limit reached), in which case nothing changed.
   */
  async reserveTextUsage(input: {
    userId: string
    walletType: 'core_tokens' | 'tier_tokens'
    estimatedTokens: number
    effectiveIncluded: number
    effectiveDailyMessageLimit: number
  }): Promise<Subscription | null> {
    const usedColumn =
      input.walletType === 'tier_tokens'
        ? zenSubscriptions.tierTokensUsed
        : zenSubscriptions.coreTokensUsed

    const rows = await getDatabaseClient()
      .update(zenSubscriptions)
      .set({
        ...(input.walletType === 'tier_tokens'
          ? {
              tierTokensUsed: sql`${zenSubscriptions.tierTokensUsed} + ${input.estimatedTokens}`,
            }
          : {
              coreTokensUsed: sql`${zenSubscriptions.coreTokensUsed} + ${input.estimatedTokens}`,
            }),
        dailyMessageCount: sql`${zenSubscriptions.dailyMessageCount} + 1`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(zenSubscriptions.userId, input.userId),
          eq(zenSubscriptions.status, 'active'),
          lt(zenSubscriptions.dailyMessageCount, input.effectiveDailyMessageLimit),
          sql`(${input.effectiveIncluded} - ${usedColumn}) >= ${input.estimatedTokens}`
        )
      )
      .returning()

    return rows[0] ? rowToSubscription(rows[0]) : null
  }

  /** Releases a reservation made by reserveTextUsage — used when a send fails or is aborted. */
  async releaseTextUsage(input: {
    userId: string
    walletType: 'core_tokens' | 'tier_tokens'
    reservedTokens: number
  }): Promise<void> {
    await getDatabaseClient()
      .update(zenSubscriptions)
      .set({
        ...(input.walletType === 'tier_tokens'
          ? {
              tierTokensUsed: sql`greatest(${zenSubscriptions.tierTokensUsed} - ${input.reservedTokens}, 0)`,
            }
          : {
              coreTokensUsed: sql`greatest(${zenSubscriptions.coreTokensUsed} - ${input.reservedTokens}, 0)`,
            }),
        dailyMessageCount: sql`greatest(${zenSubscriptions.dailyMessageCount} - 1, 0)`,
        updatedAt: new Date(),
      })
      .where(eq(zenSubscriptions.userId, input.userId))
  }

  /** Adjusts a reservation to actual usage once generation completes successfully. */
  async finalizeTextUsage(input: {
    userId: string
    walletType: 'core_tokens' | 'tier_tokens'
    reservedTokens: number
    actualTokens: number
  }): Promise<Subscription> {
    const delta = input.actualTokens - input.reservedTokens

    const rows = await getDatabaseClient()
      .update(zenSubscriptions)
      .set({
        ...(input.walletType === 'tier_tokens'
          ? {
              tierTokensUsed: sql`greatest(${zenSubscriptions.tierTokensUsed} + ${delta}, 0)`,
            }
          : {
              coreTokensUsed: sql`greatest(${zenSubscriptions.coreTokensUsed} + ${delta}, 0)`,
            }),
        updatedAt: new Date(),
      })
      .where(eq(zenSubscriptions.userId, input.userId))
      .returning()

    if (!rows[0]) {
      throw new Error('Unable to finalize text usage for subscription.')
    }

    return rowToSubscription(rows[0])
  }

  /**
   * Moves a reservation to actual usage and saves its usage event in one transaction.
   * If this throws, neither write landed and the caller can still release the reservation.
   */
  async settleTextUsage(input: TextSettlementInput): Promise<UsageEvent> {
    await neonUsersRepository.ensureUserReference(input.event.userId)
    const db = getDatabaseClient()
    const [, inserted] = await db.batch(buildTextSettlementQueries(db, input))
    return rowToUsageEvent(inserted[0])
  }

  /**
   * Claims one agent step: worst-case tokens plus one daily agent step, in the
   * same conditional update as reserveTextUsage. It never counts a daily
   * message, so the caller decides whether a turn also counts one.
   */
  async reserveAgentStep(input: {
    userId: string
    walletType: 'core_tokens' | 'tier_tokens'
    estimatedTokens: number
    effectiveIncluded: number
    agentStepsPerDay: number
    /** Set on the first step of a web turn, which also counts one daily message. */
    dailyMessageLimit?: number
  }): Promise<Subscription | null> {
    const usedColumn =
      input.walletType === 'tier_tokens'
        ? zenSubscriptions.tierTokensUsed
        : zenSubscriptions.coreTokensUsed

    const rows = await getDatabaseClient()
      .update(zenSubscriptions)
      .set({
        ...(input.walletType === 'tier_tokens'
          ? {
              tierTokensUsed: sql`${zenSubscriptions.tierTokensUsed} + ${input.estimatedTokens}`,
            }
          : {
              coreTokensUsed: sql`${zenSubscriptions.coreTokensUsed} + ${input.estimatedTokens}`,
            }),
        dailyAgentStepCount: sql`${zenSubscriptions.dailyAgentStepCount} + 1`,
        ...(typeof input.dailyMessageLimit === 'number'
          ? { dailyMessageCount: sql`${zenSubscriptions.dailyMessageCount} + 1` }
          : {}),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(zenSubscriptions.userId, input.userId),
          eq(zenSubscriptions.status, 'active'),
          lt(zenSubscriptions.dailyAgentStepCount, input.agentStepsPerDay),
          typeof input.dailyMessageLimit === 'number'
            ? lt(zenSubscriptions.dailyMessageCount, input.dailyMessageLimit)
            : undefined,
          sql`(${input.effectiveIncluded} - ${usedColumn}) >= ${input.estimatedTokens}`
        )
      )
      .returning()

    return rows[0] ? rowToSubscription(rows[0]) : null
  }

  /** Releases a reservation made by reserveAgentStep when the step fails or is aborted. */
  async releaseAgentStep(input: {
    userId: string
    walletType: 'core_tokens' | 'tier_tokens'
    reservedTokens: number
    countedMessage?: boolean
  }): Promise<void> {
    await getDatabaseClient()
      .update(zenSubscriptions)
      .set({
        ...(input.walletType === 'tier_tokens'
          ? {
              tierTokensUsed: sql`greatest(${zenSubscriptions.tierTokensUsed} - ${input.reservedTokens}, 0)`,
            }
          : {
              coreTokensUsed: sql`greatest(${zenSubscriptions.coreTokensUsed} - ${input.reservedTokens}, 0)`,
            }),
        ...(input.countedMessage
          ? { dailyMessageCount: sql`greatest(${zenSubscriptions.dailyMessageCount} - 1, 0)` }
          : {}),
        dailyAgentStepCount: sql`greatest(${zenSubscriptions.dailyAgentStepCount} - 1, 0)`,
        updatedAt: new Date(),
      })
      .where(eq(zenSubscriptions.userId, input.userId))
  }

  /**
   * Atomically claims image credits and the daily image count before
   * generation starts, for the same reason as reserveTextUsage. Image
   * credit cost is deterministic per model, so no finalize step is needed —
   * only release on failure.
   */
  async reserveImageUsage(input: {
    userId: string
    imageCreditsRequired: number
    imageCount: number
    effectiveImageCreditsIncluded: number
    effectiveMaxImagesPerDay: number
  }): Promise<Subscription | null> {
    const rows = await getDatabaseClient()
      .update(zenSubscriptions)
      .set({
        imageCreditsUsed: sql`${zenSubscriptions.imageCreditsUsed} + ${input.imageCreditsRequired}`,
        dailyImageCount: sql`${zenSubscriptions.dailyImageCount} + ${input.imageCount}`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(zenSubscriptions.userId, input.userId),
          eq(zenSubscriptions.status, 'active'),
          sql`(${zenSubscriptions.dailyImageCount} + ${input.imageCount}) <= ${input.effectiveMaxImagesPerDay}`,
          sql`(${input.effectiveImageCreditsIncluded} - ${zenSubscriptions.imageCreditsUsed}) >= ${input.imageCreditsRequired}`
        )
      )
      .returning()

    return rows[0] ? rowToSubscription(rows[0]) : null
  }

  /** Releases a reservation made by reserveImageUsage — used when generation fails or is aborted. */
  async releaseImageUsage(input: {
    userId: string
    imageCreditsReserved: number
    imageCount: number
  }): Promise<void> {
    await getDatabaseClient()
      .update(zenSubscriptions)
      .set({
        imageCreditsUsed: sql`greatest(${zenSubscriptions.imageCreditsUsed} - ${input.imageCreditsReserved}, 0)`,
        dailyImageCount: sql`greatest(${zenSubscriptions.dailyImageCount} - ${input.imageCount}, 0)`,
        updatedAt: new Date(),
      })
      .where(eq(zenSubscriptions.userId, input.userId))
  }
}

export const neonSubscriptionsRepository = new NeonSubscriptionsRepository()
export const neonUsageLimitOverridesRepository =
  new NeonUsageLimitOverridesRepository()
