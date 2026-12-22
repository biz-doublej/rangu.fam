import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// 게임센터 스타일은 게임센터 안에서만 적용되어야 한다. 이랑위키 다른 화면을 건드리면 안 된다.
describe('gamecenter.css 범위', () => {
  const css = readFileSync(join(__dirname, 'gamecenter.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  const selectors = css
    .split('}')
    .map((block) => block.split('{')[0].trim())
    .filter((sel) => sel && !sel.startsWith('@media'))
    .flatMap((sel) => sel.split(',').map((part) => part.trim()))

  it('모든 선택자가 .gc- 로 시작하거나 .gc-theme 안으로 한정된다', () => {
    expect(selectors.length).toBeGreaterThan(0)
    for (const sel of selectors) {
      expect(sel, sel).toMatch(/^(\.gc-|\[data-section='wiki'\] \.gc-theme |:root\[data-wiki-color='dark'\] \.gc-theme$)/)
    }
  })

  it('위키 전역 변수를 :root 에서 덮어쓰지 않는다', () => {
    expect(css).not.toMatch(/:root(?!\[data-wiki-color='dark'\] \.gc-theme)/)
  })

  it('밝은 색으로 덮어쓴 변수는 다크에서도 모두 다시 정한다', () => {
    const vars = (selector: string) => {
      const start = css.indexOf(`${selector} {`)
      expect(start).toBeGreaterThanOrEqual(0)
      return [...css.slice(start, css.indexOf('}', start)).matchAll(/(--wiki-[\w-]+):/g)].map((match) => match[1])
    }
    const dark = vars(":root[data-wiki-color='dark'] .gc-theme")
    expect(vars('\n.gc-theme').filter((name) => !dark.includes(name))).toEqual([])
  })
})

// 화면에서 쓰는 gc- 클래스는 모두 스타일 파일에 정의되어 있어야 한다 (오타로 스타일이 빠지는 일 방지)
describe('gc- 클래스 정의', () => {
  const root = resolve(__dirname, '../..')
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name)
      if (statSync(path).isDirectory()) return walk(path)
      return /\.tsx$/.test(name) && !/\.test\.tsx$/.test(name) ? [path] : []
    })
  const sources = [...walk(join(root, 'games')), ...walk(join(root, 'components/gamecenter')), ...walk(join(root, 'app/wiki/game'))]
  const css = readFileSync(join(__dirname, 'gamecenter.css'), 'utf8')

  it('쓰이는 모든 gc- 클래스가 gamecenter.css 에 있다', () => {
    const used = new Set<string>()
    for (const file of sources) {
      // id, aria-labelledby, 키프레임 이름은 클래스가 아니다
      const text = readFileSync(file, 'utf8').replace(
        /(?:id|aria-labelledby)="gc-[\w-]+"|@keyframes gc-[\w-]+|animation: `gc-[\w-]+/g,
        ''
      )
      for (const match of text.matchAll(/(?<![\w-])gc-[a-z0-9_-]+/g)) used.add(match[0])
    }
    expect(used.size).toBeGreaterThan(10)
    const missing = [...used].filter((name) => !css.includes(`.${name}`))
    expect(missing).toEqual([])
  })
})
