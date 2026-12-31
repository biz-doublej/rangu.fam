import { describe, expect, it } from 'vitest'
import { documentHeadings } from '@/lib/wiki/parser/document'
import { FUNCTION_DEFINITIONS, sanitizeWikiText } from './DocumentFunctions'

function run(id: string, rawContent: string, input?: string) {
  const definition = FUNCTION_DEFINITIONS.find((item) => item.id === id)!
  const plainText = sanitizeWikiText(rawContent)
  return definition.run(
    { rawContent, plainText, headings: documentHeadings(rawContent), wordCount: plainText.split(/\s+/).filter(Boolean).length, title: '강한울' },
    input
  )
}

describe('document functions', () => {
  it('all survive an empty document', () => {
    for (const { id } of FUNCTION_DEFINITIONS) expect(run(id, '').summary, id).toBeTruthy()
  })

  it('section-balance flags empty sections, not picture-only ones', () => {
    const result = run('section-balance', '== 글 ==\n본문이다\n== 글 둘 ==\n본문이다\n== 그림 ==\n[[파일:/a.png]]\n== 각주 ==\n[[각주]]\n== 빈 곳 ==')
    expect(result.matches).toEqual([{ label: '빈 곳 · 비어 있음', anchor: '빈-곳' }])
    expect(result.metrics?.find((item) => item.label === '빈 섹션')?.value).toBe('1')
  })

  it('long-sentences measures the average without spaces, like the limit', () => {
    expect(run('long-sentences', '가 나 다 라 마 바').summary).toContain('평균 6자')
  })

  it('repeated-phrases shows a copied paragraph as one line with its length', () => {
    const passage = Array.from({ length: 40 }, (_, i) => `낱말${i}번`).join(' ')
    const result = run('repeated-phrases', `${passage}\n\n사이\n\n${passage}`)
    expect(result.matches).toHaveLength(1)
    expect(result.matches?.[0].label).toContain('(40어절) · 2번')
  })

  it('section-links finds links to missing headings', () => {
    const doc = '== 개요 ==\n[[#개요]] [[#없는 곳]] [[강한울#생애]] [[다른 문서#생애]] [[https://example.com/#a]]'
    const result = run('section-links', doc)
    expect(result.summary).toContain('3개 중 2개')
    expect(result.matches).toEqual([{ label: '[[#없는 곳]]' }, { label: '[[강한울#생애]]' }])
  })

  it('heading-outline finds skipped levels and repeated titles', () => {
    const result = run('heading-outline', '== 개요 ==\n==== 깊은 곳 ====\n== 개요 ==')
    expect(result.matches?.map((item) => item.anchor)).toEqual(['깊은-곳', '개요-2'])
    expect(result.matches?.[0].label).toMatch(/단계 건너뜀/)
  })

  it('stale-time finds vague dates by section, the intro included', () => {
    const doc = '최근에 데뷔했다.\n== 활동 ==\n현재는 쉬고 있다. 현재 복귀 준비 중.\n== 문법 ==\n현재진행형과 현재가치\n== 기록 ==\n2026년 11월 현재 3승이다.'
    expect(run('stale-time', doc).matches).toEqual([
      { label: '도입부 · 최근 (1회)', anchor: undefined },
      { label: '활동 · 현재 (2회)', anchor: '활동' },
    ])
  })

  it('section-balance finds one long section among a few short ones', () => {
    const doc = `== 하나 ==\n짧은 글\n== 둘 ==\n짧은 글\n== 셋 ==\n${'가'.repeat(400)}`
    expect(run('section-balance', doc).matches).toEqual([{ label: '셋 · 400자', anchor: '셋' }])
  })

  it('section-balance does not call a section long when all are about as long', () => {
    const doc = ['하나', '둘', '셋'].map((title, index) => `== ${title} ==\n${'가'.repeat(400 + index * 100)}`).join('\n')
    expect(run('section-balance', doc).matches).toEqual([])
  })

  it('keyword-density counts whole words and says how many sit inside longer words', () => {
    const result = run('keyword-density', '역사는 길다. 역사학과 건물과 역사관.', '역사')
    expect(result.summary).toContain('1회')
    expect(result.metrics).toEqual([
      { label: '낱말로 쓴 횟수', value: '1회' },
      { label: '글자 일치 (다른 낱말 속 포함)', value: '3회' },
      { label: '밀도', value: '20.00%' },
      { label: '전체 어절', value: '5' },
    ])
  })

  it('keyword-density counts every word of a phrase toward the density', () => {
    const result = run('keyword-density', '한국 역사를 배운다. 한국 역사의 큰 흐름을 본다.', '한국 역사')
    expect(result.metrics?.find((item) => item.label === '밀도')?.value).toBe('50.00%')
  })

  it('word-count counts paragraphs, not blank lines', () => {
    const paragraphs = (doc: string) => run('word-count', doc).metrics?.find((item) => item.label === '문단 수')?.value
    expect(paragraphs('== 제목 ==\n\n```\n코드\n\n코드\n```')).toBe('0')
    expect(paragraphs('첫 문단이다.\r\n\r\n둘째 문단이다.')).toBe('2')
  })

  it('heading-outline says when the first heading starts too deep', () => {
    const result = run('heading-outline', '=== 깊게 시작 ===\n== 개요 ==')
    expect(result.matches).toEqual([{ label: '깊게 시작 · 첫 제목이 3단계 (이 문서의 가장 큰 제목은 2단계)', anchor: '깊게-시작' }])
    expect(run('heading-outline', '=== 하나 ===\n=== 둘 ===').matches).toEqual([])
  })

  it('long-sentences never cuts an emoji in half', () => {
    const label = run('long-sentences', `${'가'.repeat(59)}${'😀'.repeat(30)}.`).matches?.[0].label ?? ''
    expect(label).toBe(`${'가'.repeat(59)}😀…`)
  })

  it('section-links knows the headings a template adds', () => {
    const rawContent = '== 개요 ==\n[[#세부]] [[#없는 곳]]'
    const definition = FUNCTION_DEFINITIONS.find((item) => item.id === 'section-links')!
    const result = definition.run({
      rawContent, plainText: '', headings: documentHeadings(rawContent), anchors: ['개요', '세부'], wordCount: 0, title: '강한울',
    })
    expect(result.matches).toEqual([{ label: '[[#없는 곳]]' }])
  })

  it('text-search shows the sentences with the word and the section to jump to', () => {
    const doc = '도입부에서 창단을 말한다.\n== 역사 ==\n2020년에 창단했다. 다른 문장이다.\n== 기록 ==\n없음'
    expect(run('text-search', doc, '창단').matches).toEqual([
      { label: '도입부 · 도입부에서 창단을 말한다.', anchor: undefined },
      { label: '역사 · 2020년에 창단했다.', anchor: '역사' },
    ])
    expect(run('text-search', doc, '없는말').summary).toContain('없습니다')
  })

  it('text-search shortens a long sentence around the word', () => {
    const doc = `== 역사 ==\n${'앞'.repeat(40)} 창단 ${'뒤'.repeat(60)}.`
    const label = run('text-search', doc, '창단').matches?.[0].label ?? ''
    expect(label.startsWith('역사 · …')).toBe(true)
    expect(label.endsWith('…')).toBe(true)
    expect(label).toContain('창단')
    expect(label.length).toBeLessThan(80)
  })

  it('needs-citation finds sections with figures and no footnote', () => {
    const doc = '== 기록 ==\n2024년에 3위를 했다. 즐거운 해였다.\n== 수상 ==\n관중은 5만 명이었다.[* 구단 발표]\n== 소개 ==\n즐거운 팀이다.'
    expect(run('needs-citation', doc).matches).toEqual([{ label: '기록 · 수치·날짜 문장 1개, 각주 없음', anchor: '기록' }])
  })

  it('spacing-variants lists words written both joined and apart', () => {
    expect(run('spacing-variants', '이랑위키는 위키다. 이랑 위키를 쓴다.').matches).toEqual([{ label: '"이랑위키" 1회 ↔ "이랑 위키" 1회' }])
  })
})
