import type { Side } from './types'

export interface DraftStep { order: number; side: Side; type: 'ban' | 'pick' }

/** 대회 드래프트 순서 20칸: 밴 6 → 픽 6 → 밴 4 → 픽 4 */
export const DRAFT_STEPS: DraftStep[] = [
  ...Array.from('BRBRBR', (side) => ({ side, type: 'ban' as const })),
  ...Array.from('BRRBBR', (side) => ({ side, type: 'pick' as const })),
  ...Array.from('RBRB', (side) => ({ side, type: 'ban' as const })),
  ...Array.from('RBBR', (side) => ({ side, type: 'pick' as const })),
].map((step, index) => ({ order: index + 1, side: step.side === 'B' ? 'blue' : 'red', type: step.type }))

/** 밴을 하지 않은 칸 */
export const NO_BAN = 'None'

/** Riot Data Dragon 의 챔피언 목록. 아이콘은 저장하지 않고 주소만 쓴다. */
export interface ChampionData {
  version: string
  champions: Array<{ id: string; name: string }>
}
export const DDRAGON = 'https://ddragon.leagueoflegends.com'
export const championIcon = (version: string, id: string) => `${DDRAGON}/cdn/${version}/img/champion/${id}.png`
export const championName = (data: ChampionData, id: string) => data.champions.find((champion) => champion.id === id)?.name ?? id
