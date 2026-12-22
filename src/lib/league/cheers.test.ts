import { describe, expect, it } from 'vitest'
import { checkCheer } from './cheers'

describe('checkCheer', () => {
  it('공백을 정리하고 80자까지 받는다', () => {
    expect(checkCheer('  팀A   우승\n가자 ')).toBe('팀A 우승 가자')
    expect(checkCheer('가'.repeat(80))).toHaveLength(80)
    expect(() => checkCheer('가'.repeat(81))).toThrow('80자')
    expect(() => checkCheer('   ')).toThrow('입력')
    expect(() => checkCheer(null)).toThrow('입력')
  })
  it('욕설은 기호를 끼워도 막는다', () => {
    for (const body of ['씨발', '씨.발 뭐하냐', '병*신', 'FUCK you']) expect(() => checkCheer(body)).toThrow('쓸 수 없는 표현')
  })
  it('평범한 문장은 막지 않는다', () => {
    for (const body of ['다시 발로 뛰자', '어느 금요일의 결승', '지켜보지 뭐', '자지 말고 연습해', '미니미 팀']) expect(checkCheer(body)).toBe(body)
  })
})
