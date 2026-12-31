import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import NamuWikiRenderer from './NamuWikiRenderer'

const render = (content: string) => renderToStaticMarkup(createElement(NamuWikiRenderer, { content }))
const infobox = (signature: string) => `{{인물정보상자\n|이름=강한울\n|서명=${signature}\n}}`

describe('person infobox signature', () => {
  it('draws the signature picture with its size limit', () => {
    const html = render(infobox('[[파일:/uploads/wiki/sign.png]]'))
    expect(html).toMatch(/<img[^>]*src="\/uploads\/wiki\/sign\.png"[^>]*alt="서명"/)
    // 위키의 그림 공통 규칙이 클래스를 이기므로 제한은 style 에 있어야 한다
    expect(html).toMatch(/<img[^>]*style="[^"]*max-width:120px;max-height:60px/)
  })

  it('shows HTML written after the picture as text, never as an element', () => {
    const html = render(infobox('[[파일:a.png]]<img src=x onerror=alert(1)><script>alert(2)</script>'))
    expect(html).not.toMatch(/<img[^>]*\ssrc="?x"?[\s>]/)
    expect(html).not.toContain('<script>')
  })

  it('keeps a quote inside the address from ending the attribute', () => {
    for (const signature of ['[[파일:https://a.example/x" onerror="alert(1)]]', '[이미지:https://a.example/x" onerror="alert(1)]']) {
      expect(render(infobox(signature)), signature).not.toMatch(/<img[^>]*"\s+onerror=/)
    }
  })

  it('still reads the old [이미지:…] form and text around the picture', () => {
    const html = render(infobox("앞 [이미지:/uploads/wiki/sign.png] '''뒤'''"))
    expect(html).toMatch(/<img[^>]*src="\/uploads\/wiki\/sign\.png"[^>]*alt="서명"/)
    expect(html).toMatch(/<strong[^>]*>뒤<\/strong>/)
  })
})
