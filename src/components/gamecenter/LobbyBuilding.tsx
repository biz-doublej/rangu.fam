import React from 'react'
import Link from 'next/link'
import { PICTOGRAMS, gameLink, lobbyFloors, type LobbyFloor } from '@/lib/gamecenter/lobby'
import type { GameInfo } from '@/lib/gamecenter/games'
import type { RoomSummary } from '@/games/rooms/list'
import { OPEN_ROOMS_LOADING, type OpenRooms } from './useOpenRooms'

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

function roomStatus(room: RoomSummary): string {
  if (room.mine) return '돌아가기'
  if (room.phase === 'playing') return '게임 중'
  return room.joinable ? '들어가기' : '가득 참'
}

function RoomRow({ room, gameName }: { room: RoomSummary; gameName: string }) {
  const content = (
    <>
      <span className="gc-room__game" style={{ background: PICTOGRAMS[room.game as GameInfo['id']]?.main }} aria-hidden />
      <span className="gc-room__text">
        <strong>{gameName}</strong>
        <span>
          {room.hostName} 님의 방{room.mine && ' · 내가 있는 방'}
        </span>
      </span>
      <span className="gc-room__count">
        {room.players}/{room.maxPlayers}명
      </span>
      <span className="gc-room__status">{roomStatus(room)}</span>
    </>
  )
  return (
    <li>
      {room.mine || room.joinable ? (
        <Link href={`/wiki/game/room/${room.code}`} className="gc-room gc-room--open">
          {content}
        </Link>
      ) : (
        <div className="gc-room">{content}</div>
      )}
    </li>
  )
}

/** 그 층 게임의 열린 방. 없거나 못 불러왔으면 안내 문구 */
function OpenRoomList({ floor, openRooms }: { floor: LobbyFloor; openRooms: OpenRooms }) {
  const names = new Map<string, string>(floor.games.map((game) => [game.id, game.name]))
  const rooms = openRooms.rooms.filter((room) => names.has(room.game))

  if (rooms.length > 0) {
    return (
      <div>
        <h3 className="gc-rooms__title">열린 방 {rooms.length}개</h3>
        <ul className="gc-rooms">
          {rooms.map((room) => (
            <RoomRow key={room.code} room={room} gameName={names.get(room.game) ?? ''} />
          ))}
        </ul>
      </div>
    )
  }
  return (
    <p className="gc-tables">
      {openRooms.status === 'loading' ? (
        '열린 방을 찾는 중이에요.'
      ) : openRooms.status === 'error' ? (
        <>
          <strong>열린 방 목록을 불러오지 못했어요.</strong> 잠시 뒤 저절로 다시 불러와요. 코드가 있으면 아래 출입문으로 들어갈
          수 있어요.
        </>
      ) : (
        <>
          <strong>열린 방이 없어요.</strong> 위 카드를 눌러 방을 만들면 여기에 나와요. 방 코드를 친구에게 보내도 돼요.
        </>
      )}
    </p>
  )
}

function Floor({ floor, openRooms }: { floor: LobbyFloor; openRooms: OpenRooms }) {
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
        {hasRooms && <OpenRoomList floor={floor} openRooms={openRooms} />}
      </div>
    </section>
  )
}

/** 로비의 ‘게임센터 건물’: 3층 아케이드 · 2층 파티룸 · 1층 보드방 */
export function LobbyBuilding({
  openRooms = OPEN_ROOMS_LOADING,
  children,
}: {
  openRooms?: OpenRooms
  children?: React.ReactNode
}) {
  return (
    <div className="gc-building">
      <div className="gc-building__roof">
        <span className="gc-building__sign">★ 이랑게임센터 ★</span>
      </div>
      {lobbyFloors().map((floor) => (
        <Floor key={floor.no} floor={floor} openRooms={openRooms} />
      ))}
      {children}
    </div>
  )
}
