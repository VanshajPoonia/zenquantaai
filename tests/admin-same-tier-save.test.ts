import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import type { Subscription } from '@/types'

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  requireAdminApiUser: vi.fn(),
  getByUserId: vi.fn(),
  updateTier: vi.fn().mockName('updateTier'),
  updateStatus: vi.fn(),
  getOverride: vi.fn(),
  upsertOverride: vi.fn(),
  createAuditLog: vi.fn(),
  updateRole: vi.fn(),
  getUserDetail: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw Object.assign(new Error('NEXT_REDIRECT'), { url })
  },
}))
vi.mock('@/lib/auth/require-admin', () => ({
  requireAdmin: mocks.requireAdmin,
  requireAdminApiUser: mocks.requireAdminApiUser,
}))
vi.mock('@/lib/db/repositories', () => ({
  buildTierRebasedUsageOverridePatch: () => ({}),
  neonSubscriptionsRepository: {
    getByUserId: mocks.getByUserId,
    updateTier: mocks.updateTier,
    updateStatus: mocks.updateStatus,
  },
  neonUsageLimitOverridesRepository: { getByUserId: mocks.getOverride, upsert: mocks.upsertOverride },
  neonAdminAuditLogsRepository: { create: mocks.createAuditLog },
  neonProfilesRepository: { updateRole: mocks.updateRole },
  neonAdminRepository: { getUserDetail: mocks.getUserDetail },
  neonPlanRequestsRepository: { list: vi.fn(), updateStatus: vi.fn() },
}))

import { updateUserAdminAction } from '@/app/admin/actions'
import { PATCH } from '@/app/api/admin/users/[id]/route'

const proSubscription: Subscription = {
  id: 'sub-a',
  userId: 'user-a',
  tier: 'pro',
  status: 'active',
  displayMultiplier: 2,
  planPriceUsd: 15,
  coreTokensIncluded: 3_000_000,
  coreTokensUsed: 1_500_000,
  tierTokensIncluded: 650_000,
  tierTokensUsed: 325_000,
  imageCreditsIncluded: 400,
  imageCreditsUsed: 200,
  dailyMessageLimit: 700,
  dailyMessageCount: 40,
  maxInputTokensPerRequest: 32_000,
  maxOutputTokensPerRequest: 2_500,
  maxImagesPerDay: 15,
  dailyImageCount: 6,
  dailyAgentStepCount: 12,
  currentPeriodStartedAt: '2026-12-03T00:00:00.000Z',
  currentPeriodEndsAt: '2027-01-02T00:00:00.000Z',
  lastDailyResetAt: '2026-12-18T00:00:00.000Z',
  notes: null,
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-12-18T00:00:00.000Z',
}

// The tier select always sends a value.
function rowForm(tier: string) {
  const form = new FormData()
  const fields: Record<string, string> = {
    targetUserId: 'user-a',
    returnTo: 'admin',
    tier,
    status: 'active',
    role: 'user',
    coreTokensIncluded: '3000000',
    tierTokensIncluded: '650000',
    imageCreditsIncluded: '400',
    dailyMessageLimit: '800',
    maxImagesPerDay: '15',
  }
  for (const [key, value] of Object.entries(fields)) form.set(key, value)
  return form
}

function patchRequest(body: Record<string, unknown>) {
  return new NextRequest('http://localhost/api/admin/users/user-a', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}
const routeContext = { params: Promise.resolve({ id: 'user-a' }) }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireAdmin.mockResolvedValue({ user: { id: 'admin-a', role: 'admin' } })
  mocks.requireAdminApiUser.mockResolvedValue({
    user: { id: 'admin-a', role: 'admin' },
    profile: { role: 'admin' },
    session: { refreshed: false },
  })
  mocks.getByUserId.mockResolvedValue(proSubscription)
  mocks.getOverride.mockResolvedValue(null)
  mocks.updateTier.mockResolvedValue(proSubscription)
  mocks.updateStatus.mockResolvedValue(proSubscription)
  mocks.upsertOverride.mockResolvedValue({})
  mocks.getUserDetail.mockResolvedValue({})
})

describe('admin save keeps usage unless the tier changes', () => {
  it('keeps usage when the /admin row is saved with the same tier', async () => {
    await expect(updateUserAdminAction(rowForm('pro'))).rejects.toThrow('NEXT_REDIRECT')
    expect(mocks.updateTier).not.toHaveBeenCalled()
    expect(mocks.upsertOverride).toHaveBeenCalledTimes(1)
  })

  it('keeps usage when the user page is saved with the same tier and a note', async () => {
    const form = rowForm('pro')
    form.delete('returnTo')
    form.set('note', 'raise daily cap')
    await expect(updateUserAdminAction(form)).rejects.toThrow('NEXT_REDIRECT')
    expect(mocks.updateTier).not.toHaveBeenCalled()
    expect(mocks.upsertOverride).toHaveBeenCalledWith(
      'user-a',
      expect.objectContaining({ notes: 'raise daily cap' })
    )
  })

  it('still resets usage when the tier really changes', async () => {
    await expect(updateUserAdminAction(rowForm('ultra'))).rejects.toThrow('NEXT_REDIRECT')
    expect(mocks.updateTier).toHaveBeenCalledWith('user-a', 'ultra')
  })

  it('creates the plan when the user has no subscription yet', async () => {
    mocks.getByUserId.mockResolvedValue(null)
    await expect(updateUserAdminAction(rowForm('pro'))).rejects.toThrow('NEXT_REDIRECT')
    expect(mocks.updateTier).toHaveBeenCalledWith('user-a', 'pro')
  })

  it('keeps usage when PATCH sends the same tier', async () => {
    const response = await PATCH(patchRequest({ tier: 'pro', dailyMessageLimit: 800 }), routeContext)
    expect(response?.status).toBe(200)
    expect(mocks.updateTier).not.toHaveBeenCalled()
  })

  it('still resets usage when PATCH changes the tier', async () => {
    const response = await PATCH(patchRequest({ tier: 'ultra' }), routeContext)
    expect(response?.status).toBe(200)
    expect(mocks.updateTier).toHaveBeenCalledWith('user-a', 'ultra', null)
  })
})
