import { readFileSync } from 'node:fs'
import { join } from 'node:path'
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
      expect(sel, sel).toMatch(/^(\.gc-|\[data-section='wiki'\] \.gc-theme )/)
    }
  })

  it('위키 전역 변수를 :root 에서 덮어쓰지 않는다', () => {
    expect(css).not.toMatch(/:root/)
  })
})
