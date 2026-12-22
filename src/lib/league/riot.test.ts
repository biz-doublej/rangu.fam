import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchTier } from './riot'

const player = { riotGameName: '이름 하나', riotTagLine: 'KR1', puuid: null }
const respond = (...replies: Array<[number, unknown]>) => {
  const mock = vi.fn()
  for (const [status, body] of replies) mock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }))
  vi.stubGlobal('fetch', mock)
  return mock
}
afterEach(() => vi.unstubAllGlobals())

describe('fetchTier', () => {
  it('Riot ID 로 puuid 를 찾고 솔로 랭크만 고른다', async () => {
    const mock = respond([200, { puuid: 'P' }], [200, [{ queueType: 'RANKED_FLEX_SR', tier: 'IRON', rank: 'I', leaguePoints: 1 }, { queueType: 'RANKED_SOLO_5x5', tier: 'GOLD', rank: 'II', leaguePoints: 40 }]])
    expect(await fetchTier(player)).toEqual({ puuid: 'P', tier: { tier: 'GOLD', rank: 'II', lp: 40 } })
    expect(mock.mock.calls[0][0]).toContain('/%EC%9D%B4%EB%A6%84%20%ED%95%98%EB%82%98/KR1')
  })
  it('저장된 puuid 가 있으면 계정을 다시 찾지 않는다', async () => {
    const mock = respond([200, []])
    expect(await fetchTier({ ...player, puuid: 'P' })).toEqual({ puuid: 'P', tier: null })
    expect(mock).toHaveBeenCalledTimes(1)
  })
  it('없는 계정은 null, 키 문제와 한도 초과는 이유를 알린다', async () => {
    respond([404, {}])
    expect(await fetchTier(player)).toBeNull()
    respond([403, {}])
    await expect(fetchTier(player)).rejects.toThrow('키가 만료')
    respond([429, {}])
    await expect(fetchTier(player)).rejects.toThrow('한도')
  })
})
