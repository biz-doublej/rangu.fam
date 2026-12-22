import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { RoomSummary } from '@/games/rooms/list'
import { LobbyBuilding } from './LobbyBuilding'

describe('LobbyBuilding', () => {
  const html = renderToStaticMarkup(<LobbyBuilding />)

  it('세 층과 아홉 게임이 모두 나온다', () => {
    for (const label of ['3F', '2F', '1F']) expect(html).toContain(label)
    for (const name of [
      '인형뽑기',
      '테트리스',
      '랑구 등반',
      '퀴즈 배틀',
      '라이어 게임',
      '캐치마인드',
      '오목',
      '윷놀이',
      '사다리 타기',
    ]) {
      expect(html).toContain(name)
    }
  })

  it('방 게임 카드는 방 만들기로 이어진다', () => {
    expect(html).toContain('href="/wiki/game/room/new?game=omok"')
    expect(html).toContain('href="/wiki/game/claw"')
  })

  it('열린 방이 없으면 두 층에 안내가 나온다', () => {
    const empty = renderToStaticMarkup(<LobbyBuilding openRooms={{ status: 'ready', rooms: [] }} />)
    expect(empty.match(/열린 방이 없어요/g)).toHaveLength(2)
  })

  it('불러오지 못했으면 방이 없다고 하지 않는다', () => {
    const failed = renderToStaticMarkup(<LobbyBuilding openRooms={{ status: 'error', rooms: [] }} />)
    expect(failed).not.toContain('열린 방이 없어요')
    expect(failed.match(/불러오지 못했어요/g)).toHaveLength(2)
  })

  it('방은 그 게임의 층에 나오고, 들어갈 수 있는 방만 링크가 된다', () => {
    const base: RoomSummary = {
      code: 'AAAAAA',
      game: 'omok',
      phase: 'lobby',
      hostName: '가나',
      players: 1,
      maxPlayers: 2,
      mine: false,
      joinable: true,
    }
    const list = renderToStaticMarkup(
      <LobbyBuilding
        openRooms={{
          status: 'ready',
          rooms: [
            base,
            { ...base, code: 'BBBBBB', phase: 'playing', players: 2, joinable: false },
            { ...base, code: 'CCCCCC', players: 2, joinable: false },
            { ...base, code: 'DDDDDD', phase: 'playing', players: 2, joinable: false, mine: true },
          ],
        }}
      />,
    )
    const [, party, board] = list.split('<section').slice(1)
    expect(party).toContain('열린 방이 없어요')
    expect(board).toContain('열린 방 4개')
    expect(board).toContain('가나 님의 방')
    expect(board).toContain('href="/wiki/game/room/AAAAAA"')
    expect(board).toContain('href="/wiki/game/room/DDDDDD"')
    expect(board).not.toContain('BBBBBB')
    expect(board).not.toContain('CCCCCC')
    for (const label of ['들어가기', '게임 중', '가득 참', '돌아가기']) expect(board).toContain(label)
  })
})
