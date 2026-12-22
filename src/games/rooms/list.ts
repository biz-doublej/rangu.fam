import type { Room, RoomPhase } from './base'

/** 로비의 ‘열린 방’ 한 줄. 참가자의 사용자 id 는 넣지 않는다. */
export interface RoomSummary {
  code: string
  game: string
  phase: RoomPhase
  hostName: string
  /** 자리를 차지한 사람 수 (잠깐 끊긴 사람 포함) */
  players: number
  maxPlayers: number
  /** 보는 사람이 이미 들어가 있는 방 */
  mine: boolean
  /** 지금 새로 들어갈 수 있는지 */
  joinable: boolean
}

/**
 * 로비에 보여 줄 방 목록. 내가 있는 방 → 들어갈 수 있는 방 → 나머지, 같은 묶음에서는 새로 만든 방이 먼저다.
 * 방장이 숨긴 방과 모두 끊긴 방은 빼되, 내가 들어가 있는 방은 돌아갈 수 있게 늘 넣는다.
 *
 * @param rooms 만든 순서대로 (Map 의 값 순서)
 */
export function listRooms(rooms: Iterable<Room>, viewerId: string): RoomSummary[] {
  const summaries: RoomSummary[] = []
  for (const room of rooms) {
    const mine = room.has(viewerId)
    if (!mine && (!room.listed || !room.players.some((player) => player.connected))) continue
    summaries.push({
      code: room.code,
      game: room.game.id,
      phase: room.phase,
      hostName: room.players.find((player) => player.userId === room.hostId)?.name ?? '',
      players: room.players.length,
      maxPlayers: room.game.maxPlayers,
      mine,
      joinable: room.phase !== 'playing' && room.players.length < room.game.maxPlayers,
    })
  }
  const order = (room: RoomSummary) => (room.mine ? 0 : room.joinable ? 1 : 2)
  return summaries.reverse().sort((a, b) => order(a) - order(b))
}
