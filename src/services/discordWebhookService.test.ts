import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const HOOK = 'https://discord.test/hook'

describe('DiscordWebhookService 문서 알림', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    vi.resetModules()
    vi.stubEnv('DISCORD_WEBHOOK_URL', HOOK)
    vi.stubEnv('DISCORD_ADMIN_WEBHOOK_URL', undefined)
    vi.stubEnv('DISCORD_USER_WEBHOOK_URL', undefined)
    fetchMock.mockReset().mockResolvedValue(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it.each(['sendDocumentCreate', 'sendDocumentEdit'] as const)(
    '%s: 설정된 웹훅으로 irang.wiki 링크를 보낸다',
    async (method) => {
      const { DiscordWebhookService } = await import('./discordWebhookService')
      expect(await DiscordWebhookService[method]('편집자', '이랑 위키', '요약', '내용')).toBe(true)

      const [url, init] = fetchMock.mock.calls[0]
      expect(url).toBe(HOOK)
      const body = JSON.parse(init.body)
      expect(body.embeds[0].url).toBe(`https://irang.wiki/wiki/${encodeURIComponent('이랑 위키')}`)
      expect(body.avatar_url).toBe('https://irang.wiki/irang_icon.png')
    }
  )
})
