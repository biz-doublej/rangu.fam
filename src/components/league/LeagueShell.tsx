'use client'

import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Moon, Sun } from 'lucide-react'
import { GoogleSignInButton } from '@/components/auth/GoogleSignInButton'
import type { LeagueViewer } from '@/lib/league/auth'

const TABS = [
  { href: '/league', label: '홈' },
  { href: '/league/matches', label: '경기' },
  { href: '/league/teams', label: '팀' },
  { href: '/league/predict', label: '예측' },
  { href: '/league/clips', label: '클립' },
  { href: '/league/board', label: '응원' },
  { href: '/league/rules', label: '규정' },
]
const COLOR_KEY = 'irang-league-color'

function ColorToggle() {
  const [light, setLight] = useState(false)
  useEffect(() => {
    // 위키에서 넘어오면 layout 의 스크립트가 돌지 않으므로 여기서도 맞춘다
    let saved: string | null = null
    try { saved = localStorage.getItem(COLOR_KEY) } catch { /* 저장소를 못 쓰면 기본값(다크) */ }
    setLight(saved === 'light')
    document.documentElement.dataset.leagueColor = saved === 'light' ? 'light' : 'dark'
  }, [])
  const toggle = () => {
    const next = light ? 'dark' : 'light'
    setLight(!light)
    document.documentElement.dataset.leagueColor = next
    try { localStorage.setItem(COLOR_KEY, next) } catch { /* 이번 방문에만 적용 */ }
  }
  return (
    <button type="button" className="lg-btn lg-btn--icon" onClick={toggle} aria-label={light ? '어두운 화면으로' : '밝은 화면으로'}>
      {light ? <Moon size={16} /> : <Sun size={16} />}
    </button>
  )
}

/** 지금 호스트에서 로그인하고 보던 대회 화면으로 돌아온다(로그인 쿠키가 호스트별이다). */
export function LeagueLogin() {
  const pathname = usePathname()
  return <div className="lg-login"><GoogleSignInButton callbackUrl={pathname || '/league'} /></div>
}

export function LeagueShell({ title, viewer, children }: { title: string; viewer: LeagueViewer | null; children: React.ReactNode }) {
  const pathname = usePathname() || ''
  const tabs = viewer?.isAdmin ? [...TABS, { href: '/league/admin', label: '관리' }] : TABS
  return (
    <>
      <header className="lg-bar">
        <div className="lg-wrap">
          <div className="lg-bar__top">
            <Link href="/wiki" className="lg-bar__back" aria-label="이랑위키로 돌아가기">← <span className="lg-wide">이랑</span>위키</Link>
            <Link href="/league" className="lg-display lg-bar__title">{title}</Link>
            <ColorToggle />
            {viewer ? <span className="lg-small lg-muted">{viewer.name}</span> : <LeagueLogin />}
          </div>
          <nav className="lg-tabs" aria-label="대회 메뉴">
            {tabs.map((tab) => {
              const current = tab.href === '/league' ? pathname === tab.href : pathname.startsWith(tab.href)
              return <Link key={tab.href} href={tab.href} aria-current={current ? 'page' : undefined}>{tab.label}</Link>
            })}
          </nav>
        </div>
      </header>
      <main className="lg-wrap lg-main">{children}</main>
      <footer className="lg-wrap lg-foot">
        <span>{title}</span>
        <Link href="/wiki">이랑위키</Link>
        <a href="https://rangu-fam.com/terms">이용약관</a>
        <a href="https://rangu-fam.com/privacy">개인정보처리방침</a>
        <span>Riot Games와 관련 없는 친구 모임 대회입니다.</span>
      </footer>
    </>
  )
}
