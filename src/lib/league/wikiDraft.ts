import type { AwardView, ClipView, GameDetail } from './details'
import { NO_BAN, championName, type ChampionData } from './draft'
import { formatDateTime, formatDuration } from './time'
import { OUTCOME_LABEL, matchTitle, type LeagueBundle, type MatchView } from './types'

/** 이름에 위키 문법 기호가 있어도 표와 링크가 깨지지 않게 한다. */
const safe = (value: string) => value.replace(/[|[\]{}<>\n]/g, ' ').trim()
const row = (...cells: Array<string | number>) => `|| ${cells.join(' || ')} ||`

/** 끝난 경기의 위키 문서 초안. 저장은 하지 않는다. 운영진이 확인하고 직접 올린다. */
export function buildWikiDraft({ bundle, match, games, champions, award, clips }: { bundle: LeagueBundle; match: MatchView; games: GameDetail[]; champions: ChampionData; award: AwardView | null; clips: ClipView[] }) {
  const { teams, players, season } = bundle
  const team = (id: string | null) => safe(teams.find((item) => item.id === id)?.name ?? '미정')
  const player = (id: string | null) => safe(players.find((item) => item.id === id)?.nickname ?? '-')
  const champion = (id: string) => (id === NO_BAN ? '없음' : championName(champions, id))
  const title = `이랑위키:대회/${safe(season.name)}/${safe(matchTitle(match))}`
  const lines = [
    `'''${team(match.blueTeamId)}'''와 '''${team(match.redTeamId)}'''가 겨룬 ${safe(season.name)} ${safe(matchTitle(match))}의 기록이다.`,
    '',
    '== 결과 ==',
    row("'''일시'''", match.scheduledAt ? formatDateTime(match.scheduledAt) : '기록 없음'),
    row("'''방식'''", `Bo${match.bestOf}`),
    row("'''결과'''", `${team(match.blueTeamId)} ${match.scoreBlue} : ${match.scoreRed} ${team(match.redTeamId)}`),
    row("'''승리'''", team(match.winnerTeamId)),
    ...(match.outcome ? [row("'''비고'''", [OUTCOME_LABEL[match.outcome], match.outcomeNote && safe(match.outcomeNote)].filter(Boolean).join(', '))] : []),
    ...(match.supervisor ? [row("'''관전 운영위원'''", safe(match.supervisor))] : []),
    ...(award ? [row("'''POG'''", player(award.playerId))] : []),
  ]
  for (const game of games) {
    lines.push('', `== ${game.gameNo}세트 ==`, `${team(game.winnerTeamId)} 승리${game.durationSec ? ` (${formatDuration(game.durationSec)})` : ''}`)
    lines.push('', row('', `'''${team(game.blueTeamId)}'''`, `'''${team(game.redTeamId)}'''`), row('킬', game.blueKills, game.redKills), row('골드', game.blueGold.toLocaleString('ko-KR'), game.redGold.toLocaleString('ko-KR')))
    if (game.objectives) {
      const { blue, red } = game.objectives
      lines.push(row('타워', blue.towers, red.towers), row('용', blue.dragons.length, red.dragons.length), row('바론', blue.barons, red.barons))
    }
    if (game.draft.length) {
      const list = (side: 'blue' | 'red', type: 'ban' | 'pick') => game.draft.filter((action) => action.side === side && action.type === type).map((action) => champion(action.championKey)).join(', ') || '-'
      lines.push(row('밴', list('blue', 'ban'), list('red', 'ban')), row('픽', list('blue', 'pick'), list('red', 'pick')))
    }
    if (game.stats.length) {
      lines.push('', '=== 선수 기록 ===', row("'''팀'''", "'''선수'''", "'''챔피언'''", "'''K/D/A'''", "'''CS'''"))
      for (const teamId of [game.blueTeamId, game.redTeamId]) {
        for (const line of game.stats.filter((item) => item.teamId === teamId)) lines.push(row(team(teamId), player(line.playerId), champion(line.championKey), `${line.kills}/${line.deaths}/${line.assists}`, line.cs))
      }
    }
  }
  if (clips.length) lines.push('', '== 클립 ==', ...clips.map((clip) => `- [[${clip.url}|${safe(clip.title)}]]`))
  return { title, content: `${lines.join('\n')}\n` }
}
