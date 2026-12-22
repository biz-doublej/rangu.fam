import React from 'react'
import type { ClipView } from '@/lib/league/details'
import type { PlayerView } from '@/lib/league/types'

const PROVIDER_LABEL = { youtube: '유튜브', chzzk: '치지직', soop: 'SOOP' }

/** 유튜브 영상 id. 썸네일 주소를 만들 때만 쓴다. */
function youtubeId(url: string): string | null {
  const { hostname, pathname, searchParams } = new URL(url)
  const id = hostname === 'youtu.be' ? pathname.slice(1) : searchParams.get('v') ?? pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1]
  return id && /^[\w-]{6,20}$/.test(id) ? id : null
}

export function ClipCard({ clip, players }: { clip: ClipView; players: PlayerView[] }) {
  const video = clip.provider === 'youtube' ? youtubeId(clip.url) : null
  const player = players.find((item) => item.id === clip.playerId)
  return (
    <a className="lg-panel lg-clip" href={clip.url} target="_blank" rel="noopener noreferrer">
      {video ? <img src={`https://i.ytimg.com/vi/${video}/mqdefault.jpg`} alt="" loading="lazy" /> : <span className="lg-clip__blank" aria-hidden>{PROVIDER_LABEL[clip.provider]}</span>}
      <span className="lg-clip__text"><strong>{clip.title}</strong><span className="lg-small lg-muted">{[player?.nickname, PROVIDER_LABEL[clip.provider]].filter(Boolean).join(' · ')}</span></span>
    </a>
  )
}
