import { unstable_cache } from 'next/cache'
import { DDRAGON as BASE, type ChampionData } from './draft'

async function getJson(url: string) {
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) })
  if (!response.ok) throw new Error(`Data Dragon ${response.status}`)
  return response.json()
}

const readChampions = unstable_cache(
  async (): Promise<ChampionData> => {
    const [version] = (await getJson(`${BASE}/api/versions.json`)) as string[]
    const { data } = (await getJson(`${BASE}/cdn/${version}/data/ko_KR/champion.json`)) as { data: Record<string, { id: string; name: string }> }
    const champions = Object.values(data).map(({ id, name }) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'ko'))
    return { version, champions }
  },
  ['league-ddragon'],
  { revalidate: 86_400 }
)

/** 하루 동안 캐시한다. 받지 못하면 빈 목록을 주고(화면은 영문 키로 보여준다) 실패는 캐시하지 않는다. */
export async function loadChampions(): Promise<ChampionData> {
  try {
    return await readChampions()
  } catch (error) {
    console.error('챔피언 목록을 받지 못했습니다:', error)
    return { version: '', champions: [] }
  }
}
