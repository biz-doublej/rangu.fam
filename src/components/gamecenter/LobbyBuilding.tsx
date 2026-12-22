import React from 'react'
import Link from 'next/link'
import { PICTOGRAMS, gameLink, lobbyFloors, type LobbyFloor } from '@/lib/gamecenter/lobby'
import type { GameInfo } from '@/lib/gamecenter/games'

const CARD_CLASS: Record<GameInfo['category'], string> = {
  아케이드: 'gc-card--arcade',
  파티: 'gc-card--party',
  보드: 'gc-card--board',
}

/** 사람 수만큼 점선 아바타 점 (최대 8개) */
function seatCount(players: string): number {
  const numbers = players.match(/\d+/g)?.map(Number) ?? []
  if (numbers.length === 0 || players === '1명') return 0
  return Math.min(8, Math.max(...numbers))
}

function GameCard({ game }: { game: GameInfo }) {
  const pict = PICTOGRAMS[game.id]
  const palette: Record<string, string> = { X: pict.main, o: pict.accent }
  const seats = game.id === 'ladder' ? 0 : seatCount(game.players)
  const cells = pict.rows.join('').split('')

  return (
    <Link href={gameLink(game)} className={`gc-card ${CARD_CLASS[game.category]}`}>
      <span className="gc-card__marquee" style={{ background: pict.main, color: pict.ink }}>
        <span>{game.name}</span>
        <span className="gc-card__players">{game.players}</span>
      </span>
      <span className="gc-card__body">
        <span className="gc-pict" aria-hidden>
          {cells.map((cell, index) =>
            cell === '.' ? (
              <span key={index} />
            ) : (
              <span key={index} className="is-lit" style={{ background: palette[cell] }} />
            ),
          )}
        </span>
        <span className="gc-card__desc">{game.description}</span>
      </span>
      {seats > 0 && (
        <span className="gc-card__foot">
          <span className="gc-dots" aria-hidden>
            {Array.from({ length: seats }, (_, index) => (
              <span key={index} />
            ))}
          </span>
        </span>
      )}
    </Link>
  )
}

function Floor({ floor }: { floor: LobbyFloor }) {
  const hasRooms = floor.category !== '아케이드'
  return (
    <section className="gc-floor" aria-label={`${floor.no} ${floor.title}`}>
      <div className="gc-floor__side">
        <span className="gc-floor__no">{floor.no}</span>
        <span className="gc-floor__title">{floor.title}</span>
        <span className="gc-floor__note">{floor.note}</span>
      </div>
      <div className="gc-floor__body">
        <div className="gc-floor__games">
          {floor.games.map((game) => (
            <GameCard key={game.id} game={game} />
          ))}
        </div>
        {hasRooms && (
          <p className="gc-tables">
            <strong>열린 방이 없어요.</strong> 위 카드를 눌러 방을 만들면 코드가 나와요. 친구에게 보내면 같이 앉을 수
            있어요.
          </p>
        )}
      </div>
    </section>
  )
}

/** 로비의 ‘게임센터 건물’: 3층 아케이드 · 2층 파티룸 · 1층 보드방 */
export function LobbyBuilding({ children }: { children?: React.ReactNode }) {
  return (
    <div className="gc-building">
      <div className="gc-building__roof">
        <span className="gc-building__sign">★ 이랑게임센터 ★</span>
      </div>
      {lobbyFloors().map((floor) => (
        <Floor key={floor.no} floor={floor} />
      ))}
      {children}
    </div>
  )
}
