import type { GameInput } from './games'

/**
 * 경기 결과 자동 적재의 자리. Riot 토너먼트 API 승인 전에는 구현하지 않는다.
 * 승인되면 이 인터페이스로 받은 값을 saveGame 에 그대로 넘기면 된다.
 */
export interface MatchImporter {
  /** 토너먼트 코드로 치른 경기의 Riot 경기 id 목록 */
  listMatchIds(tournamentCode: string): Promise<string[]>
  /** Riot 경기를 세트 입력 형식으로 바꾼다. puuid 는 등록된 선수의 puuid → 선수 id */
  importGame(riotMatchId: string, players: Map<string, string>): Promise<Partial<GameInput>>
}
