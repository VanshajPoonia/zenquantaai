import { beforeEach, describe, expect, it, vi } from 'vitest'

// Each awaited query waits for the next timer tick, so waves counts how many
// round trips ran one after another. Queries started together share a wave.
const db = vi.hoisted(() => {
  const state = {
    waves: 0,
    selectRows: [] as unknown[][],
    events: [] as string[],
  }
  let pending: Array<() => void> = []
  let scheduled = false

  function settle(label: string, rows: unknown) {
    state.events.push(`start:${label}`)
    return new Promise((resolve) => {
      pending.push(() => {
        state.events.push(`end:${label}`)
        resolve(rows)
      })
      if (scheduled) return
      scheduled = true
      setTimeout(() => {
        scheduled = false
        state.waves += 1
        const run = pending
        pending = []
        run.forEach((fn) => fn())
      }, 0)
    })
  }

  function query(label: string, rows: () => unknown): object {
    const proxy: object = new Proxy(
      {},
      {
        get(_target, prop) {
          if (prop === 'then') {
            return (resolve: (value: unknown) => void, reject: (reason: unknown) => void) =>
              settle(label, rows()).then(resolve, reject)
          }
          return () => proxy
        },
      }
    )
    return proxy
  }

  const client = {
    select: () => query('select', () => state.selectRows.shift() ?? []),
    insert: () => query('insert', () => []),
    update: () => query('update', () => []),
    batch: (items: unknown[]) => {
      void items
      return settle('batch', [])
    },
  }

  function reset() {
    state.waves = 0
    state.selectRows = []
    state.events = []
    pending = []
    scheduled = false
  }

  return { state, client, reset }
})

vi.mock('server-only', () => ({}))
vi.mock('@/lib/db/client', () => ({ getDatabaseClient: () => db.client }))
vi.mock('@/lib/db/repositories', () => ({
  neonApiTokensRepository: {},
  neonProfilesRepository: {},
  neonUsersRepository: {},
}))

import { readRequestAuthSession } from '@/lib/auth/session'
import { neonActivityRepository } from '@/lib/db/repositories/activity'
import { neonProfilesRepository } from '@/lib/db/repositories/profiles'

const user = { id: 'user-a', loginId: 'alice', email: null, role: 'user' as const }
const now = new Date('2026-12-01T00:00:00Z')
const profileRow = {
  userId: 'user-a',
  loginId: 'alice',
  email: null,
  displayName: 'alice',
  role: 'user',
  createdAt: now,
  updatedAt: now,
}
const userRow = {
  id: 'user-a',
  externalAuthProvider: 'local',
  externalAuthUserId: 'user-a',
  loginId: 'alice',
  email: null,
  displayName: 'alice',
  role: 'user',
  createdAt: now,
  updatedAt: now,
}

beforeEach(() => db.reset())

describe('database round trips', () => {
  it('reads a session and records its last-seen time together', async () => {
    db.state.selectRows = [
      [
        {
          session: { id: 's1' },
          user: { id: 'user-a', loginId: 'alice', email: null, role: 'user' },
          profile: { loginId: 'alice', email: null, role: 'user' },
        },
      ],
    ]
    const request = {
      cookies: { get: (name: string) => (name === 'zenquanta-session-token' ? { value: 'tok' } : undefined) },
    }

    const session = await readRequestAuthSession(
      request as unknown as Parameters<typeof readRequestAuthSession>[0]
    )

    expect(session.user?.id).toBe('user-a')
    expect(db.state.waves).toBe(1)
  })

  it('ensures an up-to-date profile in two round trips', async () => {
    db.state.selectRows = [[profileRow], [userRow]]

    const profile = await neonProfilesRepository.ensureFromAuthUser(user)

    expect(profile.userId).toBe('user-a')
    expect(db.state.waves).toBeLessThanOrEqual(2)
  })

  it('loads activity from every source in one round trip', async () => {
    await neonActivityRepository.list('user-a', { limit: 8 })

    expect(db.state.waves).toBe(1)
  })
})
