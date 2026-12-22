import { describe, expect, it } from 'vitest'
import { NextRequest } from 'next/server'
import { middleware } from './middleware'

function visit(host: string, path: string) {
  const response = middleware(new NextRequest(`https://${host}${path}`, { headers: { host } }))
  const pathOf = (value: string | null) => (value ? decodeURIComponent(new URL(value).pathname) + new URL(value).search : null)
  return {
    status: response.status,
    next: response.headers.get('x-middleware-next') === '1',
    rewrite: pathOf(response.headers.get('x-middleware-rewrite')),
    location: response.headers.get('location'),
  }
}

describe('middleware: 대회 페이지', () => {
  it.each(['irang.wiki', 'www.irang.wiki', 'rangu-fam.com', 'www.rangu-fam.com'])('%s/league 를 그대로 연다', (host) => {
    for (const path of ['/league', '/league/matches', '/league/teams/team-a?x=1']) {
      expect(visit(host, path)).toEqual({ status: 200, next: true, rewrite: null, location: null })
    }
  })

  it('이름만 비슷한 위키 문서는 대회 페이지로 보내지 않는다', () => {
    expect(visit('irang.wiki', '/leagues').rewrite).toBe('/wiki/leagues')
    expect(visit('irang.wiki', '/wiki/league')).toMatchObject({ next: true, rewrite: null })
  })

  it('멤버 서브도메인의 /league 는 메인 도메인으로 보낸다', () => {
    expect(visit('jaewon.rangu-fam.com', '/league/matches?stage=semi')).toMatchObject({
      status: 308,
      location: 'https://rangu-fam.com/league/matches?stage=semi',
    })
    expect(visit('www.hanul.rangu-fam.com', '/league').location).toBe('https://rangu-fam.com/league')
  })

  it('대회 API 는 모든 호스트에서 통과한다', () => {
    for (const host of ['irang.wiki', 'rangu-fam.com', 'jaewon.rangu-fam.com']) {
      expect(visit(host, '/api/league/live').next).toBe(true)
    }
  })
})

describe('middleware: 기존 동작 유지', () => {
  it('irang.wiki 문서 경로는 /wiki 로 rewrite 한다', () => {
    expect(visit('irang.wiki', '/').rewrite).toBe('/wiki')
    expect(visit('irang.wiki', '/foo?rev=2').rewrite).toBe('/wiki/foo?rev=2')
    expect(visit('irang.wiki', '/wiki/foo').next).toBe(true)
  })

  it('irang.wiki 의 설정·운영 화면은 그대로, 나머지 메인 전용 경로는 메인으로 보낸다', () => {
    expect(visit('irang.wiki', '/settings/account').next).toBe(true)
    expect(visit('irang.wiki', '/admin').next).toBe(true)
    expect(visit('irang.wiki', '/login?x=1')).toMatchObject({ status: 308, location: 'https://rangu-fam.com/login?x=1' })
  })

  it('멤버 서브도메인은 /m/{member} 로 rewrite 한다', () => {
    expect(visit('jaewon.rangu-fam.com', '/').rewrite).toBe('/m/jaewon')
    expect(visit('jaewon.rangu-fam.com', '/diary').rewrite).toBe('/m/jaewon/diary')
    expect(visit('jaewon.rangu-fam.com', '/settings')).toMatchObject({ status: 308, location: 'https://rangu-fam.com/settings' })
  })

  it('아카이브 모드의 차단과 리다이렉트를 유지한다', () => {
    expect(visit('rangu-fam.com', '/cards')).toMatchObject({ status: 307, location: 'https://rangu-fam.com/' })
    expect(visit('rangu-fam.com', '/api/cards/drop').status).toBe(410)
    expect(visit('rangu-fam.com', '/wiki/foo').next).toBe(true)
  })
})
