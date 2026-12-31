/**
 * 문서 함수가 쓰는 본문 분석 도우미. 화면과 상관없는 순수 함수라 따로 두고 테스트한다.
 * 본문은 렌더러와 같은 블록 AST(src/lib/wiki/parser)로 읽는다 — 화면에서 제목인 것만 제목, 표인 것만 표.
 */
import { parseCellDirectives } from '@/lib/tableColors'
import { prepareFootnotes } from '@/lib/wiki/footnotes'
import { isWikiFeatureLink, resolveWikiLink } from '@/lib/wiki/links'
import { prepareSource, prepareSourceLines, stripEscapeJoiners } from '@/lib/wiki/source'
import { isMarkdownSeparatorRow, nestedBody, parseBlocks, parseMarkdownTableRow, type Block } from '@/lib/wiki/parser/blocks'
import {
  blockSources,
  blockText,
  documentHeadings,
  documentLinks,
  parseDocument,
  walkBlocks,
  type DocumentHeading,
} from '@/lib/wiki/parser/document'
import { inlineText, parseInline, type Inline } from '@/lib/wiki/parser/inline'
import { expandTemplateParts } from '@/lib/wiki/templates'
import { parseHeadingLine } from '@/lib/wikiHeadings'

/** HTML 태그와 표 칸 지시자만 지운다 — `3 < 5 이고 7 > 2`, `<=>` 같은 본문은 남긴다 */
const TAGS = /<\/?[a-zA-Z][^<>\n]{0,120}>|<(?:[-|^v]*\d+|[:()]|#[^<>\s]{1,30})>/g

/** 글로 세지 않는 블록 — 정보상자·탭·분류 줄·카드·코드·그림·목차 같은 기능 */
const NOT_PROSE: Block['type'][] = [
  'person-infobox', 'group-infobox', 'inline-infobox', 'tabs', 'category-line', 'card-grid',
  'code', 'image', 'file', 'toc', 'footnotes', 'clearfix', 'role', 'rule',
]

/** 글자는 없어도 화면에 무언가 보이는 블록 — 이것만 있는 섹션은 빈 섹션이 아니다 */
const MEDIA: Block['type'][] = [
  'banner', 'person-infobox', 'group-infobox', 'inline-infobox', 'tabs', 'card-grid', 'code', 'image', 'file', 'toc', 'footnotes',
]

/** 문장 속 그림·아이콘·동영상·틀 부르기 */
const hasInlineMedia = (nodes: Inline[]): boolean =>
  nodes.some(
    (node) =>
      node.type === 'image' || node.type === 'macro' || node.type === 'icon' || ('children' in node && hasInlineMedia(node.children))
  )

const showsMedia = (block: Block): boolean =>
  MEDIA.includes(block.type) || blockSources(block).text.some((source) => hasInlineMedia(parseInline(source)))

/**
 * 위키 문법을 걷어내고 읽히는 글자만 남긴다 (단어·글자 수, 키워드 밀도용).
 * - 렌더러와 같은 블록 AST 를 걸어 문단·제목·목록·인용·표 칸·알림 상자·접기 안까지 글자만 꺼낸다
 * - `[[문서|보일 글자]]` → 보일 글자, 그림·분류·각주 표시·틀 부르기는 뺀다
 * - 각주 내용은 렌더러와 같은 규칙으로 본문에서 떼어 맨 뒤에 따로 붙인다 (문장에 섞이지 않게)
 *
 * keepLines — 줄바꿈을 남긴다 (문장 나누기용). 기본은 공백 하나로 모두 합친다.
 */
export function sanitizeWikiText(value: string, options: { keepLines?: boolean } = {}): string {
  if (!value) return ''
  const parsed = parseDocument(value)
  const pieces: string[] = []
  walkBlocks(parsed.blocks, (block) => {
    if (NOT_PROSE.includes(block.type)) return
    const text = blockText(block)
    if (text.trim()) pieces.push(text)
  })
  // 그 자리에 적은 각주 내용 (따로 적은 줄은 이미 위에서 셌다)
  const notes = parsed.footnotes
  for (const note of [
    ...notes.inline,
    ...Object.entries(notes.definitions)
      .filter(([key]) => !notes.definedOnOwnLine.has(key))
      .map(([, body]) => body),
  ]) {
    pieces.push(inlineText(parseInline(note)))
  }

  const cleaned = stripEscapeJoiners(pieces.join('\n'))
    .replace(TAGS, ' ')
    // 짝이 맞지 않아 글자로 남은 문법 기호
    .replace(/\{\{\{|\}\}\}|\{\{|\}\}/g, ' ')
    .replace(/'''|''|\*\*|~~|__|\^\^|,,/g, '')
    .replace(/\|/g, ' ')

  if (options.keepLines) {
    return cleaned
      .split('\n')
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .join('\n')
  }
  return cleaned.replace(/\s+/g, ' ').trim()
}

/**
 * 문단 수 — 화면에 글로 보이는 문단·목록·인용 덩어리 (접기·상자 안 포함).
 * 제목 줄, 코드 블록 안의 빈 줄, 표, 각주 내용 줄은 문단이 아니다
 * (예전에는 원문의 빈 줄로 나눠서 글이 한 줄도 없는 문서도 4문단으로 나왔다).
 */
export function countParagraphs(raw: string): number {
  let count = 0
  walkBlocks(parseDocument(raw || '').blocks, (block) => {
    if ((block.type === 'paragraph' || block.type === 'list' || block.type === 'quote') && blockText(block).trim()) count++
  })
  return count
}

/** 읽기 시간 — 초를 먼저 구해서 "1분 60초" 같은 반올림 오류가 없게 한다. */
export function readingTime(units: number, perMinute: number): { total: number; minutes: number; seconds: number } {
  const total = Math.round((units / perMinute) * 60)
  return { total, minutes: Math.floor(total / 60), seconds: total % 60 }
}

export function formatDuration(totalSeconds: number): string {
  if (totalSeconds <= 0) return '0초'
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  if (minutes === 0) return `${seconds}초`
  return seconds === 0 ? `${minutes}분` : `${minutes}분 ${seconds}초`
}

/**
 * 문서 안 문단 제목과 그 아래 본문을 순서대로 나눈다 — 렌더러가 제목으로 그리는 것만 (접기·상자 안 포함, 목차와 같은 순서).
 * 각주 내용 줄(`[*1] 내용`)은 본문이 아니라 각주 목록에 나오므로 뺀다.
 * hasChildren — 바로 다음 제목이 더 깊은 단계라서 하위 문단을 품은 제목인지.
 * hasMedia — 글자 수로는 안 잡히는 그림·코드·정보상자·동영상·틀이 있는지.
 */
export function splitSections(
  raw: string
): Array<{ title: string; level: number; body: string; hasChildren: boolean; hasMedia: boolean }> {
  const sections: Array<{ title: string; level: number; body: string[]; hasMedia: boolean }> = []
  const collect = (text: string) => {
    const lines = text.split('\n')
    for (const block of parseBlocks(text)) {
      if (block.type === 'heading') {
        sections.push({ title: block.title, level: block.level, body: [], hasMedia: false })
        continue
      }
      if (block.type === 'footnote-def') continue
      if (sections.length && showsMedia(block)) sections[sections.length - 1].hasMedia = true
      const body = nestedBody(block)
      if (body !== null) {
        if (block.type === 'details' && sections.length) sections[sections.length - 1].body.push(block.summary)
        collect(body)
        continue
      }
      if (sections.length) sections[sections.length - 1].body.push(lines.slice(block.start, block.end + 1).join('\n'))
    }
  }
  collect(prepareSource(raw || ''))
  return sections.map((section, index) => ({
    title: section.title,
    level: section.level,
    body: section.body.join('\n'),
    hasChildren: (sections[index + 1]?.level ?? 0) > section.level,
    hasMedia: section.hasMedia,
  }))
}

/**
 * 각주 참조와 내용을 렌더러와 같은 규칙(src/lib/wiki/footnotes.ts)으로 센다.
 * - numberedRefs: 본문에 나온 번호 (`[*1] 내용` 처럼 그 자리에 쓴 것도 포함)
 * - definitions: 내용이 있는 번호
 * - autoRefs: 번호 없는 각주 (`[*] 내용`, `[* 내용]`, 내용 없는 `[*]`)
 * - bareRefs: 그중 내용 없이 쓴 `[*]`
 */
export function collectFootnotes(raw: string): {
  numberedRefs: Set<string>
  definitions: Set<string>
  autoRefs: number
  bareRefs: number
} {
  const notes = prepareFootnotes(prepareSource(raw))
  return {
    numberedRefs: notes.numberedRefs,
    definitions: new Set(Object.keys(notes.definitions)),
    autoRefs: notes.inline.length + notes.bareRefs,
    bareRefs: notes.bareRefs,
  }
}

/**
 * 링크를 종류별로 센다 (분류·파일은 문서 링크와 따로, 같은 대상은 한 번만).
 * 코드 안, 이 문서 안 문단으로 가는 `[[#문단]]`, 분류에 넣지 않는 `[[:분류:X]]` 는 세지 않는다.
 */
export function auditLinks(raw: string): {
  internal: number
  uniqueInternal: number
  categories: number
  files: number
  external: number
  uniqueExternal: number
} {
  const targets: string[] = []
  const urls: string[] = []
  let categories = 0
  let files = 0
  for (const link of documentLinks(raw || '')) {
    if (link.type === 'file') {
      files++
      continue
    }
    if (link.type === 'external') {
      urls.push(link.url)
      continue
    }
    const target = link.target
    // [[목차]], [[인포박스: …]] 같은 위키 기능은 링크가 아니다
    if (isWikiFeatureLink(target)) continue
    const to = resolveWikiLink(target)
    if (to.kind === 'external') {
      urls.push(to.url)
      continue
    }
    if (to.kind === 'section' || /^:(분류|category):/i.test(target)) continue
    if (to.kind === 'category') categories++
    else if (/^:?(파일|file):/i.test(target)) files++
    else targets.push(target.split('#')[0].trim())
  }
  return {
    internal: targets.length,
    uniqueInternal: new Set(targets).size,
    categories,
    files,
    external: urls.length,
    uniqueExternal: new Set(urls).size,
  }
}

/**
 * 문장을 나눈다 — 문장 부호(따옴표·괄호가 뒤따라도) 뒤, 그리고 줄이 바뀌는 곳.
 * 목록·표·제목처럼 마침표 없이 끝나는 줄은 줄바꿈으로 나뉘므로
 * sanitizeWikiText(raw, { keepLines: true }) 결과를 넣는다.
 * `2026. 11. 24. 서울에서` 같은 날짜 안에서는 나누지 않는다.
 * (예전처럼 "다/요/음" 으로 끝나는 어절마다 자르면 "바다 위에…" 의 "바다" 에서 잘렸다)
 */
// 연·월 뒤(숫자가 이어질 때)와 연월일 뒤의 마침표는 문장 끝이 아니다
const SENTENCE_BREAK =
  /(?<=[.!?。…]["'”’)\]]?)(?<!\d{4}\.(?:[ \t]?\d{1,2}\.)?(?=[ \t]+\d))(?<!\d{4}\.[ \t]?\d{1,2}\.[ \t]?\d{1,2}\.)[ \t]+|\n+/

// 문장 부호로 끝난 것 — 닫는 따옴표·괄호가 뒤따라도
const ENDS_LIKE_A_SENTENCE = /[.!?。…]["'”’)\]]?$/

/**
 * 짧은 조각은 문장으로 세지 않는다 — 표 칸("이름", "3승")이 문장 수를 부풀리지 않게.
 * 다만 "끝!", "좋다." 처럼 문장 부호로 끝난 것은 짧아도 문장이다
 * (예전에는 다섯 자 이하를 모두 버려서 긴 문장 비율과 평균이 부풀었다).
 */
export function splitSentences(text: string): string[] {
  return (text || '')
    .split(SENTENCE_BREAK)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 5 || (sentence.replace(/\s/g, '').length >= 2 && ENDS_LIKE_A_SENTENCE.test(sentence)))
}

/* ── 표 점검 ─────────────────────────────────────────── */

export interface TableAudit {
  /** 표가 시작하는 원문 줄 번호 (1부터) */
  startLine: number
  rows: number
  /** 줄마다의 칸 수 — 합친 칸(<-2>, <|2>)을 펼쳐서 센다 */
  widths: number[]
  emptyCells: number
  /** 줄마다 칸 수가 다르다 */
  uneven: boolean
}

/**
 * 표(`||` 표와 markdown 표)마다 줄별 칸 수와 빈 칸을 센다. 접기·상자·배너상자 안의 표도 센다.
 * 렌더러처럼 먼저 다듬으므로 표 중간의 `// 메모` 줄은 표를 끊지 않는다. 줄 번호는 원문 기준.
 * 가로 합치기 `<-2>` 는 2칸, 세로 합치기 `<|2>` `<^|2>` `<v|2>` 는 아래 줄에도 그 칸이 있는 것으로 센다.
 */
export function auditTables(raw: string): TableAudit[] {
  const tables: TableAudit[] = []
  const measure = (rows: string[][], startLine: number) => {
    const table: TableAudit = { startLine, rows: 0, widths: [], emptyCells: 0, uneven: false }
    let spans: Array<{ rows: number; width: number }> = []
    for (const row of rows) {
      const carried = spans.reduce((sum, span) => sum + span.width, 0)
      spans = spans.map((span) => ({ ...span, rows: span.rows - 1 })).filter((span) => span.rows > 0)
      let width = carried
      for (const cell of row) {
        // 렌더러와 같은 지시자 읽기 — `<-2>` `<|2>` 와 한글 `<가로:2>` `<세로:2>` 모두
        const directives = parseCellDirectives(cell.trim())
        const colspan = directives.colSpan || 1
        const rowspan = directives.rowSpan || 1
        width += colspan
        if (rowspan > 1) spans.push({ rows: rowspan - 1, width: colspan })
        if (!directives.content.replace(/<[^<>]*>/g, '').trim()) table.emptyCells++
      }
      table.rows++
      table.widths.push(width)
    }
    table.uneven = new Set(table.widths).size > 1
    tables.push(table)
  }
  const visit = (text: string, lineNumbers: number[]) => {
    for (const block of parseBlocks(text)) {
      const startLine = lineNumbers[block.start]
      if (block.type === 'table') {
        measure(block.rows.map((row) => row.slice(2, -2).split('||')), startLine)
      } else if (block.type === 'markdown-table') {
        const rows = block.lines.map(parseMarkdownTableRow)
        measure(rows.filter((cells, index) => index !== 1 || !isMarkdownSeparatorRow(cells)), startLine)
      } else if (block.type === 'banner') {
        visit(block.spec.body, block.bodyLines.map((line) => lineNumbers[line]))
      } else if (block.type === 'details' || block.type === 'styled-box') {
        visit(block.body, lineNumbers.slice(block.start + 1))
      }
    }
  }
  const source = prepareSourceLines(raw)
  visit(source.text, source.lineNumbers)
  return tables
}

/* ── 자주 쓴 낱말 ────────────────────────────────────── */

// 낱말 끝의 조사 — 떼고 한 글자만 남으면 조사가 아니라 낱말의 일부로 본다 ("회의", "제도", "국가")
const JOSA_FORMS = '에서는|에서도|에게는|에게도|으로는|으로도|까지는|까지도|부터는|보다는|에는|에도|에만|에서|에게|으로|로서|로써|부터|까지|처럼|보다|이다|였다|한다|은|는|이|가|을|를|에|의|와|과|로|도|만'
const JOSA = new RegExp(`(${JOSA_FORMS})$`)
const STOPWORDS = new Set([
  '그리고', '하지만', '그러나', '그래서', '또한', '있다', '없다', '했다', '한다', '하는', '하고', '있는', '없는',
  '이다', '것이다', '것은', '것이', '것을', '위해', '대한', '때문', '때문에', '통해', '같은', '정도', '모든', '가장', '매우',
  '이후', '당시', '현재', '되었다', '된다', '되는', '등의', '그의', '그는', '이를', '이런', '그런',
])

// 한 글자 대명사·의존명사 — 조사를 떼고 이것만 남으면 세지 않는다 ("나는", "것도")
const SHORT_STOPWORDS = new Set([...'나너내네제저그이것수때등'])
// 위에 걸리지만 온전한 낱말인 것
const WHOLE_WORDS = new Set(['제도', '수도', '내과', '이과', '이의'])

/**
 * 어절에서 기호를 떼고 소문자로 — 글자·숫자만 남긴다.
 * 로마자가 든 낱말은 안쪽의 `.` `-` 를 남긴다 ("Next.js", "e-mail" 이 "nextjs", "email" 로 붙지 않게).
 */
function bareWord(word: string): string {
  const bare = /[a-z]/i.test(word)
    ? word.replace(/[^\p{L}\p{N}.\-]/gu, '').replace(/^[.\-]+|[.\-]+$/g, '')
    : word.replace(/[^\p{L}\p{N}]/gu, '')
  return bare.toLowerCase()
}

export function topTerms(plain: string, limit = 10): Array<{ term: string; count: number }> {
  const words: Array<{ bare: string; stem: string }> = []
  for (const word of (plain || '').split(/\s+/)) {
    const bare = bareWord(word)
    if (!bare || /^\d+$/.test(bare) || STOPWORDS.has(bare)) continue
    let stem = bare.replace(JOSA, '')
    if (stem.length < 2) {
      if (stem !== bare && SHORT_STOPWORDS.has(stem) && !WHOLE_WORDS.has(bare)) continue
      stem = bare
    }
    if (stem.length < 2 || STOPWORDS.has(stem)) continue
    words.push({ bare, stem })
  }
  // "고양이는" 이 있으면 "고양이" 는 온전한 낱말이다 — "고양" 으로 자르지 않고 그쪽에 합친다
  const stems = new Set(words.map(({ stem }) => stem))
  const freq = new Map<string, number>()
  for (const { bare, stem } of words) {
    const term = stems.has(bare) ? bare : stem
    freq.set(term, (freq.get(term) || 0) + 1)
  }
  return [...freq]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko'))
    .slice(0, limit)
    .map(([term, count]) => ({ term, count }))
}

/* ── 키워드 ──────────────────────────────────────────── */

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// 낱말 뒤에 붙어도 같은 낱말로 보는 것 — 조사와 "~라는", "~이며" 같은 이음말 (복수 "들" 은 그 앞에 올 수 있다)
const KEYWORD_TAIL = `(?:들)?(?:${JOSA_FORMS}|이라는|라는|이라고|라고|이었다|이었고|였고|입니다|이며|이고|이나|이란|마다|조차|께서|한테|며|고|나|란)?`

/**
 * 키워드가 나온 횟수.
 * - words: 낱말로 쓴 것 — 낱말 앞에서 시작하고 뒤에는 조사만 붙은 것 ("역사는" 은 세고 "역사학과", "역사관" 은 안 센다)
 * - substrings: 글자가 일치하는 곳 전부 (다른 낱말 속 포함)
 * - span: 키워드의 어절 수 — 밀도는 words × span ÷ 전체 어절
 */
export function countKeyword(plain: string, keyword: string): { words: number; substrings: number; span: number } {
  const parts = (keyword || '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return { words: 0, substrings: 0, span: 0 }
  const pattern = parts.map(escapeRegExp).join('\\s+')
  const text = plain || ''
  return {
    words: text.match(new RegExp(`(?<![\\p{L}\\p{N}])${pattern}(?=${KEYWORD_TAIL}(?![\\p{L}\\p{N}]))`, 'giu'))?.length || 0,
    substrings: text.match(new RegExp(pattern, 'giu'))?.length || 0,
    span: parts.length,
  }
}

/* ── 띄어쓰기 흔들림 ─────────────────────────────────── */

export interface SpacingVariant {
  /** 붙여 쓴 꼴과 그 횟수 */
  joined: string
  joinedCount: number
  /** 띄어 쓴 꼴과 그 횟수 */
  split: string
  splitCount: number
}

/**
 * 한 문서 안에서 붙여도 쓰고 띄어도 쓴 낱말 — "이랑위키" 와 "이랑 위키".
 * 조사는 떼고 견준다 ("이랑위키는" ↔ "이랑 위키를"). 많이 띄어 쓴 것부터.
 */
export function spacingVariants(plain: string): SpacingVariant[] {
  const words = (plain || '').split(/\s+/).map(bareWord).filter(Boolean)
  const withoutJosa = (word: string) => word.replace(JOSA, '') || word

  // 붙여 쓴 꼴 — 세 글자 이상인 어절, 조사를 뗀 꼴도 함께
  const joined = new Map<string, number>()
  for (const word of words) {
    for (const form of new Set([word, withoutJosa(word)])) {
      if (form.length >= 3) joined.set(form, (joined.get(form) || 0) + 1)
    }
  }

  const split = new Map<string, { joined: string; count: number }>()
  for (let i = 0; i + 1 < words.length; i++) {
    const first = words[i]
    if (STOPWORDS.has(first)) continue
    // 조사를 뗀 꼴을 먼저 본다 — "이랑 위키를" 과 "이랑 위키의" 가 한 줄로 모이게
    const second = [withoutJosa(words[i + 1]), words[i + 1]].find((form) => joined.has(first + form))
    if (!second) continue
    const key = `${first} ${second}`
    split.set(key, { joined: first + second, count: (split.get(key)?.count || 0) + 1 })
  }

  return [...split]
    .map(([key, value]) => ({ joined: value.joined, joinedCount: joined.get(value.joined) || 0, split: key, splitCount: value.count }))
    .sort((a, b) => b.splitCount - a.splitCount || b.joinedCount - a.joinedCount)
}

/* ── 화면의 제목 ─────────────────────────────────────── */

// 틀이 넣은 제목에 끼워 두는 보이지 않는 글자 — headingSlug 가 지우므로 id 는 그대로다
const TEMPLATE_MARK = '\u2063'

/**
 * 틀을 펼친 화면 기준의 제목.
 * - own: 원문에 적힌 제목만, 원문 순서 그대로 — 다만 id 는 화면에 그려진 것
 *   (틀이 같은 이름의 제목을 앞에 넣으면 원문의 "기록" 은 화면에서 `기록-2` 가 된다)
 * - anchors: 화면에 있는 모든 제목의 id (틀이 넣은 것 포함)
 *
 * 문서 함수는 원문을 분석하고 결과를 누르면 화면의 제목으로 가므로, 둘을 이렇게 이어 준다.
 */
export function pageHeadings(
  raw: string,
  templates?: Record<string, string | null | undefined> | null
): { own: DocumentHeading[]; anchors: string[] } {
  const rawHeadings = documentHeadings(raw || '')
  const untouched = { own: rawHeadings, anchors: rawHeadings.map((heading) => heading.anchor) }
  const parts = expandTemplateParts(raw || '', templates || {})
  if (!parts.some((part) => part.fromTemplate)) return untouched

  let marked = ''
  for (const part of parts) {
    if (!part.fromTemplate) {
      marked += part.text
      continue
    }
    // 틀을 줄 중간에 부르면 그 첫 줄은 원문 줄의 일부다
    const startsLine = marked === '' || marked.endsWith('\n')
    marked += part.text
      .split('\n')
      .map((line, index) => {
        const heading = index > 0 || startsLine ? parseHeadingLine(line) : null
        if (!heading) return line
        const indent = line.match(/^\s*/)?.[0] ?? ''
        if (/^\s*#/.test(line)) return `${indent}${'#'.repeat(heading.level)} ${TEMPLATE_MARK}${heading.title}`
        const bars = '='.repeat(heading.level)
        return heading.folded
          ? `${indent}${bars}# ${TEMPLATE_MARK}${heading.title} #${bars}`
          : `${indent}${bars} ${TEMPLATE_MARK}${heading.title} ${bars}`
      })
      .join('\n')
  }

  const all = documentHeadings(marked)
  const own = all.filter((heading) => !heading.title.includes(TEMPLATE_MARK))
  // 원문의 제목 수와 맞지 않으면(틀이 블록 구조를 바꾼 드문 경우) 짝을 믿을 수 없다 — 원문 id 를 그대로 쓴다
  if (own.length !== rawHeadings.length) return untouched
  return { own, anchors: all.map((heading) => heading.anchor) }
}

/* ── 시점 표현 ───────────────────────────────────────── */

// 뒤에 조사만 붙은 것까지 — "현재진행형", "현재가치" 같은 합성어는 아니다.
// "2026년 11월 현재" 처럼 날짜를 밝힌 것은 시간이 지나도 맞으므로 뺀다.
// 날짜는 "2026년 12월 21일", "2026.12.", "2026-12", "2026. 12. 21." 모두, 뒤에 "말"·"기준(으로)" 이 붙어도 된다.
// ("기준" 만 있고 날짜가 없으면 흐린 표현 그대로다)
const DATED =
  '(?:\\d년(?: ?\\d{1,2}월)?(?: ?\\d{1,2}일)?|\\d{4}[.\\-/] ?\\d{1,2}(?:[.\\-/] ?\\d{1,2})?\\.?)(?: ?(?:초|말|중순|상반기|하반기))?(?: 기준(?:으로)?)?'
const TIME_WORDS = new RegExp(
  `(?<![\\p{L}\\p{N}])(?<!${DATED} )(현재|최근|요즘|올해|작년|내년|지난달|이번 달|다음 달|조만간)(?=(?:까지는|까지도|까지|부터는|부터|에는|에도|에만|에서|으로|로는|로서|로|은|는|이|가|의|에|도|만|과|와)?(?![\\p{L}\\p{N}]))`,
  'gu'
)

/** 시간이 지나면 틀려지는 표현을 나온 순서대로 (조사는 뗀 채) */
export function staleTimeWords(plain: string): string[] {
  return (plain || '').match(TIME_WORDS) || []
}

/* ── 반복 표현 ───────────────────────────────────────── */

/**
 * 같은 n어절 묶음이 minCount 번 이상 나온 것 — 겹치는 묶음(한 칸씩 밀린 것)은 하나만 남긴다.
 * 나온 자리마다 뒤가 계속 같으면 그 끝까지 한 구절로 늘린다 (긴 문단 하나가 여러 구절로 쪼개지지 않게).
 */
function repeatedGrams(words: string[], size: number, minCount: number): Array<{ phrase: string; count: number }> {
  const positions = new Map<string, number[]>()
  for (let i = 0; i + size <= words.length; i++) {
    const phrase = words.slice(i, i + size).join(' ')
    // 날짜·숫자뿐인 묶음("2025년 3월 4일")은 빼고, 글자가 다섯 자 이상인 것만
    if ((phrase.match(/\p{L}/gu)?.length || 0) < 5) continue
    const at = positions.get(phrase)
    if (at) at.push(i)
    else positions.set(phrase, [i])
  }
  const ranked = [...positions]
    .filter(([, at]) => at.length >= minCount)
    .sort((a, b) => b[1].length - a[1].length || a[1][0] - b[1][0])
  const covered = new Set<number>()
  const picked: Array<{ phrase: string; count: number }> = []
  for (const [phrase, at] of ranked) {
    if (at.every((position) => covered.has(position))) continue
    // 앞의 것이 바로 다음 것과 겹치는 데서 멈춘다
    const gap = at.reduce((min, position, index) => (index ? Math.min(min, position - at[index - 1]) : min), Infinity)
    let length = size
    while (length < gap && at.every((position) => position + length < words.length && words[position + length] === words[at[0] + length])) {
      length++
    }
    for (const position of at) for (let k = 0; k < length; k++) covered.add(position + k)
    picked.push({ phrase: length > size ? words.slice(at[0], at[0] + length).join(' ') : phrase, count: at.length })
  }
  return picked
}

/** 아주 긴 문서는 앞부분만 본다 (어절 수만큼 Map 이 커지므로) */
export const REPEAT_WORD_LIMIT = 50_000

/**
 * phrases — 세 번 이상 쓴 3어절 이상 표현 (군더더기)
 * passages — 두 번 이상 똑같이 나온 8어절 이상 구절 (복사해 붙인 문단)
 */
export function repeatedPhrases(plain: string): {
  phrases: Array<{ phrase: string; count: number }>
  passages: Array<{ phrase: string; count: number }>
  truncated: boolean
} {
  const all = (plain || '').split(/\s+/).filter(Boolean)
  const words = all.slice(0, REPEAT_WORD_LIMIT)
  return {
    phrases: repeatedGrams(words, 3, 3),
    passages: repeatedGrams(words, 8, 2),
    truncated: all.length > REPEAT_WORD_LIMIT,
  }
}
