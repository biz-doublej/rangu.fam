import { describe, expect, it } from 'vitest'
import { omokGame } from '../omok/rules'
import { Room } from './base'
import { listRooms } from './list'

const user = (id: string) => ({ userId: id, name: `이름-${id}` })
const room = (code: string, host: string) => new Room(code, omokGame, user(host), 0)

describe('열린 방 목록', () => {
  it('방 정보를 요약하고 사용자 id 는 내보내지 않는다', () => {
    const list = listRooms([room('AAAAAA', 'host-id')], 'me')
    expect(list).toEqual([
      { code: 'AAAAAA', game: 'omok', phase: 'lobby', hostName: '이름-host-id', players: 1, maxPlayers: 2, mine: false, joinable: true },
    ])
    expect(Object.values(list[0])).not.toContain('host-id')
  })

  it('내 방 → 들어갈 수 있는 방(새 방 먼저) → 못 들어가는 방 순서', () => {
    const mine = room('MMMMMM', 'me')
    const older = room('AAAAAA', 'a')
    const newer = room('BBBBBB', 'b')
    const full = room('FFFFFF', 'c')
    full.join(user('d'), 0)
    const playing = room('PPPPPP', 'e')
    playing.join(user('f'), 0)
    playing.start('e', 0, { seed: 1, matchId: 'm' })
    const list = listRooms([mine, older, newer, full, playing], 'me')
    expect(list.map((entry) => entry.code)).toEqual(['MMMMMM', 'BBBBBB', 'AAAAAA', 'PPPPPP', 'FFFFFF'])
    expect(list.map((entry) => entry.joinable)).toEqual([true, true, true, false, false])
  })

  it('숨긴 방과 모두 끊긴 방은 빼지만, 내가 있는 방은 남긴다', () => {
    const hidden = room('HHHHHH', 'a')
    expect(hidden.setListed('a', false)).toEqual({ ok: true })
    const offline = room('KKKKKK', 'b')
    offline.disconnect('b', 0)
    expect(listRooms([hidden, offline], 'me')).toEqual([])
    expect(listRooms([hidden, offline], 'a').map((entry) => entry.code)).toEqual(['HHHHHH'])
    expect(listRooms([hidden, offline], 'b').map((entry) => entry.code)).toEqual(['KKKKKK'])
  })

  it('방장만 숨길 수 있다', () => {
    const target = room('AAAAAA', 'a')
    target.join(user('b'), 0)
    expect(target.setListed('b', false)).toEqual({ ok: false, error: '방장만 할 수 있습니다.' })
    expect(target.setListed('z', false).ok).toBe(false)
    expect(target.listed).toBe(true)
  })
})
