import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import type { PlanChangeRequest, Subscription, SubscriptionTier } from '@/types'

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  requireAdminApiUser: vi.fn(),
  listPlanRequests: vi.fn(),
  updatePlanRequestStatus: vi.fn().mockName('updatePlanRequestStatus'),
  getByUserId: vi.fn(),
  updateTier: vi.fn().mockName('updateTier'),
  getOverride: vi.fn(),
  upsertOverride: vi.fn(),
  createAuditLog: vi.fn().mockName('createAuditLog'),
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
  neonPlanRequestsRepository: {
    list: mocks.listPlanRequests,
    updateStatus: mocks.updatePlanRequestStatus,
  },
  neonSubscriptionsRepository: {
    getByUserId: mocks.getByUserId,
    updateTier: mocks.updateTier,
  },
  neonUsageLimitOverridesRepository: { getByUserId: mocks.getOverride, upsert: mocks.upsertOverride },
  neonAdminAuditLogsRepository: { create: mocks.createAuditLog },
  neonProfilesRepository: { updateRole: vi.fn() },
}))

import { updatePlanRequestStatusAction } from '@/app/admin/actions'
import { PATCH } from '@/app/api/admin/plan-requests/[id]/route'

function subscription(tier: SubscriptionTier): Subscription {
  return {
    id: 'sub-a',
    userId: 'user-a',
    tier,
    status: 'active',
    displayMultiplier: 1.5,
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
}

function planRequest(overrides: Partial<PlanChangeRequest> = {}): PlanChangeRequest {
  return {
    id: 'req-1',
    userId: 'user-a',
    currentTier: 'basic',
    requestedTier: 'pro',
    note: null,
    contact: null,
    adminNote: null,
    status: 'approved',
    approvedAt: '2026-12-10T00:00:00.000Z',
    rejectedAt: null,
    activatedAt: null,
    createdAt: '2026-12-09T00:00:00.000Z',
    updatedAt: '2026-12-10T00:00:00.000Z',
    ...overrides,
  }
}

// What the Activate button on /admin posts.
function activateForm() {
  const form = new FormData()
  form.set('requestId', 'req-1')
  form.set('adminNote', '')
  form.set('status', 'activated')
  return form
}

function activateRequest() {
  return new NextRequest('http://localhost/api/admin/plan-requests/req-1', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ status: 'activated' }),
  })
}
const routeContext = { params: Promise.resolve({ id: 'req-1' }) }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireAdmin.mockResolvedValue({ user: { id: 'admin-a', role: 'admin' } })
  mocks.requireAdminApiUser.mockResolvedValue({
    user: { id: 'admin-a', role: 'admin' },
    profile: { role: 'admin' },
    session: { refreshed: false },
  })
  mocks.listPlanRequests.mockResolvedValue([planRequest()])
  mocks.updatePlanRequestStatus.mockResolvedValue(planRequest({ status: 'activated' }))
  mocks.getByUserId.mockResolvedValue(subscription('basic'))
  mocks.getOverride.mockResolvedValue(null)
  mocks.updateTier.mockResolvedValue(subscription('pro'))
  mocks.upsertOverride.mockResolvedValue({})
  mocks.createAuditLog.mockResolvedValue({})
})

describe('activating a plan request from the /admin form', () => {
  it('keeps usage when the user already has the requested tier', async () => {
    mocks.getByUserId.mockResolvedValue(subscription('pro'))
    await expect(updatePlanRequestStatusAction(activateForm())).rejects.toMatchObject({ url: '/admin?updated=1' })
    expect(mocks.updateTier).not.toHaveBeenCalled()
    expect(mocks.updatePlanRequestStatus).toHaveBeenCalledWith('req-1', 'activated', '')
  })

  it('still resets usage when the tier really changes', async () => {
    await expect(updatePlanRequestStatusAction(activateForm())).rejects.toMatchObject({ url: '/admin?updated=1' })
    expect(mocks.updateTier).toHaveBeenCalledWith('user-a', 'pro')
  })

  it('creates the plan when the user has no subscription yet', async () => {
    mocks.getByUserId.mockResolvedValue(null)
    await expect(updatePlanRequestStatusAction(activateForm())).rejects.toMatchObject({ url: '/admin?updated=1' })
    expect(mocks.updateTier).toHaveBeenCalledWith('user-a', 'pro')
  })
  it('leaves the request open when the plan change fails', async () => {
    mocks.updateTier.mockRejectedValue(new Error('database unavailable'))
    await expect(updatePlanRequestStatusAction(activateForm())).rejects.toThrow('database unavailable')
    expect(mocks.updatePlanRequestStatus).not.toHaveBeenCalled()
  })
  it('refuses to activate a request that is already activated', async () => {
    mocks.listPlanRequests.mockResolvedValue([planRequest({ status: 'activated' })])
    await expect(updatePlanRequestStatusAction(activateForm())).rejects.toMatchObject({
      url: '/admin?error=request-already-activated',
    })
    expect(mocks.updatePlanRequestStatus).not.toHaveBeenCalled()
    expect(mocks.updateTier).not.toHaveBeenCalled()
    expect(mocks.createAuditLog).not.toHaveBeenCalled()
  })
})

describe('activating a plan request through PATCH', () => {
  it('keeps usage when the user already has the requested tier', async () => {
    mocks.getByUserId.mockResolvedValue(subscription('pro'))
    const response = await PATCH(activateRequest(), routeContext)
    expect(response?.status).toBe(200)
    expect(mocks.updateTier).not.toHaveBeenCalled()
  })

  it('still resets usage when the tier really changes', async () => {
    const response = await PATCH(activateRequest(), routeContext)
    expect(response?.status).toBe(200)
    expect(mocks.updateTier).toHaveBeenCalledWith('user-a', 'pro')
  })
  it('leaves the request open when the plan change fails', async () => {
    mocks.updateTier.mockRejectedValue(new Error('database unavailable'))
    await expect(PATCH(activateRequest(), routeContext)).rejects.toThrow('database unavailable')
    expect(mocks.updatePlanRequestStatus).not.toHaveBeenCalled()
  })
  it('refuses with 409 when the request is already activated', async () => {
    mocks.listPlanRequests.mockResolvedValue([planRequest({ status: 'activated' })])
    const response = await PATCH(activateRequest(), routeContext)
    expect(response?.status).toBe(409)
    expect(mocks.updatePlanRequestStatus).not.toHaveBeenCalled()
    expect(mocks.updateTier).not.toHaveBeenCalled()
    expect(mocks.createAuditLog).not.toHaveBeenCalled()
  })
})
