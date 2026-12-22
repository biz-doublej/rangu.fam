import { describe, expect, it } from 'vitest'
import { GAMES } from './games'
import { GAME_IDS } from './rewards'
import { PICTOGRAMS, gameLink, gaugeSegments, lobbyFloors, stampStates } from './lobby'

describe('로비 건물', () => {
  it('3층 아케이드, 2층 파티, 1층 보드 순서로 모든 게임이 한 번씩 들어간다', () => {
    const floors = lobbyFloors()
    expect(floors.map((floor) => floor.no)).toEqual(['3F', '2F', '1F'])
    expect(floors.map((floor) => floor.title)).toEqual(['아케이드', '파티룸', '보드방'])
    const ids = floors.flatMap((floor) => floor.games.map((game) => game.id)).sort()
    expect(ids).toEqual([...GAME_IDS].sort())
  })

  it('방이 필요한 게임은 방 만들기로, 나머지는 게임 화면으로 연결한다', () => {
    const byId = Object.fromEntries(GAMES.map((game) => [game.id, game]))
    expect(gameLink(byId.omok)).toBe('/wiki/game/room/new?game=omok')
    expect(gameLink(byId.quiz)).toBe('/wiki/game/room/new?game=quiz')
    expect(gameLink(byId.claw)).toBe('/wiki/game/claw')
    expect(gameLink(byId.ladder)).toBe('/wiki/game/ladder')
  })

  it('모든 게임에 4×4 도트 그림이 있다', () => {
    for (const id of GAME_IDS) {
      const { rows } = PICTOGRAMS[id]
      expect(rows).toHaveLength(4)
      for (const row of rows) expect(row).toMatch(/^[Xo.]{4}$/)
    }
  })
})

describe('보상 게이지', () => {
  it('아직 못 받았으면 0칸, 조금이라도 받았으면 1칸 이상', () => {
    expect(gaugeSegments(0, 300).filter(Boolean)).toHaveLength(0)
    expect(gaugeSegments(5, 300).filter(Boolean)).toHaveLength(1)
  })
  it('120/300 은 15칸 중 6칸, 가득 차면 15칸', () => {
    expect(gaugeSegments(120, 300).filter(Boolean)).toHaveLength(6)
    expect(gaugeSegments(300, 300).filter(Boolean)).toHaveLength(15)
    expect(gaugeSegments(999, 300).filter(Boolean)).toHaveLength(15)
  })
  it('상한이 0이어도 깨지지 않는다', () => {
    expect(gaugeSegments(10, 0).filter(Boolean)).toHaveLength(1)
    expect(gaugeSegments(0, 0)).toHaveLength(15)
  })
})

describe('출석 도장판', () => {
  it('4일째이고 오늘 아직이면 도장 4개 + 오늘 칸', () => {
    expect(stampStates(4, false)).toEqual(['stamped', 'stamped', 'stamped', 'stamped', 'today', 'empty', 'bonus'])
  })
  it('오늘 이미 출석했으면 오늘 칸이 없다', () => {
    expect(stampStates(4, true)).toEqual(['stamped', 'stamped', 'stamped', 'stamped', 'empty', 'empty', 'bonus'])
  })
  it('7일을 채우면 판이 가득 차고, 다음 날 새 판이 시작된다', () => {
    expect(stampStates(7, true).every((state) => state === 'stamped')).toBe(true)
    expect(stampStates(7, false)[0]).toBe('today')
    expect(stampStates(8, true).filter((state) => state === 'stamped')).toHaveLength(1)
  })
  it('출석 기록이 없으면 첫 칸이 오늘 칸', () => {
    expect(stampStates(0, false)[0]).toBe('today')
  })
})
