import { eq } from 'drizzle-orm'
import { getDb } from '@/db/client'
import { wikiSettings } from '@/db/schema/wiki'
import { normalizeSnowMode, type SnowMode } from '@/lib/wiki/season'

const KEY = 'snow'

/** wiki_settings 표가 아직 없을 때 나는 오류인지 */
export function isMissingTable(error: unknown): boolean {
  return (error as { code?: string })?.code === '42P01'
}

/** 운영진이 고른 눈 설정. 표가 없거나 고른 적이 없으면 기간을 따르는 auto. */
export async function readSnowMode(): Promise<{ mode: SnowMode; tableReady: boolean }> {
  try {
    const [row] = await getDb().select({ value: wikiSettings.value }).from(wikiSettings).where(eq(wikiSettings.key, KEY)).limit(1)
    return { mode: normalizeSnowMode((row?.value as { mode?: unknown } | undefined)?.mode), tableReady: true }
  } catch (error) {
    if (!isMissingTable(error)) throw error
    return { mode: 'auto', tableReady: false }
  }
}

export async function writeSnowMode(mode: SnowMode, updatedBy: string): Promise<void> {
  const now = new Date()
  await getDb()
    .insert(wikiSettings)
    .values({ key: KEY, value: { mode }, updatedBy, updatedAt: now })
    .onConflictDoUpdate({ target: wikiSettings.key, set: { value: { mode }, updatedBy, updatedAt: now } })
}
