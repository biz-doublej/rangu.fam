import jwt from 'jsonwebtoken'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RT_ROOMS_AUDIENCE, fetchOpenRooms } from './rt'

const SECRET = 'test-rt-secret'

describe('fetchOpenRooms', () => {
  beforeEach(() => {
    vi.stubEnv('RT_JWT_SECRET', SECRET)
    vi.stubEnv('GAME_RT_URL', 'https://rt.test/')
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('목록 전용 토큰으로 실시간 서버에 묻는다', async () => {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ rooms: [] }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(fetchOpenRooms('user-1')).resolves.toEqual([])
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://rt.test/rooms')
    const token = (init.headers as Record<string, string>).authorization.replace('Bearer ', '')
    expect(jwt.verify(token, SECRET, { audience: RT_ROOMS_AUDIENCE })).toMatchObject({ userId: 'user-1' })
  })

  it('서버가 거절하거나, 형식이 다르거나, 연결이 안 되면 503', async () => {
    for (const reply of [
      async () => new Response('', { status: 404 }),
      async () => Response.json({}),
      async () => {
        throw new TypeError('fetch failed')
      },
    ]) {
      vi.stubGlobal('fetch', vi.fn(reply))
      await expect(fetchOpenRooms('user-1')).rejects.toMatchObject({ status: 503, code: 'rt_unavailable' })
    }
  })

  it('설정이 없으면 rt_not_configured', async () => {
    vi.stubEnv('GAME_RT_URL', '')
    await expect(fetchOpenRooms('user-1')).rejects.toMatchObject({ status: 503, code: 'rt_not_configured' })
  })
})
