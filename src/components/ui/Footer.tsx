import React from 'react'
import { BRANDING } from '@/config/branding'

/**
 * 사이트 바닥글 — 랑구팸과 이랑위키가 함께 쓴다.
 * 책의 판권면처럼 왼쪽에 운영사(DoubleJ), 오른쪽에 항목별 링크를 둔다.
 * 색과 글꼴은 구역마다 다르므로 globals.css 의 --footer-* 로 받는다 (.site-footer).
 */

// irang.wiki 에서는 '/' 가 위키 대문이므로, 두 사이트는 항상 절대 주소로 잇는다
const sites = [
  { name: '랑구팸', description: '친구 다섯의 종이 한 장', href: 'https://rangu-fam.com' },
  { name: '이랑위키', description: '우리만의 기록을 모으는 위키', href: BRANDING.wikiPublicUrl },
]

// DoubleJ 공식 사이트(doublej.app)와 계정센터
const company = [
  { label: 'DoubleJ 홈', href: 'https://doublej.app/' },
  { label: '서비스', href: 'https://doublej.app/#services' },
  { label: '역량', href: 'https://doublej.app/#capabilities' },
  { label: '팀', href: 'https://doublej.app/team' },
  { label: '문의', href: 'https://doublej.app/#contact' },
  { label: '회사소개', href: 'https://accounts.doublej.app/company' },
]

// 서비스 안에서 바로 볼 수 있는 정책 페이지
const policies = [
  { label: '이용약관', href: '/terms' },
  { label: '개인정보처리방침', href: '/privacy' },
]

const Footer: React.FC = () => {
  return (
    <footer className="site-footer">
      <div className="site-footer__inner">
        <div className="site-footer__brand">
          <p className="site-footer__title">
            <a className="site-footer__wordmark" href="https://doublej.app/" target="_blank" rel="noopener noreferrer">
              DoubleJ
            </a>
            <span className="site-footer__since">since 2025</span>
          </p>
          <p className="site-footer__about">
            미국의 DoubleJ 회사 산하로 운영되는 사이트입니다. 랑구팸과 이랑위키를 함께 관리합니다.
          </p>
        </div>

        <nav aria-label="바닥글">
          <dl className="site-footer__index">
            <div>
              <dt>사이트</dt>
              <dd>
                <ul className="site-footer__sites">
                  {sites.map((site) => (
                    <li key={site.name}>
                      <a className="site-footer__link" href={site.href}>
                        {site.name}
                      </a>
                      <span>{site.description}</span>
                    </li>
                  ))}
                </ul>
              </dd>
            </div>
            <div>
              <dt>회사</dt>
              <dd>
                <ul className="site-footer__links">
                  {company.map((item) => (
                    <li key={item.label}>
                      <a className="site-footer__link" href={item.href} target="_blank" rel="noopener noreferrer">
                        {item.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </dd>
            </div>
            <div>
              <dt>약관</dt>
              <dd>
                <ul className="site-footer__links">
                  {policies.map((item) => (
                    <li key={item.label}>
                      <a className="site-footer__link" href={item.href}>
                        {item.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </dd>
            </div>
          </dl>
        </nav>
      </div>

      <div className="site-footer__base">
        <p>© 2025–2027 DoubleJ Biz. · Rangu.fam</p>
        <p className="site-footer__credit">
          built with <span aria-hidden="true">♥</span> for our friendship
        </p>
      </div>
    </footer>
  )
}

export default Footer
