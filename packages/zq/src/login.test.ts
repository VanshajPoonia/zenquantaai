import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('node:child_process', () => ({ spawn: () => ({ unref() {} }) }))

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })

describe('zq login', () => {
  let home: string

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), 'zq-login-'))
    vi.resetModules()
    vi.stubEnv('ZQ_HOME', home)
    vi.stubEnv('ZQ_APP_URL', 'https://app.example.test')
    vi.spyOn(process.stdout, 'write').mockReturnValue(true)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    rmSync(home, { recursive: true, force: true })
  })

  it('keeps waiting when one poll hits a network error', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        json({
          device_code: 'device-1',
          user_code: 'ABCD-EFGH',
          verification_url_complete: 'https://app.example.test/cli/authorize?code=ABCD-EFGH',
          interval: 0,
          expires_in: 60,
        })
      )
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce(json({ access_token: 'token-1', login_id: 'maya' }))
    vi.stubGlobal('fetch', fetchMock)

    const { login } = await import('./login.js')
    const { readCredentials } = await import('./config.js')

    await expect(login()).resolves.toBeUndefined()
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(readCredentials()?.token).toBe('token-1')
  })
})
