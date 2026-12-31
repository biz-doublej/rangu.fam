'use client'

import React, { useEffect, useId, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { isNewYearLetterShown } from '@/lib/wiki/newYearLetter'

/**
 * 2027년 새해 편지 — 대문 맨 위의 펼침 카드.
 * 접힌 채로는 인사말과 첫 문단 앞부분만 보이고, 펼치면 편지 전체가 나온다.
 * 1월 31일(한국 시간)이 지나면 그려지지 않는다 — src/lib/wiki/newYearLetter.ts
 */

const GREETING = '안녕하세요. DoubleJ 대표 Gabriel Jung, 그리고 여러분께는 정재원으로 인사드립니다.'

const OPENING =
  '2025년 8월 26일, 설레는 마음과 막연한 두려움을 안고 DoubleJ를 설립한 지 어느덧 1년이 훌쩍 넘었습니다. 돌아보면 그동안 정말 수많은 도전이 있었고, 그만큼이나 뼈아픈 실패도 많이 겪었습니다. 밤을 지새우며 고민했던 날들도, 뜻대로 되지 않아 막막했던 순간들도 수없이 많았습니다.'

const LOOKING_BACK = [
  '그 치열했던 시간 속에서 ‘이랑’의 소중한 도움을 받아 ‘이랑위키’와 ‘랑구팸’이라는 서비스를 나란히 세상에 내놓을 수 있었습니다. 솔직히 고백하자면, 처음부터 모든 것이 순탄했던 것은 아닙니다. 서비스를 유지해 나가는 과정에서 현실적인 어려움과 재정적인 문제들도 다소 많이 찾아왔고, 중간에 잠시 흔들렸던 순간도 있었습니다.',
  '그럼에도 불구하고 이 자리를 지킬 수 있었던 이유는, 이곳을 잊지 않고 찾아와 이용해 주시는 여러분 덕분입니다. 정말 감사하다는 말씀 외에는 표현할 길이 없습니다. 특히 이랑위키를 처음 열었을 때만 해도 운영진들끼리만 조용히 문서를 채우고 가꾸는 공간이 될 줄 알았는데, 어느새 일반 사용자분들께서도 직접 찾아와 주시고 애정을 담아 사이트를 활발하게 이용해 주시는 모습을 보며 정말 크게 놀랐고 또 깊이 감동했습니다. 여러분의 발걸음이 DoubleJ에게는 가장 큰 원동력이 되었습니다.',
  '2026년 병오년 한 해를 각자의 자리에서 무사히 마무리하셨다면 정말 다행입니다. 혹시라도 뜻대로 풀리지 않았거나 유독 고단했던 시간이 있으셨다면, 다가온 새해에는 그 모든 어려움이 눈 녹듯 사라지고 술술 잘 풀리시길 진심으로 바랍니다.',
]

const NEW_YEAR_HEADING = '2027년 정미년의 새해가 밝았습니다.'

const NEW_YEAR = [
  '올해는 특히 우리 이랑위키를 가장 많이 찾아주시는 2005년생 닭띠 여러분에게 더욱 의미 있는 한 해가 될 것 같습니다. 정미년의 2005년생들은 남들의 속도에 억지로 맞추려고 애쓰기보다, 내가 진짜로 원하고 마음이 가는 단 한 가지에 묵묵히 집중할 때 그 노력이 가장 든든한 실력과 결과로 남는 해라고 합니다.',
  '스물셋이라는 나이가 주는 무게가 결코 가볍지 않을 것입니다. 주변과 비교하며 이것저것 고민도 많아지고, 괜히 조급해지는 날도 분명 찾아오겠지요. 하지만 남들과 조금 다르거나 늦어 보인다고 해서 불안해하지 않으셨으면 좋겠습니다. 여러분만의 속도로, 여러분만의 보폭으로 차근차근 걸어가신다면 결국엔 누구보다 멋지게 잘 해내실 거라고 믿습니다.',
  '저 역시 DoubleJ의 대표로서, 그리고 여러분과 같은 시대를 걸어가는 한 사람으로서 올해도 이 자리에서 묵묵히 서비스를 가꾸고 지켜나가겠습니다.',
  '올 한 해, 너무 무리하지 마시고 무엇보다 건강 잘 챙기시면서 마음에 품은 모든 일들이 이루어지길 바랍니다. 여러분의 2027년을 진심으로 응원합니다.',
]

const CLOSING = '새해 복 많이 받으세요.'

/** 편지 끝의 붉은 도장 */
function Seal() {
  return (
    <svg className="wiki-letter__seal" viewBox="0 0 48 48" aria-hidden="true">
      <rect x="2" y="2" width="44" height="44" rx="5" fill="none" stroke="currentColor" strokeWidth="2" />
      <rect x="6" y="6" width="36" height="36" rx="3" fill="currentColor" />
      <text x="24" y="32" textAnchor="middle" fontSize="21" fontWeight="800" fontFamily="Arial, Helvetica, sans-serif" letterSpacing="-1.5" fill="var(--letter-paper)">
        DJ
      </text>
    </svg>
  )
}

export function WikiNewYearLetter() {
  // 대문은 빌드할 때 미리 그려 두는 화면이라, 날짜는 브라우저에서 본다 (2월에 옛 빌드가 편지를 내보내지 않게)
  const [shown, setShown] = useState(false)
  const [open, setOpen] = useState(false)
  const card = useRef<HTMLElement>(null)
  const id = useId()

  useEffect(() => {
    setShown(isNewYearLetterShown(new Date()))
  }, [])

  if (!shown) return null

  const toggle = () => {
    // 긴 편지 끝에서 접으면 화면이 대문 한참 아래에 남는다 — 카드 머리가 화면 위로 지나가 있으면 그리로 돌아간다
    const top = card.current?.getBoundingClientRect().top ?? 0
    if (open && top < 0) card.current?.scrollIntoView({ block: 'start' })
    setOpen(!open)
  }

  return (
    <section ref={card} className={`wiki-panel wiki-letter${open ? ' is-open' : ''}`} aria-labelledby={`${id}-title`}>
      <header className="wiki-letter__head">
        <h2 id={`${id}-title`}>2027 새해 인사</h2>
        <span>DoubleJ 대표의 편지</span>
      </header>

      <div className="wiki-letter__body">
        <p>{GREETING}</p>
        <p className="wiki-letter__opening">{OPENING}</p>

        <div id={`${id}-rest`} className="wiki-letter__rest" aria-hidden={!open}>
          <div>
            {LOOKING_BACK.map((paragraph) => (
              <p key={paragraph.slice(0, 12)}>{paragraph}</p>
            ))}
            <h3>{NEW_YEAR_HEADING}</h3>
            {NEW_YEAR.map((paragraph) => (
              <p key={paragraph.slice(0, 12)}>{paragraph}</p>
            ))}
            <p className="wiki-letter__closing">{CLOSING}</p>
            <div className="wiki-letter__sign">
              <p>
                <small>DoubleJ 대표</small>
                Gabriel Jung (정재원) 올림.
              </p>
              <Seal />
            </div>
          </div>
        </div>
      </div>

      <button type="button" className="wiki-letter__toggle" aria-expanded={open} aria-controls={`${id}-rest`} onClick={toggle}>
        {open ? '편지 접기' : '편지 펼치기'}
        <ChevronDown aria-hidden="true" />
      </button>
    </section>
  )
}
