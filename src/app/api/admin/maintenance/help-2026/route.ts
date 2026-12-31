import { NextRequest, NextResponse } from 'next/server'
import { and, eq, ne, or } from 'drizzle-orm'
import { getDb } from '@/db/client'
import { wikiPages, wikiRevisions } from '@/db/schema/wiki'
import { checkAdminAuth } from '@/lib/adminAuth'
import { GAMECENTER_DOC, GAMECENTER_DOC_TITLE } from '@/lib/gamecenter/helpDoc'
import { GUIDE_DOC, GUIDE_DOC_TITLE, SYNTAX_DOC, SYNTAX_DOC_TITLE } from '@/lib/helpDocs'
import { PLAYER_TEMPLATE, PLAYER_TEMPLATE_TITLE, REFERENCE_DOC, REFERENCE_DOC_TITLE } from '@/lib/referenceDoc'
import { documentCategories, documentPageLinks } from '@/lib/wiki/parser/document'

export const dynamic = 'force-dynamic'

const HELP_TITLE = '이랑위키:도움말_2026'

const HELP_CONTENT = `= 이랑위키 편집 도움말 (2026-11) =

:::info
2026년 11월 업데이트로 '''배너상자, 표 안 이미지·배경 그림, 문단 접기, 각주 미리보기, 나무위키식 첫 화면'''이 추가되었습니다. 아래 예시는 실제로 보이는 모습이니, 편집 버튼을 눌러 원문과 비교해 보세요. 기본 문법은 [[이랑위키:문법]]에, 모든 기능의 실제 모습과 원문은 [[이랑위키:기능 레퍼런스]]에 있습니다.
:::

[[목차]]

== 2026-11 새 기능 한눈에 ==

|| <rowbgcolor:#c4002e rowcolor:#ffffff>기능 || 쓰는 법 || 설명 ||
|| 배너상자 || \`{{배너상자 … }}\` || 배경 그림 배너 + 펼치기·접기 상자 ||
|| 칸 배경 그림 || 칸 맨 앞에 bgimage:주소 (아래 '표 안에 이미지 넣기') || 그림을 칸 배경으로 깔고 글자를 위에 ||
|| 칸 안 그림 || \`[이미지:주소]\` 또는 \`[[파일:주소|width=28]]\` || 글자 옆에 그림 넣기 ||
|| 줄바꿈 || \`[br]\` || 표 칸 안에서 줄 바꾸기 ||
|| 표 너비 || 첫 칸 맨 앞에 tablewidth:100% (아래 '표 새 문법') || 표를 문단 폭에 꽉 채우기 ||
|| 배지 || \`{{{배지 글자}}}\` || 작은 색 딱지 ||
|| 접힌 문단 || \`==# 제목 #==\` || 처음부터 접혀 있는 문단 ||
|| 아래로 내리기 || \`[clearfix]\` || 목차·글을 오른쪽 상자 아래로 ||
|| 배너 무늬 || \`|무늬=사선\` || 그림 없이 사선 줄무늬 배너 ||
|| 유니폼 옆띠 || \`|옆띠=예\` || 배너·펼치기 띠 양끝 검은 띠·흰 선 ||
|| 라이트/다크 두 색 || \`#밝은색,#어두운색\` || 다크 모드에서는 쉼표 뒤 색 ||
|| 문단으로 링크 || \`[[문서#문단 제목]]\` \`[[#개요]]\` || 그 문단으로 바로 이동 (접혀 있으면 펼침) ||
|| 상위·하위 문서 링크 || \`[[../]]\` \`[[/하위]]\` || 지금 문서 이름 기준 ||
|| 여러 단계 목록 || 줄 앞 공백 두 칸 = 한 단계 || \`a.\` \`i.\` 번호도 됨 ||
|| 한글 표 지시자 || \`<가운데>\` \`<위>\` \`<가로:2>\` \`<세로:2>\` || 아래 '표 새 문법' ||
|| 표 자리 || \`<표위치:오른쪽>\` || 표를 왼쪽·오른쪽에 놓기 ||
|| 각주 모으기 || \`[[각주]]\` || 거기까지 나온 각주를 그 자리에 ||
|| 접힌 목차 || \`[[목차:접기]]\` || 눌러야 펼쳐지는 목차 ||
|| 글자 그대로 || \`\\[[문서]]\` || 기호 앞 \`\\\`는 문법을 막음 ||
|| 주석 || 줄 맨 앞 \`// 메모\` || 화면에 안 나오는 편집 메모 ||
|| 나이·디데이·오늘 || \`[나이:2005-07-27]\` \`[디데이:2026-12-25]\` \`[오늘]\` || 한국 날짜로 자동 계산 ||
|| 동영상 || \`[유튜브:영상id 시작=8]\` \`[비메오:123456]\` || 문서 안에서 재생 ||
|| 루비 || \`[루비:漢字(한자)]\` || 글자 위 작은 글자 ||
|| 그림 옵션 || \`[[파일:주소|300px 가운데 둥글게]]\` || 크기·자리·모서리·다크 전용 등 ||
|| 꾸민 상자 || \`:::상자 배경=#색 테두리=#색\` … \`:::\` || 색·테두리·너비를 정한 상자 ||
|| 표 정렬 단추 || \`<정렬버튼>\` || 머리글을 눌러 줄 정렬 ||
|| 문단으로 넘겨주기 || \`#redirect 문서#문단 제목\` || 그 문단까지 내려감 ||
|| 직접 만드는 틀 || \`틀:이름\` 문서 + \`{{이름|칸=값}}\` || 여러 문서에 같은 내용 (문법 안내 '직접 만드는 틀') ||
|| 나무위키 글 옮기기 || 편집 화면에 붙여 넣기 || 나무위키 문법이 보이면 변환 창이 뜸 (문법 안내 '나무위키에서 옮겨 오기') ||
|| 가린 분류 || \`[[분류:X|가림]]\` || 분류 이름을 흐리게 ||

== 문서 첫 화면 (목차 + 정보 상자) ==

정보 상자 바로 다음에 \`[[목차]]\`를 쓰면 '''왼쪽 목차, 오른쪽 정보 상자'''가 나란히 나오고, 첫 문단 제목부터는 그 아래에서 전체 폭으로 이어집니다.

\`\`\`
{{인물정보상자
|이름 = 이승찬
|이미지 = /api/images/serve/사진.webp
}}

[[목차]]
\`\`\`

* 정보 상자: \`{{인물정보상자}}\`, \`{{그룹정보상자}}\`, \`|위치=오른쪽\`을 준 \`{{배너상자}}\`
* '''목차를 상자 아래로 내리고 싶으면''' 상자와 \`[[목차]]\` 사이에 \`[clearfix]\` 한 줄을 넣습니다.
* 오른쪽 상자를 두 개 쓰면 두 번째 상자는 첫 상자 아래로 갑니다.
* 휴대폰처럼 화면이 좁으면 상자 → 목차 순서로 위아래로 쌓입니다.
* \`[[목차]]\`는 문서에 '''한 번만''' 씁니다. 두 번 쓰면 목차도 두 개 나옵니다.

== 배너상자 ==

배경 그림이 깔린 배너, 사진, \`[ 펼치기 · 접기 ]\` 띠, 위키 문법으로 쓰는 본문, 이전·다음 링크로 이뤄진 상자입니다. 역대 감독 목록, 대표팀 정보표 같은 틀을 만들 때 씁니다.

=== 기본 모양 ===

\`\`\`
{{배너상자
|배경색=#c4002e
|윗글=작업공작소 대표팀
|제목=역대 주장
|덧글=(3기)
|본문=
||<tablewidth:100%><tablealign:center> {{{배지 제3대}}}[br][[정재원]] || {{{배지 제2대}}}[br][[윤희열]] ||
|아래왼쪽=[[이전 문서|◀ 이전]]
|아래오른쪽=[[다음 문서|다음 ▶]]
}}
\`\`\`

{{배너상자
|배경색=#c4002e
|윗글=작업공작소 대표팀
|제목=역대 주장
|덧글=(3기)
|본문=
||<tablewidth:100%><tablealign:center> {{{배지 제3대}}}[br][[정재원]] || {{{배지 제2대}}}[br][[윤희열]] ||
|아래왼쪽=[[이랑위키:문법|◀ 이전]]
|아래오른쪽=[[이랑위키:대문|다음 ▶]]
}}

* \`|본문=\` 다음 줄부터 닫는 \`}}\` 전까지는 '''평소 위키 문법'''을 그대로 씁니다. (\`|본문=\`을 빼고 바로 표를 써도 됩니다.)
* \`|아래왼쪽=\` \`|아래=\` \`|아래오른쪽=\`은 본문 뒤에 적어도 됩니다.

=== 칸 목록 ===

|| <rowbgcolor:#c4002e rowcolor:#ffffff>칸 || 하는 일 || 예시 ||
|| 배경 || 배너 뒤에 깔리는 그림 주소 || 아래 '이미지 크기' 참고 ||
|| 배경색 || 그림이 없을 때 배너 색 || #c4002e ||
|| 글자색 || 배너 글자색 || #ffffff ||
|| 윗글 / 제목 / 덧글 || 배너 글자 (작게 / 크게 / 제목 옆 작게) || 대표팀 / 주장 / (3기) ||
|| 로고 || 제목 왼쪽 엠블럼 그림 || 그림 주소 ||
|| 왼쪽이미지 / 오른쪽이미지 || 배너 양끝 그림 || 그림 주소 ||
|| 사진 / 사진설명 || 배너 밑 큰 사진과 그 아래 설명 띠 || 여러 줄 가능 ||
|| 접힘 || 처음부터 접어 두기 || 예 ||
|| 접기 || 펼치기·접기 띠 없애기 || 아니오 ||
|| 접기글 || 띠 문구 바꾸기 || [ 명단 보기 ] ||
|| 띠색 / 띠글자색 || 펼치기 띠·사진설명 색 || #000000 / #ffffff ||
|| 본문색 / 본문글자색 || 본문 바탕·글자색 || #1c1d1f / #e8e8e8 ||
|| 테두리색 || 상자 테두리 || #c4002e ||
|| 높이 || 배너 높이 (px) || 120 ||
|| 너비 || 상자 너비 (px 또는 %) || 470 ||
|| 위치 || 오른쪽 정보 상자로 쓰기 || 오른쪽 ||
|| 맨위 || 문서 탭 바로 아래(안내문보다 위)로 옮기기 || 예 ||
|| 무늬 / 무늬색 || 그림 없이 사선 줄무늬 / 어두운 줄 색 || 사선 / #770007 ||
|| 옆띠 || 배너·펼치기 띠 양끝 유니폼 장식 || 예 ||
|| 옆띠색 / 옆띠선색 || 장식의 띠 색 / 선 색 || #000000 / #ffffff ||
|| 옆이미지위치 || 왼쪽·오른쪽 이미지를 위쪽 모서리에 || 위 ||
|| 배지색 || 상자 안 배지 기본색 || #f20138 ||
|| 링크색 || 상자 안 링크색 (쉼표 뒤는 다크) || #0275d8,#ff9800 ||

* 본문색·본문글자색·링크색은 \`#밝은색,#어두운색\`처럼 두 색을 쓰면 다크 모드에서 쉼표 뒤 색이 나옵니다.

=== 오른쪽 정보 상자로 쓰기 (제목 밑 사진) ===

\`\`\`
{{배너상자
|배경=배너 그림 주소
|윗글=작업공작소 리그 오브 레전드 3기 대표팀
|제목=정재원호
|사진=사진 주소
|사진설명=주장
정재원
|접기=아니오
|너비=470
|위치=오른쪽
|본문=
||<tablewidth:100%><width:30%><bgcolor:#c4002e><color:#ffffff><align:center> 주장 || [[정재원]] ||
}}

[[목차]]
\`\`\`

=== 놓는 자리 ===

* '''문서 탭 바로 아래''' (안내문보다 위): \`|맨위=예\`
* '''안내문 아래, 본문 맨 앞''': 문서 첫 줄에 상자를 씁니다
* '''정보 상자 위''': 정보 상자보다 먼저 씁니다
* '''문단 안''': 그 문단 제목 아래에 씁니다

== 나무위키 틀처럼 만들기 ==

나무위키의 국가대표팀 감독 틀처럼 줄무늬 배너 + 펼치기 상자 + 명단 표를 만드는 법입니다. 나무위키 문법을 그대로 쓸 필요 없이 아래 칸만 채우면 됩니다.

=== 나무위키 문법과 바꿔 쓰기 ===

* 배너 줄무늬 (긴 wiki style 그라디언트) → \`|무늬=사선\` (\`|배경색=\`이 밝은 줄, \`|무늬색=\`이 어두운 줄)
* 배너·띠 양끝 흰 선·검은 띠 → \`|옆띠=예\`
* \`{{{#!folding [ 펼치기 · 접기 ]\` → 배너상자에 기본으로 있음 (\`|접힘=예\`면 처음에 접힘)
* \`{{{#!wiki class="form" 제56대}}}\` → \`{{{배지 제56대}}}\` (상자 전체 색은 \`|배지색=\`)
* \`{{{#!wiki class="flag" [[파일:국기]]}}}\` → \`[[파일:국기 주소|width=30&border=1]]\`
* \`#fff,#1c1d1f\` 처럼 쉼표로 쓴 라이트/다크 두 색 → 그대로 됩니다 (표 지시자, \`{{{#색,#색 글자}}}\`, 본문색, 링크색)
* \`tablewidth=100%\`처럼 \`=\`로 쓴 표 지시자 → 그대로 됩니다 (\`:\`도 됨). \`tablebordercolor\`, \`bordercolor\`, \`nopad\`도 됩니다
* \`|| 칸 || || || ||\` 처럼 비어 있는 칸 → 빈 칸으로 그대로 나옵니다
* 나무위키의 다크 모드 주황 링크 → \`|링크색=#0275d8,#ff9800\`
* 표 정렬 \`<(>\` \`<:>\` \`<)>\` → \`<왼쪽>\` \`<가운데>\` \`<오른쪽>\` / 세로 \`<^|2>\` \`<v|2>\` → \`<위><세로:2>\` \`<아래><세로:2>\`
* 표 가로 합치기 \`|||| 내용 ||\` → \`||<가로:2> 내용 ||\` (이랑위키에서 \`||||\`는 빈 칸)
* 표 자리 \`<table align=right>\` → \`<표위치:오른쪽>\`
* 목록 \` * 항목\`(앞 공백 필수) → \`- 항목\` (앞 공백 없이, 한 단계 안쪽은 공백 두 칸)
* 인용 \`>>인용\` → \`> > 인용\` (붙여 쓴 \`>>>\`는 이랑위키에서 접기)
* 주석 \`## 메모\` → \`// 메모\` (이랑위키에서 \`## \`는 문단 제목)
* \`[목차]\` → \`[[목차]]\`, \`[각주]\` → \`[[각주]]\`, \`--취소--\` → \`~~취소~~\`
* 이름 붙인 각주 \`[*가 내용]\` → \`[* 내용]\` (이랑위키 각주는 번호만)
* \`[age(2005-07-27)]\` → \`[나이:2005-07-27]\`, \`[dday(2026-12-25)]\` → \`[디데이:2026-12-25]\` (D-31 모양으로 나옴), \`[date]\` → \`[오늘]\`
* \`[youtube(영상id, start=8)]\` → \`[유튜브:영상id 시작=8]\`, \`[vimeo(번호)]\` → \`[비메오:번호]\`, \`[ruby(漢字, ruby=한자)]\` → \`[루비:漢字(한자)]\`
* 그림 \`[[파일:이름|width=300&align=center]]\` → 그대로 되지만 \`[[파일:주소|300px 가운데]]\`가 더 짧습니다. 나무위키 파일 이름은 이랑위키에 없으니 그림을 직접 올려 주소를 넣으세요
* \`{{{#!folding 제목 … }}}\` → \`>>> 제목\` … \`<<<\` / \`{{{#!syntax js … }}}\` → 백틱 세 개 코드 블록
* \`{{{#!wiki style="background:#…; border:1px solid #…"}}}\` → \`:::상자 배경=#… 테두리=#…\` … \`:::\` (정해진 칸만, 나머지 CSS는 쓸 수 없음)
* \`<table sortable>\` → \`<정렬버튼>\` / \`#redirect 문서#s-1\` → \`#redirect 문서#문단 제목\` (문단 번호 대신 제목)
* 틀 \`[include(틀:이름, 칸=값)]\` → \`{{이름|칸=값}}\` (틀 문서는 이랑위키에 \`틀:이름\`으로 따로 만들어야 함, 틀 안의 \`@칸@\`은 그대로 씀)

=== 예시 1: 역대 감독 명단 (전임제 틀) ===

\`\`\`
{{배너상자
|배경색=#e10030
|무늬=사선
|무늬색=#770007
|옆띠=예
|로고=엠블럼 그림 주소
|윗글=대한민국 축구 국가대표팀
|제목=감독
|덧글=(전임제)
|테두리색=#0b090c
|배지색=#f20138
|링크색=#0275d8,#ff9800
|접힘=예
|본문=
||<-5><tablewidth=100%><tablealign=center><tablebgcolor=#fff,#1c1d1f><tablecolor=#212529,#e0e0e0><bgcolor=#e6002d><color=#fff> '''1992년 이후''' ||
||<width=20%> {{{배지 제56대}}}[br][[김호]][br]{{{-1 ([[김호호]])}}}[br][[파일:국기 주소|width=30&border=1]] ||<width=20%> {{{배지 제57대}}}[br]{{{-2 아나톨리}}}[br][[아나톨리 비쇼베츠|비쇼베츠]][br]{{{-1 ([[비쇼베츠호]])}}}[br][[파일:국기 주소|width=30&border=1]] || … || … || … ||
||<bgcolor=#e0ffdb,#202210> {{{배지 임시}}}[br][[로베르트 모레노|모레노]][br]{{{-1 ([[모레노호]])}}} || || || || ||
||<-5><bgcolor=#e6002d><color=#fff> [[비전임제 감독|◀ 대한민국 축구 국가대표팀 감독(비전임제)]] ||
||<-5> {{{-1 [[역대 감독|{{{#423f3f,#c0bdbd 전 세계 축구 국가대표팀 역대 감독}}}]]}}} ||
}}
\`\`\`

* 지금 칸만 \`<bgcolor=#e0ffdb,#202210>\`처럼 다른 색을 주면 강조됩니다.
* 빨간 띠 칸처럼 칸에 직접 \`<color=#fff>\`를 준 곳은 링크도 흰색이 됩니다.

=== 예시 2: 대표팀 이동 틀 (모레노호 틀) ===

\`\`\`
{{배너상자
|배경색=#ff0a3d
|무늬=사선
|무늬색=#770007
|옆띠=예
|왼쪽이미지=왼쪽 위 로고 주소
|오른쪽이미지=오른쪽 위 로고 주소
|옆이미지위치=위
|윗글=대한민국 축구 국가대표팀
|제목=모레노호
|테두리색=#0b090c
|링크색=#0275d8,#ff9800
|본문=
||<|2><tablewidth=100%><tablebgcolor=#fff,#1c1d1f><tablecolor=#000,#e5e5e5><bgcolor=#e6002d><color=#fff><width=25%><align=center> [[모레노호|'''성인''']][br]{{{배지:#0b090c 2026}}} ||<width=75%><align=center> [[모레노호|2026]] ||
||<align=center> [[모레노호/선임 과정|선임 과정]] ||
|아래왼쪽={{{#e6002d [[홍명보호|◀ 홍명보호 2기]]}}}
|아래오른쪽={{{#e6002d 미정 ▶}}}
}}
\`\`\`

아래는 예시 2를 그대로 넣었을 때의 모습입니다.

{{배너상자
|배경색=#ff0a3d
|무늬=사선
|무늬색=#770007
|옆띠=예
|왼쪽이미지=/assets/irang_emblem_96.png
|오른쪽이미지=/assets/irang_emblem_96.png
|옆이미지위치=위
|윗글=대한민국 축구 국가대표팀
|제목=모레노호
|테두리색=#0b090c
|링크색=#0275d8,#ff9800
|본문=
||<|2><tablewidth=100%><tablebgcolor=#fff,#1c1d1f><tablecolor=#000,#e5e5e5><bgcolor=#e6002d><color=#fff><width=25%><align=center> [[이랑위키:대문|'''성인''']][br]{{{배지:#0b090c 2026}}} ||<width=75%><align=center> [[이랑위키:대문|2026]] ||
||<align=center> [[이랑위키:문법|선임 과정]] ||
|아래왼쪽={{{#e6002d [[이랑위키:대문|◀ 이전 대표팀]]}}}
|아래오른쪽={{{#e6002d 미정 ▶}}}
}}

== 표 안에 이미지 넣기 ==

=== 1단계: 이미지 올리기 ===

1. 문서 '''편집''' 화면을 엽니다.
2. 그림이 들어갈 자리에 커서를 둡니다. (표 칸 안, 또는 \`|배경=\` 같은 줄 끝)
3. 툴바의 '''이미지 버튼'''을 누르고 파일을 고릅니다.
4. 그 자리에 그림이 자동으로 들어갑니다. 표 칸 안이면 \`[이미지:/api/images/serve/파일이름]\`, \`|배경=\` \`|사진=\` \`|로고=\` 같은 칸이면 주소만 들어갑니다.

:::info
올릴 수 있는 형식: '''jpg, png, webp, gif, svg''' / 최대 '''1MB'''. 사진은 webp나 jpg로 줄여서 올리면 빨리 열립니다.
:::

=== 2단계-가: 글자 옆에 그림 넣기 ===

\`\`\`
|| 감독 || [이미지:/assets/irang_emblem_96.png] 정재원 ||
|| 국기 || [[파일:/assets/irang_emblem_96.png|width=28]] 대한민국 ||
\`\`\`

|| 감독 || [이미지:/assets/irang_emblem_96.png] 정재원 ||
|| 국기 || [[파일:/assets/irang_emblem_96.png|width=28]] 대한민국 ||

* \`[이미지:주소]\` — 원래 크기 (칸보다 크면 칸에 맞게 줄어듦)
* \`[[파일:주소|width=28]]\` — 너비를 정해서 (숫자는 px, \`width=100%\`도 가능)

=== 2단계-나: 칸 배경으로 그림 깔기 ===

그림을 '''칸 뒤에 배경으로''' 깔고, 글자를 그 위에 올립니다. 배너처럼 보이는 칸을 만들 때 씁니다.

\`\`\`
||<tablewidth:100%><bgimage:/og/irang-wiki.png><color:#ffffff><align:center> '''이랑위키'''[br][br][br]배경 그림 위의 글자 ||
|| 아래 칸 ||
\`\`\`

||<tablewidth:100%><bgimage:/og/irang-wiki.png><color:#ffffff><align:center> '''이랑위키'''[br][br][br]배경 그림 위의 글자 ||
|| 아래 칸 ||

* \`<bgimage:주소>\`를 칸 맨 앞에 씁니다. 그림은 칸을 '''꽉 채우도록 가운데 기준으로 잘립니다'''.
* 글자에는 자동으로 그림자가 들어가 그림 위에서도 읽힙니다. 글자색은 \`<color:#ffffff>\`처럼 정하세요.
* 칸이 너무 낮으면 그림이 띠처럼 잘립니다. \`[br]\`로 줄을 더해 칸을 높이세요.
* '''표 전체'''에 깔려면 첫 칸에 \`<tablebgimage:주소>\`를 씁니다.
* 주소는 \`/\`로 시작하는 사이트 안 주소나 \`https://\` 주소만 됩니다.

=== 2단계-다: 정보 상자 윗부분 배경 ===

\`{{인물정보상자}}\` \`{{그룹정보상자}}\`에 \`|배경=그림 주소\`를 넣으면 맨 위 제목 칸에 배경 그림이 깔립니다.

== 이미지 크기 (배율) 안내 ==

그림은 넣는 자리에 따라 '''잘리거나(꽉 채우기)''' '''그대로 줄어듭니다(비율 유지)'''. 잘리는 자리에는 중요한 부분을 '''가운데'''에 두세요.

|| <rowbgcolor:#c4002e rowcolor:#ffffff>넣는 곳 || 권장 크기 || 비율 || 보이는 방식 ||
|| 배너상자 |배경= (전체 폭) || 2000 × 200 || 10 : 1 || 꽉 채우기 (가운데 기준으로 잘림) ||
|| 배너상자 |배경= (|너비=470) || 940 × 200 || 약 5 : 1 || 꽉 채우기 ||
|| 배너상자 |높이=120 일 때 || 2000 × 260 || 약 8 : 1 || 꽉 채우기 ||
|| 배너상자 |사진= || 940 × 640 || 약 3 : 2 || 비율 유지 (상자 폭에 맞춤) ||
|| 배너상자 |로고= / 왼쪽·오른쪽이미지 || 200 × 200 || 1 : 1 (투명 png) || 비율 유지, 높이 약 52px ||
|| 정보상자 |배경= || 680 × 160 || 약 4 : 1 || 꽉 채우기 ||
|| 정보상자 |이미지= || 680 × 900 || 약 3 : 4 || 비율 유지 ||
|| 표 칸 배경 (bgimage) || 칸 크기의 2배 || 칸 모양에 맞춰 || 꽉 채우기 ||
|| 국기·아이콘 || 56 × 40 이상 || 원본 비율 || width=28 정도로 ||

* 화면이 좁은 휴대폰에서는 배너 양옆이 더 많이 잘립니다. 줄무늬 같은 '''반복 무늬'''가 가장 안전합니다.
* 배너 글자는 그림에 넣지 말고 \`|윗글=\` \`|제목=\`으로 쓰세요. (그림 속 글자는 잘리거나 흐려집니다)
* 모든 그림은 '''1MB 이하'''여야 올라갑니다.

== 표 새 문법 ==

* \`<tablewidth:100%>\` — 표를 문단 폭에 꽉 채움 (첫 칸에). 숫자만 쓰면 px
* \`<width:30%>\` — 그 칸(열)의 너비
* \`[br]\` — 칸 안에서 줄바꿈 (표는 한 줄이 한 행이라 Enter 대신 씀)
* 칸이나 행에 직접 글자색을 정하면 그 안의 굵은 글씨·링크도 그 색을 따릅니다 (표 전체 글자색일 때 링크는 링크색 유지)
* 지시자는 \`:\` 대신 나무위키처럼 \`=\`로 써도 됩니다. 예: \`tablewidth=100%\`
* \`#fff,#1c1d1f\`처럼 쉼표로 두 색을 쓰면 다크 모드에서 쉼표 뒤 색이 나옵니다 (bgcolor, color, tablebgcolor, tablecolor)
* \`nopad\` — 칸 안쪽 여백 없애기 / \`tablebordercolor\` \`bordercolor\` — 테두리 색
* \`|| 칸 || || ||\`처럼 빈 칸을 쓰면 빈 칸이 그대로 생깁니다

\`\`\`
||<tablewidth:100%><width:30%><bgcolor:#c4002e><color:#ffffff><align:center> 출시일 || iOS 2026년 5월[br]안드로이드 2026년 8월 ||
\`\`\`

||<tablewidth:100%><width:30%><bgcolor:#c4002e><color:#ffffff><align:center> 출시일 || iOS 2026년 5월[br]안드로이드 2026년 8월 ||

=== 한글 지시자 (2026-11 말) ===

영문 지시자 대신 한글 낱말을 칸 맨 앞 꺾쇠 안에 써도 됩니다.

* \`<왼쪽>\` \`<가운데>\` \`<오른쪽>\` — 글자 가로 정렬 / \`<위>\` \`<아래>\` — 세로 위치
* \`<가로:2>\` \`<세로:2>\` — 칸 합치기 (\`<-2>\` \`<|2>\`와 같음)
* \`<높이:60>\` — 칸 높이(px) / \`<단어줄바꿈>\` — 한글 낱말 중간에서 줄을 바꾸지 않음
* \`<머리글>\` — 첫 줄이 아닌 줄도 머리글 모양으로
* \`<열배경:#색>\` \`<열글자:#색>\` — 이 칸부터 아래로 같은 열 전체 색 (우선순위: 칸 > 행 > 열 > 표)
* \`<표위치:왼쪽>\` \`<표위치:가운데>\` \`<표위치:오른쪽>\` — 표를 놓을 자리. 쓰지 않으면 '''가운데''' (표마다 첫 칸에)

\`\`\`
||<표위치:왼쪽> 경기 || 결과 || 비고 ||
||<열배경:#e8f0fe,#1e2a3a><가운데> 1차전 ||<가운데> 승 ||<세로:2><가운데><단어줄바꿈> 연장 끝에 역전승 ||
||<가운데> 2차전 ||<가운데> 승 ||
||<머리글><가로:2> 합계 || 2승 ||
\`\`\`

||<표위치:왼쪽> 경기 || 결과 || 비고 ||
||<열배경:#e8f0fe,#1e2a3a><가운데> 1차전 ||<가운데> 승 ||<세로:2><가운데><단어줄바꿈> 연장 끝에 역전승 ||
||<가운데> 2차전 ||<가운데> 승 ||
||<머리글><가로:2> 합계 || 2승 ||

== 배지 ==

\`\`\`
{{{배지 제56대}}} {{{배지:#000000 2026}}} {{{배지:#2e6b4f 임시}}}
\`\`\`

{{{배지 제56대}}} {{{배지:#000000 2026}}} {{{배지:#2e6b4f 임시}}}

== 문단 접기와 각주 미리보기 ==

* 문단 제목이나 그 옆 화살표를 누르면 그 문단이 접힙니다. 다시 누르면 펼쳐집니다.
* 처음부터 접어 두려면 제목 안쪽에 \`#\`을 붙여 \`==# 스포일러 #==\`처럼 씁니다.
* 목차나 주소의 \`#앵커\`로 접힌 문단 안을 가리키면 자동으로 펼쳐집니다.
* 각주 번호에 마우스를 올리면 내용이 바로 뜹니다. 휴대폰은 한 번 누르면 보이고 한 번 더 누르면 각주로 이동합니다.
* 문장 중간에 각주를 달려면 \`[* 각주 내용]\`처럼 괄호로 감싸세요. 닫는 \`]\` 뒤로 본문을 이어 쓸 수 있습니다. (\`[*] 내용\`은 그 줄 끝까지가 각주입니다.)
* 인쇄하면 접힌 문단도 모두 펼쳐서 찍힙니다.

== 문서 함수 ==

문서 맨 아래 '''문서 함수''' 상자에서 이 문서를 바로 분석할 수 있습니다. 결과는 '결과 복사'로 옮겨 쓸 수 있습니다.

|| <rowbgcolor:#2F5D8C rowcolor:#ffffff>함수 || 하는 일 ||
|| 분량 요약 || 어절·글자·문단 수 (문단은 화면에 글로 보이는 덩어리만) ||
|| 예상 읽기 시간 || 공백을 뺀 글자 기준 분당 500자로 추정 ||
|| 키워드 밀도 || 입력한 낱말을 낱말로 몇 번, 몇 % 썼는지 (조사가 붙은 것은 세고, 다른 낱말 속에 든 것은 따로) ||
|| 자주 쓴 낱말 || 조사를 떼고 가장 많이 쓴 낱말 (개수 입력, 기본 10) ||
|| 섹션 찾기 || 문단 제목 검색 후 바로 이동 (접힌 문단도 펼쳐서 이동) ||
|| 섹션 분량 || 비어 있거나 유난히 긴 문단 (가운데 값의 3배를 넘고 300자보다 긴 것) ||
|| 링크 점검 || 문서 링크·외부 링크·분류·파일·각주 수 ||
|| 각주 점검 || 내용 없는 번호, 쓰이지 않은 내용, 내용 없는 \`[*]\` ||
|| 긴 문장 || 기준(기본 80자)보다 긴 문장 ||
|| 표 점검 || 줄마다 칸 수가 다른 표와 빈 칸 (합친 칸은 펼쳐서 셈) ||
|| 반복 표현 || 세 번 넘게 쓴 표현, 두 번 똑같이 나온 긴 구절 ||
|| 문단 링크 점검 || 이 문서에 없는 문단을 가리키는 \`[[#문단]]\` 링크 (틀이 넣은 제목도 있는 문단으로 봄) ||
|| 제목 구조 점검 || 단계를 건너뛴 제목, 너무 깊은 단계로 시작한 첫 제목, 똑같이 반복된 제목 ||
|| 시점 표현 점검 || '현재', '최근', '올해'처럼 시간이 지나면 틀려지는 표현 ('2026년 12월 현재', '2026.12. 현재'처럼 날짜를 밝힌 것은 뺌) ||
|| 본문 찾기 || 입력한 말이 들어간 문장을 문단 이름과 함께 보여 주고 그 문단으로 이동 ||
|| 출처 필요 섹션 || 연도나 수치를 적은 문장이 있는데 각주가 하나도 없는 문단 ||
|| 띄어쓰기 흔들림 || 한 문서 안에서 붙여도 쓰고 띄어도 쓴 낱말 ('이랑위키'와 '이랑 위키') ||

== 2026-06 문법 (계속 쓸 수 있음) ==

=== 행 단위 색상 ===
'''행의 첫 칸'''에 한 번만 적으면 그 행 전체에 적용됩니다.

\`\`\`
|| <rowbgcolor:#4472C4 rowcolor:#ffffff>헤더1 || 헤더2 || 헤더3 ||
|| 데이터1 || <bgcolor:#F8D7DA>이 칸만 강조 || 데이터3 ||
\`\`\`

|| <rowbgcolor:#4472C4 rowcolor:#ffffff>헤더1 || 헤더2 || 헤더3 ||
|| 데이터1 || <bgcolor:#F8D7DA>이 칸만 강조 || 데이터3 ||

* \`<rowbgcolor:#색>\` 행 배경 / \`<rowcolor:#색>\` 행 글자색
* \`<bgcolor:#색>\` \`<color:#색>\` 그 칸 하나만
* 표 전체는 첫 칸에 \`<tablebgcolor:#색>\` \`<tablecolor:#색>\`
* 우선순위: '''셀 > 행 > 표'''

=== 정렬, 폰트, 병합 ===
* \`<align:center>\` 칸 정렬 / \`<rowalign:center>\` 행 정렬 / \`<tablealign:center>\` 표 정렬
* \`<font:궁서체>\` 폰트 (공백 있으면 \`<font:"Noto Sans KR">\`)
* \`<-숫자>\` 가로 병합 / \`<|숫자>\` 세로 병합 — 가려지는 칸은 쓰지 않고 생략

=== 본문 꾸미기 ===
* \`{{{#ff0000 빨간 글씨}}}\` 색상 (안의 링크도 같은 색)
* \`{{{+1 큰 글씨}}}\` / \`{{{-1 작은 글씨}}}\` 크기
* \`{{{font:"맑은 고딕" 폰트}}}\` 폰트

=== 넘겨주기와 하위 문서 ===
* 문서 첫 줄에 \`#redirect 대상\` 또는 \`#넘겨주기 대상\`
* 넘겨주기 문서 자체를 보려면 주소 뒤에 \`?noredirect=1\`
* 하위 문서는 제목에 \`/\` — 예: \`강한울/야구\`

=== 타임라인과 투표 ===

\`\`\`
:::timeline
2024-03-20 | 랑구 결성 | 태릉고 동창들이 모였다
2025-01-01 | 새해 다짐
:::

:::poll 다음 모임 메뉴는?
햄버거
치킨
:::
\`\`\`

* 투표는 로그인한 사용자만, 1인 1표 (다시 누르면 변경)

== 편집기 팁 ==

* 이미지 버튼은 커서 자리에 맞춰 알맞은 형식으로 넣어 줍니다 (표 칸 / 상자 칸 / 본문)
* \`Ctrl+Enter\` 미리보기 / \`Ctrl+S\` 저장
* 저장 전에 미리보기로 배너상자·표가 깨지지 않았는지 꼭 확인하세요

[[분류:도움말]]`

interface HelpPageSpec {
  title: string
  content: string
  summary: string
  pageSummary: string
  /** 새로 만들 때의 이름공간 (기본 help). 틀은 template — 편집기로 만든 틀처럼 반보호로 시작한다 */
  namespace?: 'help' | 'template'
}

/** 이 라우트가 최신 내용으로 맞춰 두는 안내 문서들 */
const HELP_PAGES: HelpPageSpec[] = [
  {
    title: HELP_TITLE,
    content: HELP_CONTENT,
    summary: '2026-11 말 새 문법(문단 링크·목록 단계·한글 표 지시자·각주 모으기·날짜·동영상·루비·꾸민 상자·정렬 단추)과 나무위키 바꿔 쓰기 추가',
    pageSummary: '편집기 사용법 — 배너상자, 표 안 이미지·배경 그림, 이미지 크기, 표 색상/병합 등 2026 문법 안내',
  },
  {
    title: SYNTAX_DOC_TITLE,
    content: SYNTAX_DOC,
    summary: '링크·목록 단계·인용 묶기·한글 표 지시자·정렬 단추·그림 옵션·꾸민 상자·날짜·동영상·루비·문단 넘겨주기·글자 그대로와 주석',
    pageSummary: '이랑위키 문법 레퍼런스 — 글자 꾸미기, 링크, 이미지, 표, 각주, 틀과 상자',
  },
  {
    title: GUIDE_DOC_TITLE,
    content: GUIDE_DOC,
    summary: '자주 쓰는 문법 표에 문단 링크와 목록 단계 추가',
    pageSummary: '처음 오신 분을 위한 이랑위키 사용 안내',
  },
  {
    // 기능 레퍼런스의 「틀」 문단이 부르는 예시 틀
    title: PLAYER_TEMPLATE_TITLE,
    content: PLAYER_TEMPLATE,
    summary: '기능 레퍼런스·문법 안내의 틀 예시',
    pageSummary: '선수 이름·등번호·포지션을 한 줄로 — 틀 사용 예시',
    namespace: 'template',
  },
  {
    title: REFERENCE_DOC_TITLE,
    content: REFERENCE_DOC,
    summary: '기존 기능과 2026-11 새 기능을 실제 모습과 원문으로 모은 레퍼런스',
    pageSummary: '이랑위키 기능을 실제로 보이는 모습으로 — 글자·링크·목록·표·그림·상자·틀·나무위키 변환',
  },
  {
    title: GAMECENTER_DOC_TITLE,
    content: GAMECENTER_DOC,
    summary: '이랑게임센터 안내 — 게임 9종, 포인트 규칙, 방 게임, 랭킹, 상점',
    pageSummary: '이랑게임센터 안내 — 게임별 하는 법과 포인트, 방 만들기, 랭킹, 상점',
  },
]

const sameList = (a: string[] | null | undefined, b: string[]) => JSON.stringify(a || []) === JSON.stringify(b)

type Db = ReturnType<typeof getDb>
type Admin = NonNullable<Awaited<ReturnType<typeof checkAdminAuth>>>

async function findPage(db: Db, title: string) {
  const [page] = await db
    .select()
    .from(wikiPages)
    .where(and(ne(wikiPages.isDeleted, true), or(eq(wikiPages.title, title), eq(wikiPages.slug, title))))
    .limit(1)
  return page
}

/**
 * 문서가 있으면 새 리비전을 쌓아 갱신하고, 없으면 help(틀은 template) 이름공간으로 만든다. 내용이 같으면 건너뛴다.
 * 분류·나가는 링크는 화면과 같은 규칙(AST)으로 본문에서 다시 계산한다 — 예전에는 처음 만들 때 ['도움말'] 로 고정돼
 * 문서 끝 `분류: … | 레퍼런스` 가 분류 목록에 반영되지 않았다.
 */
async function upsertHelpPage(db: Db, admin: Admin, spec: HelpPageSpec) {
  const page = await findPage(db, spec.title)
  const now = new Date()
  const categories = documentCategories(spec.content)
  const outgoingLinks = documentPageLinks(spec.content, spec.title).filter((title) => title !== spec.title)

  if (page) {
    if (page.content === spec.content) {
      if (sameList(page.categories, categories)) {
        return { title: spec.title, action: 'unchanged' as const, revision: page.currentRevision }
      }
      // 본문은 같고 분류만 어긋남 — 리비전 없이 분류만 맞춘다
      await db.update(wikiPages).set({ categories, outgoingLinks, updatedAt: now }).where(eq(wikiPages.id, page.id))
      return { title: spec.title, action: 'categories' as const, revision: page.currentRevision }
    }
    const newRev = page.currentRevision + 1
    await db.insert(wikiRevisions).values({
      pageId: page.id,
      revisionNumber: newRev,
      content: spec.content,
      summary: spec.summary,
      author: admin.username,
      authorId: admin.userId,
      editType: 'edit',
      isMinorEdit: false,
      isAutomated: true,
      contentLength: spec.content.length,
      sizeChange: spec.content.length - (page.content?.length || 0),
      isVerified: true,
      timestampAt: now,
    })
    await db
      .update(wikiPages)
      .set({
        content: spec.content,
        lastEditor: admin.username,
        lastEditorId: admin.userId,
        lastEditDate: now,
        lastEditSummary: spec.summary,
        currentRevision: newRev,
        edits: page.edits + 1,
        isStub: false,
        categories,
        outgoingLinks,
        updatedAt: now,
      })
      .where(eq(wikiPages.id, page.id))
    return { title: spec.title, action: 'updated' as const, revision: newRev }
  }

  const [created] = await db
    .insert(wikiPages)
    .values({
      title: spec.title,
      slug: spec.title,
      namespace: spec.namespace || 'help',
      content: spec.content,
      summary: spec.pageSummary,
      categories,
      outgoingLinks,
      creator: admin.username,
      creatorId: admin.userId,
      lastEditor: admin.username,
      lastEditorId: admin.userId,
      lastEditDate: now,
      lastEditSummary: spec.summary,
      currentRevision: 1,
      edits: 1,
      isStub: false,
      watchers: [admin.userId],
      // 편집기로 만든 틀과 같은 기본 보호 (pages API 의 틀 만들기와 같은 값)
      ...(spec.namespace === 'template'
        ? {
            protection: {
              level: 'semi' as const,
              reason: '틀 문서 기본 보호 — 여러 문서에 함께 보입니다',
              protectedBy: admin.username,
              allowedRoles: [],
            },
          }
        : {}),
    })
    .returning({ id: wikiPages.id })

  await db.insert(wikiRevisions).values({
    pageId: created.id,
    revisionNumber: 1,
    content: spec.content,
    summary: spec.summary,
    author: admin.username,
    authorId: admin.userId,
    editType: 'create',
    isMinorEdit: false,
    isAutomated: true,
    contentLength: spec.content.length,
    sizeChange: spec.content.length,
    isVerified: true,
    timestampAt: now,
  })
  return { title: spec.title, action: 'created' as const, revision: 1 }
}

/**
 * 안내 문서(편집 도움말 2026 · 문법 · 도움말 · 기능 레퍼런스 + 예시 틀)를 최신(2026-11) 내용으로 맞추는 라우트.
 * 내용이 이미 같으면 건너뛰므로 여러 번 실행해도 안전하다.
 *
 *   GET /api/admin/maintenance/help-2026            → dry-run (문서별 상태)
 *   GET /api/admin/maintenance/help-2026?confirm=1  → 반영
 */
export async function GET(request: NextRequest) {
  try {
    const admin = await checkAdminAuth(request)
    if (!admin) {
      return NextResponse.json({ success: false, error: '관리자 권한이 필요합니다.' }, { status: 403 })
    }

    const db = getDb()
    const { searchParams } = new URL(request.url)
    if (searchParams.get('confirm') !== '1') {
      const status = await Promise.all(
        HELP_PAGES.map(async (spec) => {
          const page = await findPage(db, spec.title)
          return {
            title: spec.title,
            exists: Boolean(page),
            upToDate: page?.content === spec.content && sameList(page?.categories, documentCategories(spec.content)),
            currentRevision: page?.currentRevision ?? null,
          }
        })
      )
      return NextResponse.json({
        success: true,
        applied: false,
        message: 'dry-run — ?confirm=1 로 호출하면 안내 문서를 최신 내용으로 갱신합니다.',
        pages: status,
      })
    }

    const results = []
    for (const spec of HELP_PAGES) {
      results.push(await upsertHelpPage(db, admin, spec))
    }
    const changed = results.filter((result) => result.action !== 'unchanged').length

    return NextResponse.json({
      success: true,
      applied: true,
      message: changed === 0 ? '안내 문서가 모두 최신입니다.' : `안내 문서 ${changed}개를 갱신했습니다.`,
      pages: results,
      appliedBy: admin.username,
    })
  } catch (error) {
    console.error('help-2026 갱신 오류:', error)
    return NextResponse.json(
      {
        success: false,
        error: '도움말 갱신 중 오류가 발생했습니다.',
        detail: error instanceof Error ? error.message : String(error),
      },
      { status: 500 }
    )
  }
}
