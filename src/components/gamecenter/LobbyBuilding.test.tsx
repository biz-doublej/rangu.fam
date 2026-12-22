import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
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

  it('열린 방 목록은 아직 비어 있다고 안내한다', () => {
    expect(html.match(/열린 방이 없어요/g)).toHaveLength(2)
  })
})
