import { beforeEach, describe, expect, it, vi } from 'vitest'

// The admin role comes only from the database, so no login ID or email is forced to admin.
const db = vi.hoisted(() => {
  const state = { selectRows: [] as unknown[][], updates: [] as unknown[], upserts: [] as unknown[] }

  function query(rows: () => unknown, onSet?: (value: unknown) => void): object {
    const proxy: object = new Proxy(
      {},
      {
        get(_target, prop) {
          if (prop === 'then') {
            return (resolve: (value: unknown) => void) => resolve(rows())
          }
          if (prop === 'set' && onSet) {
            return (value: unknown) => {
              onSet(value)
              return proxy
            }
          }
          return () => proxy
        },
      }
    )
    return proxy
  }

  const client = {
    select: () => query(() => state.selectRows.shift() ?? []),
    update: () => query(() => state.selectRows.shift() ?? [], (value) => state.updates.push(value)),
    insert: () => query(() => state.selectRows.shift() ?? []),
  }

  return { state, client }
})

vi.mock('server-only', () => ({}))
vi.mock('@/lib/db/client', () => ({ getDatabaseClient: () => db.client }))
vi.mock('@/lib/db/repositories/users', () => ({
  neonUsersRepository: {
    upsertFromAuthUser: async (user: unknown) => {
      db.state.upserts.push(user)
    },
  },
}))

import { neonProfilesRepository } from '@/lib/db/repositories/profiles'

const now = new Date('2026-12-11T00:00:00Z')
const userRow = {
  userId: 'user-k',
  loginId: 'old.admin',
  email: 'old.admin@login.zenquanta.local',
  displayName: 'old.admin',
  role: 'user',
  createdAt: now,
  updatedAt: now,
}

beforeEach(() => {
  db.state.selectRows = []
  db.state.updates = []
  db.state.upserts = []
})

describe('admin role', () => {
  it('reads the role stored in the database', async () => {
    db.state.selectRows = [[userRow]]

    const profile = await neonProfilesRepository.get('user-k')

    expect(profile?.role).toBe('user')
  })

  it('does not promote a login to admin when it signs in', async () => {
    db.state.selectRows = [[userRow]]

    const profile = await neonProfilesRepository.ensureFromAuthUser({
      id: 'user-k',
      loginId: 'old.admin',
      email: 'old.admin@login.zenquanta.local',
      role: 'user',
    })

    expect(profile.role).toBe('user')
    expect(db.state.updates).toEqual([])
    expect(db.state.upserts).toEqual([expect.objectContaining({ role: 'user' })])
  })

  it('keeps an admin stored in the database', async () => {
    db.state.selectRows = [[{ ...userRow, loginId: 'someone', email: null, role: 'admin' }]]

    const profile = await neonProfilesRepository.get('user-k')

    expect(profile?.role).toBe('admin')
  })
})
