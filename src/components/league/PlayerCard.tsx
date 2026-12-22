import React from 'react'
import { ROLE_LABEL, type PlayerView } from '@/lib/league/types'

export function PlayerCard({ player, children }: { player: PlayerView; children?: React.ReactNode }) {
  return (
    <div className="lg-panel lg-player">
      <span className="lg-player__role">{ROLE_LABEL[player.role]}</span>
      <div style={{ minWidth: 0 }}>
        <strong>{player.nickname}</strong>{player.isCaptain && <span className="lg-small lg-muted"> 주장</span>}
        {player.isMember && <div className="lg-small lg-muted">작업공작소 소속</div>}
        {player.riotId && <div className="lg-small lg-muted">{player.riotId}</div>}
        {player.tier && <div className="lg-small lg-num">{player.tier.tier} {player.tier.rank} {player.tier.lp}LP</div>}
        {children}
      </div>
    </div>
  )
}
