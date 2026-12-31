import { describe, expect, it } from 'vitest'
import {
  auditLinks,
  auditTables,
  collectFootnotes,
  countKeyword,
  countParagraphs,
  formatDuration,
  pageHeadings,
  readingTime,
  repeatedPhrases,
  sanitizeWikiText,
  splitSections,
  splitSentences,
  spacingVariants,
  staleTimeWords,
  topTerms,
} from './documentText'
import { prepareSource } from '@/lib/wiki/source'

describe('sanitizeWikiText', () => {
  it('keeps the shown text of links', () => {
    // 화면에 보이는 그대로 — 링크 뒤 조사는 띄우지 않는다 (한 어절)
    expect(sanitizeWikiText('[[서울|서울특별시]]은 수도다')).toBe('서울특별시은 수도다')
    expect(sanitizeWikiText('[[강한울]]의 문서')).toBe('강한울의 문서')
  })

  it('removes whole templates even with colored text inside', () => {
    const text = '{{인물정보상자\n|이름 = {{{#fff 흰}}}\n|직업=도적\n}}\n본문 시작'
    expect(sanitizeWikiText(text)).toBe('본문 시작')
  })

  it('keeps the words inside styled text', () => {
    expect(sanitizeWikiText('{{{#ff0000 빨강}}} {{{+1 큰}}} {{{배지 제56대}}}')).toBe('빨강 큰 제56대')
    expect(sanitizeWikiText('{{{-1 [[역대 감독|{{{#423f3f,#c0bdbd 전 세계 감독}}}]]}}}')).toBe('전 세계 감독')
  })

  it('drops files, categories, footnote marks and markup symbols', () => {
    expect(sanitizeWikiText("[[파일:a.png|width=30]] '''굵게''' **강조** [*1] ~~취소~~")).toBe('굵게 강조 취소')
    expect(sanitizeWikiText('[[분류:인물]]\n== 개요 ==\n* 항목')).toBe('개요 항목')
  })

  it('keeps markdown link text', () => {
    expect(sanitizeWikiText('[공식 홈](https://example.com) 참고')).toBe('공식 홈 참고')
  })

  it('keeps the rest of the document after an unclosed {{', () => {
    const text = '앞 문단 {{ 오타\n== 개요 ==\n긴 본문이다. {{틀|값}} 끝'
    expect(sanitizeWikiText(text)).toBe('앞 문단 오타 개요 긴 본문이다. 끝')
  })

  it('drops the attribute line of #!wiki boxes but keeps plain {{{text}}}', () => {
    expect(sanitizeWikiText('{{{#!wiki style="color:red; border:1px"\n안쪽 글}}}')).toBe('안쪽 글')
    expect(sanitizeWikiText('{{{그냥 글}}}')).toBe('그냥 글')
  })

  it('removes tags and table directives but keeps comparisons', () => {
    expect(sanitizeWikiText('3 < 5 이고 7 > 2')).toBe('3 < 5 이고 7 > 2')
    expect(sanitizeWikiText('체육부 <=> 생활체육부')).toBe('체육부 <=> 생활체육부')
    expect(sanitizeWikiText('||<-2><bgcolor=#fff> 합친 칸 ||\n||<|2><:> 세로 || 칸 ||')).toBe('합친 칸 세로 칸')
    expect(sanitizeWikiText('<span style="color:red">빨강</span>')).toBe('빨강')
  })

  it('moves footnote text out of the sentence, after the body', () => {
    expect(sanitizeWikiText('수도는 서울이다.[*] 2026년 기준\n다음 문장이다.', { keepLines: true })).toBe(
      '수도는 서울이다.\n다음 문장이다.\n2026년 기준'
    )
    expect(sanitizeWikiText('서울[* 대한민국의 수도]은 크다.')).toBe('서울은 크다. 대한민국의 수도')
  })
})

describe('readingTime', () => {
  it('never shows 60 seconds', () => {
    const result = readingTime(639, 320)
    expect(result).toEqual({ total: 120, minutes: 2, seconds: 0 })
    expect(formatDuration(result.total)).toBe('2분')
  })

  it('formats short and empty durations', () => {
    expect(formatDuration(0)).toBe('0초')
    expect(formatDuration(45)).toBe('45초')
    expect(formatDuration(75)).toBe('1분 15초')
  })
})

describe('collectFootnotes', () => {
  it('separates references, definitions and auto footnotes', () => {
    const text = '문장.[*1] 또 문장.[*2]\n자동 각주[*] 내용\n\n[*1] 첫 정의\n[*3] 안 쓰인 정의\n`[*9] 코드 안`'
    const result = collectFootnotes(text)
    expect([...result.numberedRefs].sort()).toEqual(['1', '2'])
    expect([...result.definitions].sort()).toEqual(['1', '3'])
    expect(result.autoRefs).toBe(1)
    expect(result.bareRefs).toBe(0)
  })

  it('reads numbered footnotes written in place the way the page shows them', () => {
    const result = collectFootnotes('|포지션 = **투수** [*1] 원하는 보직은 마무리 | 키 = 186cm [*2] 2025년 기준')
    expect([...result.numberedRefs].sort()).toEqual(['1', '2'])
    expect([...result.definitions].sort()).toEqual(['1', '2'])
  })

  it('counts bracket footnotes, line-start auto footnotes and bare [*]', () => {
    const result = collectFootnotes('가[* 괄호 각주] 나[*]\n[*] 줄 맨 앞 각주')
    expect(result.autoRefs).toBe(3)
    expect(result.bareRefs).toBe(1)
    expect(result.definitions.size).toBe(0)
  })
})

describe('auditLinks', () => {
  it('counts documents, files and categories separately and dedupes', () => {
    const text = '[[강한울]] [[강한울|한울]] [[이승찬#생애]] [[파일:a.png]] [[분류:인물]]\nhttps://a.example.com:8080/~me 와 https://a.example.com:8080/~me'
    expect(auditLinks(text)).toEqual({
      internal: 3,
      uniqueInternal: 2,
      categories: 1,
      files: 1,
      external: 2,
      uniqueExternal: 1,
    })
  })
})

describe('splitSections', () => {
  it('splits by headings and skips code blocks', () => {
    const sections = splitSections('머리말\n== 개요 ==\n본문\n```\n== 코드 ==\n```\n== 여담 ==')
    expect(sections.map((section) => section.title)).toEqual(['개요', '여담'])
    expect(sections[1].body).toBe('')
  })
})

describe('splitSentences', () => {
  it('splits on punctuation and line breaks', () => {
    expect(splitSentences('마술을 시작했다. 그리고 버스킹을 했습니다\n지금은 대회를 준비한다')).toEqual([
      '마술을 시작했다.',
      '그리고 버스킹을 했습니다',
      '지금은 대회를 준비한다',
    ])
  })

  it('does not cut after words that merely end in 다/요/음', () => {
    expect(splitSentences('바다 위에 떠 있는 배를 보았다. 다음 날 아침이 밝았다.')).toEqual([
      '바다 위에 떠 있는 배를 보았다.',
      '다음 날 아침이 밝았다.',
    ])
  })

  it('splits after a closing quote', () => {
    expect(splitSentences('"그만하자." 그가 말했다. 모두 동의했다.')).toEqual(['"그만하자."', '그가 말했다.', '모두 동의했다.'])
  })
})

describe('auditTables', () => {
  it('finds rows with a different number of cells and empty cells', () => {
    const text = '본문\n|| 이름 || 나이 ||\n|| 강한울 || 20 ||\n|| 이승찬 ||\n\n|| 하나 ||  ||'
    expect(auditTables(text)).toEqual([
      { startLine: 2, rows: 3, widths: [2, 2, 1], emptyCells: 0, uneven: true },
      { startLine: 6, rows: 1, widths: [2], emptyCells: 1, uneven: false },
    ])
  })

  it('counts merged cells as the cells they cover', () => {
    const text = '||<-2> 제목 ||\n||<|2> 세로 || 가 ||\n|| 나 ||'
    expect(auditTables(text)[0]).toMatchObject({ widths: [2, 2, 2], uneven: false })
  })

  it('reads the Korean merge directives too', () => {
    const text = '|| 요일 || 오전 || 오후 ||\n||<세로:2><가운데> 월 || 회의 || 연습 ||\n|| 정리 || 휴식 ||\n||<가로:3> 쉼 ||'
    expect(auditTables(text)[0]).toMatchObject({ widths: [3, 3, 3, 3], uneven: false })
  })

  it('skips tables inside code blocks', () => {
    expect(auditTables('```\n|| a || b ||\n```')).toEqual([])
  })
})

describe('topTerms', () => {
  it('counts words without their particles and skips filler words', () => {
    const plain = '강한울은 투수다. 강한울이 던졌다. 강한울의 공은 빠르다. 그리고 투수가 바뀌었다. 투수를 바꿨다. 2025 2025 2025'
    expect(topTerms(plain, 2)).toEqual([
      { term: '강한울', count: 3 },
      { term: '투수', count: 2 },
    ])
  })
})

describe('repeatedPhrases', () => {
  it('finds passages copied twice', () => {
    const passage = '이 문단은 실수로 두 번 붙여 넣은 아주 긴 설명 문장입니다'
    const plain = `처음에는 ${passage} 중간에 ${passage}`
    const result = repeatedPhrases(plain)
    expect(result.passages.map((item) => item.count)).toEqual([2])
    expect(result.passages[0].phrase.startsWith('이 문단은 실수로')).toBe(true)
    expect(result.truncated).toBe(false)
  })

  it('does not list the shifted copies of the same run', () => {
    const plain = Array.from({ length: 3 }, () => '오늘도 즐거운 하루를 보냈다').join(' 그리고 ')
    const result = repeatedPhrases(plain)
    expect(result.phrases).toHaveLength(1)
    expect(result.phrases[0].count).toBe(3)
  })
})

describe('stage-1 syntax in document text', () => {
  it('leaves out comment lines, the TOC and footnote macros', () => {
    expect(sanitizeWikiText('본문이다.\n// 메모라서 세지 않는다\n[[목차:접기]]\n[[각주]]\n끝')).toBe('본문이다. 끝')
  })

  it('counts escaped syntax as plain text', () => {
    expect(sanitizeWikiText('\\[[문서]] 는 링크가 아니다')).toBe('[[문서]] 는 링크가 아니다')
    expect(auditLinks('\\[[문서]] [[진짜]] [[각주]] [[분류:인물]]')).toMatchObject({ internal: 1, categories: 1 })
  })
})

describe('reading the page the way the renderer draws it', () => {
  it('does not count a heading written inside a callout as a section', () => {
    const sections = splitSections('== 개요 ==\n본문\n:::info\n== 알림 속 글 ==\n:::\n== 여담 ==')
    expect(sections.map((section) => section.title)).toEqual(['개요', '여담'])
  })

  it('counts sections inside a fold box, in page order', () => {
    expect(splitSections('== 가 ==\n>>> 펼치기\n=== 나 ===\n안쪽 글\n<<<\n== 다 ==').map((section) => section.title)).toEqual(['가', '나', '다'])
  })

  it('keeps the original line numbers for tables inside a fold box', () => {
    expect(auditTables('글\n>>> 펼치기\n|| a || b ||\n|| c ||\n<<<').map((table) => [table.startLine, table.uneven])).toEqual([[3, true]])
  })

  it('reads table cells and callouts as text, but not infobox fields', () => {
    expect(sanitizeWikiText('{{인물정보상자\n|이름 = 강한울\n}}\n|| 칸 글 ||\n:::info 알림 글 :::')).toBe('칸 글 알림 글')
  })
})

describe('weekly briefing 2026-12-21', () => {
  it('counts words that only look like they end in a particle', () => {
    expect(topTerms('회의 회의 회의 회의가')).toEqual([{ term: '회의', count: 4 }])
    expect(topTerms('제도 국가 국가 국가로서').map((item) => item.term)).toEqual(['국가', '제도'])
  })

  it('joins a word with its inflected forms when the page shows it is a whole word', () => {
    expect(topTerms('고양이 고양이는 고양이가')).toEqual([{ term: '고양이', count: 3 }])
    expect(topTerms('학교에 학교에는 학교에서도 학교')).toEqual([{ term: '학교', count: 4 }])
  })

  it('still leaves out one-letter pronouns and bound nouns', () => {
    expect(topTerms('나는 내가 그가 것도 때는 수가 등을')).toEqual([])
  })

  it('knows sections that hold only pictures, code, boxes or videos', () => {
    const only = (body: string) => splitSections(`== 가 ==\n${body}`)[0].hasMedia
    expect(only('[[파일:/a.png]]')).toBe(true)
    expect(only('```\ncode\n```')).toBe(true)
    expect(only('{{인물정보상자\n|이름 = 가\n}}')).toBe(true)
    expect(only('[[파일:/a.png]] [[파일:/b.png]]')).toBe(true)
    expect(only("'''[유튜브:abc]'''")).toBe(true)
    expect(only('{{틀}}')).toBe(true)
    expect(only('[[각주]]')).toBe(true)
    expect(only('>>> 펼치기\n[[파일:/a.png]]\n<<<')).toBe(true)
    expect(only('')).toBe(false)
    expect(only('[[분류:인물]]\n----')).toBe(false)
  })

  it('sorts links by what they really point to', () => {
    expect(auditLinks('[[https://example.com|글]] [[#개요]] [[:분류:인물]] [[분류:인물]] [[서울#역사]]')).toEqual({
      internal: 1, uniqueInternal: 1, categories: 1, files: 0, external: 1, uniqueExternal: 1,
    })
  })

  it('counts a link in a footnote once', () => {
    expect(auditLinks('본문[*1]\n[*1] [[서울]] 참고').internal).toBe(1)
    expect(auditLinks('본문[*1] [[서울]] 참고').internal).toBe(1)
  })

  it('reads tables the way the page draws them', () => {
    const commented = '// 머리 메모\n|| a || b ||\n// 메모\n|| a || b || c ||'
    expect(auditTables(commented)).toMatchObject([{ startLine: 2, rows: 2, widths: [2, 3], uneven: true }])
    expect(auditTables('글\n\n| a | b |\n|---|---|\n| 1 |  |\n| 1 |')).toMatchObject([
      { startLine: 3, rows: 3, widths: [2, 2, 1], emptyCells: 1, uneven: true },
    ])
    // 코드 안의 // 줄은 지워지지 않으므로 줄 번호가 밀리지 않는다
    expect(auditTables('```\n// 코드\n```\n// 메모\n|| a ||')[0].startLine).toBe(5)
    // 이스케이프한 | 는 칸을 나누지 않는다
    expect(auditTables('|| a \\|| b ||')[0].widths).toEqual([1])
  })

  it('finds tables inside a banner box with their real line numbers', () => {
    const banner = '글\n{{배너상자\n|제목 = 가\n|본문 =\n|| a ||\n|아래 = 나\n// 메모\n|| b || c ||\n}}'
    expect(auditTables(banner)).toMatchObject([{ startLine: 5, rows: 2, widths: [1, 2] }])
  })

  it('reports a copied paragraph once, in full', () => {
    const passage = Array.from({ length: 43 }, (_, i) => `낱말${i}번`).join(' ')
    expect(repeatedPhrases(`시작 ${passage} 사이 ${passage} 끝`).passages).toEqual([{ phrase: passage, count: 2 }])
    expect(repeatedPhrases(`${passage} ${passage}`).passages).toEqual([{ phrase: passage, count: 2 }])
  })

  it('does not cut sentences inside dates', () => {
    expect(splitSentences('그는 2026. 11. 24. 서울에서 태어났다. 이후 부산으로 갔다.')).toEqual([
      '그는 2026. 11. 24. 서울에서 태어났다.', '이후 부산으로 갔다.',
    ])
    expect(splitSentences('기준 연도는 2026. 다음 해에는 바뀐다.')).toHaveLength(2)
  })
})

describe('weekly briefing 2027-01-01', () => {
  it('counts links to pages whose name only starts with 목차 or 각주', () => {
    const text = '[[목차 정리]] [[목차학]] [[각주 쓰는 법]] [[역사]] 글 [[목차]] 글 [[목차:접기]] 글 [[각주]] 글'
    expect(auditLinks(text).internal).toBe(4)
  })

  it('leaves out time words that come with a date, in any date form', () => {
    for (const dated of [
      '2026년 12월 기준 현재 3승이다',
      '2026.12. 현재 3승',
      '(2026-12 현재)',
      '2026. 12. 21. 현재 3승',
      '2026년 말 현재 3승',
      '2026년 12월 21일 기준으로 현재 3승',
    ]) {
      expect(staleTimeWords(dated), dated).toEqual([])
    }
    // 날짜 없이 "기준" 만 있으면 여전히 흐린 표현이다
    expect(staleTimeWords('우리 기준 현재 3승, 2026년에 데뷔했고 최근 복귀')).toEqual(['현재', '최근'])
  })

  it('keeps short sentences that end in punctuation, but not loose table cells', () => {
    expect(splitSentences('끝! 좋다. 그리고 긴 문장이 이어진다.\n이름\n강한울')).toEqual(['끝!', '좋다.', '그리고 긴 문장이 이어진다.'])
  })

  it('keeps dots and hyphens inside Latin words', () => {
    expect(topTerms('Next.js는 좋다. Next.js를 쓴다. e-mail, e-mail.', 2)).toEqual([
      { term: 'e-mail', count: 2 },
      { term: 'next.js', count: 2 },
    ])
  })

  it('counts a keyword as a word, particles allowed, apart from longer words', () => {
    expect(countKeyword('역사는 길다. 역사학과 건물과 역사관.', '역사')).toEqual({ words: 1, substrings: 3, span: 1 })
    expect(countKeyword('한국 역사를 배운다. 한국  역사의 흐름', '한국  역사')).toEqual({ words: 2, substrings: 2, span: 2 })
    expect(countKeyword('React는 빠르다. reactive 와 다르다.', 'react')).toEqual({ words: 1, substrings: 2, span: 1 })
    expect(countKeyword('C++ 와 (C++)', 'C++').words).toBe(2)
  })

  it('counts paragraphs the way the page shows them', () => {
    expect(countParagraphs('== 제목 ==\n\n```\n코드\n\n코드\n```\n\n|| 표 || 칸 ||')).toBe(0)
    expect(countParagraphs('첫 문단이다.[*1]\n\n둘째 문단이다.\n\n- 목록 하나\n- 목록 둘\n\n[*1] 각주 내용')).toBe(3)
  })

  it('reads CRLF documents like LF ones', () => {
    const crlf = '== 개요 ==\r\n첫 문단이다.\r\n\r\n둘째 문단이다.\r\n== 기록 ==\r\n3승'
    expect(prepareSource(crlf)).not.toContain('\r')
    expect(countParagraphs(crlf)).toBe(3)
    expect(splitSections(crlf)).toEqual(splitSections(crlf.replace(/\r\n/g, '\n')))
  })

  it('finds words written both joined and apart', () => {
    expect(spacingVariants('이랑위키는 위키다. 이랑 위키를 쓴다. 이랑 위키의 문서. 랑구팸과 랑구 팸.')).toEqual([
      { joined: '이랑위키', joinedCount: 1, split: '이랑 위키', splitCount: 2 },
      { joined: '랑구팸', joinedCount: 1, split: '랑구 팸', splitCount: 1 },
    ])
    expect(spacingVariants('이랑위키만 쓴다. 이랑 문서도 있다.')).toEqual([])
  })

  it('gives each heading the id it has on the page once templates are filled in', () => {
    const raw = '== 개요 ==\n{{기록틀}}\n== 기록 ==\n글 {{한줄틀}} 글'
    const templates = { 기록틀: '== 기록 ==\n틀이 넣은 글\n=== 세부 ===', 한줄틀: '== 제목 아님 ==' }
    const page = pageHeadings(raw, templates)
    // 원문의 "기록" 은 틀이 넣은 "기록" 뒤에 오므로 화면에서는 기록-2 다
    expect(page.own.map((heading) => [heading.title, heading.anchor])).toEqual([['개요', '개요'], ['기록', '기록-2']])
    expect(page.anchors).toEqual(['개요', '기록', '세부', '기록-2'])
    // 틀이 없으면 원문 그대로
    expect(pageHeadings(raw, null).own.map((heading) => heading.anchor)).toEqual(['개요', '기록'])
  })
})
