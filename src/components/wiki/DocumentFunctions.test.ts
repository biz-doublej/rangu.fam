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
})
