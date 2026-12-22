import React from 'react'
import type { Metadata } from 'next'
import { loadLeague } from '@/lib/league/queries'
import { cupDates, firstMatchAt } from '@/lib/league/schedule'
import { formatDate } from '@/lib/league/time'

export const metadata: Metadata = { title: '대회 규정', description: '작업공작소 리그컵의 참가 자격, 진행 방식, 순위 결정 기준.' }

/** 「작업공작소 리그컵 운영 규정집」 요약. 규정을 고치면 이 목록도 같이 고친다. */
const SECTIONS: Array<{ title: string; articles: string; items: string[] }> = [
  {
    title: '진행 방식', articles: '제27조, 제30~34조',
    items: [
      '정규 리그에서 모든 팀이 서로 두 번씩 붙습니다. 경기마다 3전 2선승제(Bo3)입니다.',
      '대진은 무작위 추첨으로 정합니다.',
      '참가팀이 2~4팀이면 상위 2팀이, 5~8팀이면 상위 4팀이 파이널 라운드에 오릅니다. 9팀 이상이면 운영위원회가 따로 정합니다.',
      '4팀이 오르면 1위와 3위, 2위와 4위가 준결승을 치릅니다.',
      '파이널 라운드는 모두 5전 3선승제(Bo5)입니다. 3위 결정전은 없고, 준결승에서 진 두 팀은 공동 3위입니다.',
    ],
  },
  {
    title: '승점과 순위', articles: '제28조, 제29조',
    items: [
      '정규 리그에서 이기면 승점 2점, 지면 0점입니다. 순위는 누적 승점으로 정합니다.',
      '두 팀의 승점이 같으면 단판 순위 결정전을 치릅니다.',
      '세 팀 이상이 같으면 운영위원회가 순위 결정 방법을 정합니다.',
    ],
  },
  {
    title: '팀 구성', articles: '제4~7조, 제10조',
    items: [
      '선수는 주전 5명과 후보 2명까지, 모두 7명까지 등록합니다.',
      '작업공작소 소속이 한 명 이상 있어야 합니다.',
      '주장은 반드시 한 명을 둡니다. 감독과 코치는 두지 않아도 되며, 선수 정원에 들지 않습니다.',
      '팀의 최종 책임자는 감독, 코치, 주장 순서로 정합니다.',
      '한 선수는 한 팀에만 등록할 수 있습니다.',
      '감독, 코치, 후보 선수는 밴픽까지만 함께합니다. 후보 선수는 그날 경기 도중 교체로 나올 수 없습니다.',
    ],
  },
  {
    title: '명단 확정', articles: '제8조, 제9조, 제11조',
    items: [
      '선수 명단은 첫 경기 2주 전까지 확정합니다. 등록하지 않은 선수는 경기에 나올 수 없습니다.',
      '확정 뒤에는 법적 문제, 중대한 부상, 가족 사정이 있을 때만 운영위원회 승인을 받아 바꿀 수 있습니다.',
      '팀명과 팀 컬러도 명단 확정일까지 바꿀 수 있습니다. 다른 팀과 완전히 같은 색은 쓸 수 없습니다.',
    ],
  },
  {
    title: '지각과 불참', articles: '제39~41조',
    items: [
      '5분 이내로 늦으면 그대로 진행합니다.',
      '5분을 넘겨 10분 이내로 늦으면 경고를 받고, 진행 여부는 운영위원이 판단합니다.',
      '10분을 넘기면 몰수패입니다.',
      '경기를 포기하려면 당일 경기 시작 전까지 운영위원회에 알려야 합니다.',
    ],
  },
  {
    title: '경기 감독과 중단', articles: '제25조, 제35조, 제37조, 제38조',
    items: [
      '모든 공식 경기는 운영위원이 한 명 이상 관전하고 감독합니다.',
      '서버나 네트워크 문제가 생기면 운영위원이 경기를 중단하고 다시 이어 갈 수 있습니다.',
      '재경기와 몰수패는 운영위원회가 정합니다.',
      '일정을 바꿀 때는 경기 2일 전까지 두 팀에 알립니다.',
    ],
  },
  {
    title: '팀 해체', articles: '제45조, 제46조',
    items: [
      '정규 리그 중에 해체해도 이미 치른 경기의 결과와 승점은 그대로 둡니다. 남은 경기는 운영위원회가 정합니다.',
      '파이널 라운드 경기 전에 해체하면 상대 팀이 경기 없이 이깁니다. 다른 팀을 대신 올리지 않습니다.',
    ],
  },
  {
    title: '징계와 이의신청', articles: '제42조, 제43조',
    items: [
      '부정행위는 운영위원회가 심의해 처분하며, 무거우면 영구제명할 수 있습니다.',
      '이의신청은 운영위원장이 정한 기간 안에 합니다. 이 기간은 처분이나 결정을 통보받은 날부터 2주를 넘지 않습니다.',
      '재심의 결과는 처분 뒤에 이미 치른 경기의 결과를 바꾸지 않습니다.',
    ],
  },
  {
    title: '참가비와 상금', articles: '제48~51조',
    items: [
      '참가비를 걷을 수 있으며, 금액과 기한은 운영위원회가 공지합니다.',
      '참가비 산정액의 50% 이상을 우승 상금으로 씁니다.',
      '리그가 도중에 중단되면 낸 참가비를 전액 돌려줍니다.',
    ],
  },
]

export default async function LeagueRulesPage() {
  const bundle = await loadLeague()
  const first = bundle && firstMatchAt(bundle.season, bundle.matches)
  const dates = first && cupDates(first)
  const day = (value: string) => formatDate(`${value}T00:00:00+09:00`)
  return (
    <>
      <div className="lg-stack">
        <h1 className="lg-display lg-h1">대회 규정</h1>
        <p className="lg-muted" style={{ margin: 0, maxWidth: '65ch' }}>작업공작소 리그컵 운영 규정집을 간추린 내용입니다. 규정에 없는 일은 운영위원회가 정합니다.</p>
      </div>
      {dates && (
        <section>
          <div className="lg-head"><h2>주요 날짜</h2></div>
          <dl className="lg-facts">
            <div><dt>참가 신청 마감</dt><dd>{day(dates.apply)}</dd></div>
            <div><dt>선수 명단 확정</dt><dd>{day(dates.roster)}</dd></div>
            <div><dt>첫 경기</dt><dd>{day(dates.firstMatch)}</dd></div>
          </dl>
          <p className="lg-small lg-muted" style={{ margin: '10px 0 0' }}>모집 기간은 {day(dates.applyExtended)}까지 늘어날 수 있습니다.</p>
        </section>
      )}
      <div className="lg-rules">
        {SECTIONS.map((section) => (
          <section key={section.title}>
            <h2 className="lg-h2">{section.title} <span className="lg-small lg-muted" style={{ fontWeight: 400 }}>{section.articles}</span></h2>
            <ul>{section.items.map((item) => <li key={item}>{item}</li>)}</ul>
          </section>
        ))}
      </div>
    </>
  )
}
