/**
 * 이랑위키 눈 장면 — 캔버스 하나에 눈송이, 쌓인 눈, 눈덩이, 눈사람을 그린다.
 *
 * React 밖에서 도는 순수 DOM 코드다. WikiSnow 가 캔버스를 넘겨 만들고, 치울 때 destroy() 를 부른다.
 * 캔버스는 클릭을 받지 않는다(pointer-events: none). 눈사람 입력은 window 에서 받아,
 * 눈이나 눈덩이를 누른 때에만 끼어든다 — 그래서 링크·단추·글 선택은 평소대로다.
 */
import { ballRadius, canStack, carve, deposit, relax, resample, stackCenters } from '@/lib/wiki/snowField'

export interface SnowSceneOptions {
  /** 눈덩이·눈사람 수가 바뀔 때 */
  onCount?: (count: { balls: number; snowmen: number }) => void
}

export interface SnowScene {
  /** 눈사람 모드 — 켜면 눈을 누르자마자 굴리기 시작한다. 꺼져 있으면 길게 눌러야 한다. */
  setBuilding(on: boolean): void
  /** 눈덩이와 눈사람을 모두 치운다. */
  clear(): void
  destroy(): void
}

interface Flake {
  x: number
  y: number
  vy: number
  r: number
  phase: number
  /** 앞쪽 눈송이만 패널 위에 내려앉는다. 뒤쪽은 지나쳐 바닥까지 간다. */
  front: boolean
}

interface Ball {
  x: number
  y: number
  r: number
  /** 지금까지 모은 눈(px²) */
  area: number
  spin: number
  vy: number
  state: 'held' | 'fall' | 'rest'
}

interface Snowman {
  x: number
  /** 공 반지름, 아래 → 위 */
  radii: number[]
  scarf: number
}

interface PanelSnow {
  left: number
  top: number
  width: number
  field: Float32Array
}

interface Spark {
  x: number
  y: number
  vx: number
  vy: number
  life: number
}

interface Pop {
  x: number
  y: number
  born: number
  text: string
}

type Target = { kind: 'snow' } | { kind: 'ball'; ball: Ball }

const SNOWMEN_KEY = 'irangwiki-snowmen'
const PANEL_SELECTOR = '.wiki-panel, .wiki-infobox'
const MAX_PANELS = 40
const MAX_BALLS = 6
const MAX_SNOWMEN = 8
const MAX_STACK = 3
const LONG_PRESS_MS = 450
const START_RADIUS = 7
/** 패널 모서리가 둥글어서 양 끝은 비워 둔다 */
const PANEL_INSET = 4
const PANEL_CAP = 9
const SCARVES = ['#d9534f', '#3a8f6b', '#e0a23c', '#5b7fd1']

const PALETTE = {
  // frontAlpha · backAlpha: 다크에서는 흰 눈송이가 글 위에서 도드라져 조금 더 옅게 그린다
  light: { flake: '#9fb3c8', snow: '#eaf1f8', edge: 'rgba(104, 132, 160, 0.65)', shade: 'rgba(104, 132, 160, 0.28)', ink: '#3a4047', frontAlpha: 0.9, backAlpha: 0.5 },
  dark: { flake: '#ffffff', snow: '#f2f6fb', edge: 'rgba(160, 185, 215, 0.5)', shade: 'rgba(110, 140, 180, 0.32)', ink: '#ffffff', frontAlpha: 0.72, backAlpha: 0.36 },
}

/** 화면을 떠났다 돌아와도 쌓인 눈이 그대로 있게 바닥 눈밭을 기억해 둔다. */
let keptGround: Float32Array | null = null

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

function loadSnowmen(width: number): Snowman[] {
  try {
    const saved = JSON.parse(window.localStorage.getItem(SNOWMEN_KEY) || '[]')
    if (!Array.isArray(saved)) return []
    return saved
      .filter(
        (item) =>
          typeof item?.x === 'number' &&
          Array.isArray(item.radii) &&
          item.radii.length >= 2 &&
          item.radii.length <= MAX_STACK &&
          item.radii.every((r: unknown) => typeof r === 'number' && r >= 4 && r <= 60)
      )
      .slice(-MAX_SNOWMEN)
      .map((item) => ({ x: clamp(item.x, 0, 1) * width, radii: item.radii, scarf: Math.abs(Number(item.scarf) || 0) % SCARVES.length }))
  } catch {
    return []
  }
}

export function createSnowScene(canvas: HTMLCanvasElement, options: SnowSceneOptions = {}): SnowScene {
  const ctx = canvas.getContext('2d')
  if (!ctx) return { setBuilding() {}, clear() {}, destroy() {} }
  const root = document.documentElement
  /** 패널을 찾을 범위 — 위키 화면 전체 */
  const scope: ParentNode = canvas.closest('.theme-surface') ?? document

  let W = 0
  let H = 0
  let dpr = 1
  let ground = new Float32Array(0)
  let groundCap = 36
  let maxBallRadius = 44
  const flakes: Flake[] = []
  const balls: Ball[] = []
  let snowmen: Snowman[] = []
  const sparks: Spark[] = []
  const pops: Pop[] = []

  let panelElements: Element[] = []
  const panelFields = new WeakMap<Element, Float32Array>()
  let panels: PanelSnow[] = []
  let topbar: Element | null = null
  let clipTop = 0

  let building = false
  let drag: { id: number; ball: Ball; lastX: number; rolling: boolean } | null = null
  let pending: { id: number; x: number; y: number; target: Target; timer: number } | null = null
  let suppressClickUntil = 0

  let raf = 0
  let last = 0
  let frameNo = 0
  let destroyed = false

  // ── 크기 ─────────────────────────────────────────────────
  const spawnFlake = (flake: Flake | null, anywhere: boolean): Flake => {
    const front = Math.random() < 0.6
    const next = flake ?? ({} as Flake)
    next.x = Math.random() * W
    next.y = anywhere ? Math.random() * H : -8 - Math.random() * 20
    next.vy = 0.6 + Math.random() * 1.1
    next.r = front ? 1.3 + Math.random() * 1.7 : 0.9 + Math.random() * 1.1
    next.phase = Math.random() * Math.PI * 2
    next.front = front
    return next
  }

  const resize = () => {
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    if (!width || !height) return
    const first = W === 0
    const previousWidth = W
    W = width
    H = height
    dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = Math.round(W * dpr)
    canvas.height = Math.round(H * dpr)

    const narrow = W < 640
    groundCap = narrow ? 22 : 36
    maxBallRadius = narrow ? 30 : 44

    if (first) {
      ground = resample(keptGround ?? new Float32Array(0), W)
      if (!keptGround) {
        // 처음부터 굴릴 눈이 조금은 있게 얇게 깔아 둔다
        for (let i = 0; i < W; i += 1) ground[i] = 4.5 + 2 * Math.sin(i / 37) + 1.4 * Math.sin(i / 11 + 1)
      }
      snowmen = loadSnowmen(W)
      report()
    } else if (previousWidth !== W) {
      ground = resample(ground, W)
      const scale = W / previousWidth
      snowmen.forEach((snowman) => (snowman.x *= scale))
      balls.forEach((ball) => (ball.x *= scale))
    }

    const wanted = clamp(Math.round((W * H) / 9000), 24, 150)
    while (flakes.length < wanted) flakes.push(spawnFlake(null, true))
    flakes.length = Math.min(flakes.length, wanted)
  }

  // ── 바닥 ─────────────────────────────────────────────────
  const column = (x: number) => clamp(Math.round(x), 0, W - 1)
  const groundY = (x: number) => H - ground[column(x)]
  const restY = (ball: { x: number; r: number }) => groundY(ball.x) - ball.r * 0.88

  // ── 패널 윗변 ─────────────────────────────────────────────
  const measure = () => {
    if (frameNo % 40 === 0) {
      panelElements = Array.from(scope.querySelectorAll(PANEL_SELECTOR)).slice(0, MAX_PANELS)
      topbar = scope.querySelector('.wiki-topbar')
    }
    clipTop = topbar ? Math.max(0, topbar.getBoundingClientRect().bottom) : 0
    panels = []
    for (const element of panelElements) {
      const rect = element.getBoundingClientRect()
      const width = Math.round(rect.width)
      // 너무 좁거나, 화면 밖이거나, 윗변이 상단 바에 가린 패널은 건너뛴다
      if (width < 80 || rect.top < clipTop + 3 || rect.top > H - 8 || rect.right < 0 || rect.left > W) continue
      let field = panelFields.get(element)
      if (!field || field.length !== width) {
        field = resample(field ?? new Float32Array(0), width)
        panelFields.set(element, field)
      }
      panels.push({ left: rect.left, top: rect.top, width, field })
    }
  }

  // ── 눈덩이와 눈사람 ───────────────────────────────────────
  const report = () => options.onCount?.({ balls: balls.length, snowmen: snowmen.length })

  const saveSnowmen = () => {
    try {
      window.localStorage.setItem(
        SNOWMEN_KEY,
        JSON.stringify(snowmen.map((snowman) => ({ x: snowman.x / W, radii: snowman.radii, scarf: snowman.scarf })))
      )
    } catch {
      /* 저장이 막혀 있으면 이번 화면에서만 남는다 */
    }
  }

  const removeBall = (ball: Ball) => {
    const index = balls.indexOf(ball)
    if (index >= 0) balls.splice(index, 1)
  }

  const burst = (x: number, y: number, count: number) => {
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2
      const speed = 0.6 + Math.random() * 2.2
      sparks.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 1.2, life: 1 })
    }
  }

  /** 떨어지던 공이 다른 공이나 눈사람 위에 얹히면 true */
  const tryStack = (ball: Ball): boolean => {
    for (const snowman of snowmen) {
      if (snowman.radii.length >= MAX_STACK) continue
      const centers = stackCenters(groundY(snowman.x), snowman.radii)
      const topY = centers[centers.length - 1]
      const topR = snowman.radii[snowman.radii.length - 1]
      if (!canStack(ball, { x: snowman.x, r: topR })) continue
      if (ball.y >= topY || ball.y + ball.r * 0.72 < topY - topR * 0.8) continue
      snowman.radii.push(ball.r)
      removeBall(ball)
      burst(snowman.x, topY - topR, 10)
      saveSnowmen()
      report()
      return true
    }
    for (const below of balls) {
      if (below === ball || below.state !== 'rest' || !canStack(ball, below)) continue
      if (ball.y >= below.y || ball.y + ball.r * 0.72 < below.y - below.r * 0.8) continue
      removeBall(ball)
      removeBall(below)
      snowmen.push({ x: below.x, radii: [below.r, ball.r], scarf: Math.floor(Math.random() * SCARVES.length) })
      if (snowmen.length > MAX_SNOWMEN) snowmen.shift()
      burst(below.x, below.y - below.r, 18)
      pops.push({ x: below.x, y: below.y - below.r * 0.8 - ball.r * 1.6 - 14, born: performance.now(), text: '눈사람 완성!' })
      saveSnowmen()
      report()
      return true
    }
    return false
  }

  /** 내려앉은 공이 다른 공·눈사람과 겹치면 옆으로 밀어 둔다 */
  const settleBeside = (ball: Ball) => {
    const others = [
      ...balls.filter((other) => other !== ball && other.state === 'rest').map((other) => ({ x: other.x, r: other.r })),
      ...snowmen.map((snowman) => ({ x: snowman.x, r: snowman.radii[0] })),
    ]
    for (const other of others) {
      const gap = (ball.r + other.r) * 0.8
      const distance = ball.x - other.x
      if (Math.abs(distance) >= gap) continue
      ball.x = clamp(other.x + (distance >= 0 ? 1 : -1) * gap, ball.r, W - ball.r)
    }
    ball.y = restY(ball)
  }

  // ── 입력 ─────────────────────────────────────────────────
  const hit = (x: number, y: number): Target | null => {
    for (let i = balls.length - 1; i >= 0; i -= 1) {
      const ball = balls[i]
      if (ball.state !== 'held' && Math.hypot(x - ball.x, y - ball.y) <= ball.r + 8) return { kind: 'ball', ball }
    }
    const height = ground[column(x)]
    // 눈사람 모드에서는 바닥 가까이만 눌러도 잡히게 넉넉히 본다
    if (building) return y >= H - Math.max(height, 12) - 10 ? { kind: 'snow' } : null
    return height >= 2 && y >= H - height - 3 ? { kind: 'snow' } : null
  }

  const begin = (id: number, x: number, target: Target) => {
    let ball: Ball
    if (target.kind === 'ball') {
      ball = target.ball
    } else {
      if (balls.length >= MAX_BALLS) balls.shift()
      const r = START_RADIUS
      ball = { x: clamp(x, r, W - r), y: 0, r, area: Math.PI * r * r, spin: 0, vy: 0, state: 'held' }
      ball.y = restY(ball)
      balls.push(ball)
      report()
    }
    ball.state = 'held'
    ball.vy = 0
    drag = { id, ball, lastX: ball.x, rolling: true }
    root.classList.add('wiki-snow-rolling')
    window.getSelection()?.removeAllRanges()
    try {
      // 창 밖으로 끌고 나가도 놓는 순간을 놓치지 않게
      root.setPointerCapture(id)
    } catch {
      /* 이미 끝난 포인터 */
    }
  }

  const move = (x: number, y: number) => {
    if (!drag) return
    const { ball } = drag
    const nextX = clamp(x, ball.r, W - ball.r)
    // 바닥 가까이에서는 굴리고, 들어 올리면 손에 든 채로 옮긴다
    const nearGround = y >= groundY(nextX) - ball.r * 1.9 - 14
    if (nearGround) {
      const from = Math.round(drag.lastX)
      const to = Math.round(nextX)
      if (from !== to && ball.r < maxBallRadius) {
        const taken = carve(ground, from + Math.sign(to - from), to, 0.7)
        relax(ground, Math.min(from, to) - 10, Math.max(from, to) + 10)
        ball.area += taken * 1.15
        ball.r = ballRadius(ball.area, maxBallRadius)
      }
      ball.spin += (nextX - ball.x) / Math.max(ball.r, 1)
      ball.x = nextX
      ball.y = restY(ball)
    } else {
      ball.x = nextX
      ball.y = Math.max(ball.r, y)
    }
    drag.lastX = nextX
    drag.rolling = nearGround
  }

  const end = () => {
    if (pending) {
      window.clearTimeout(pending.timer)
      pending = null
    }
    if (!drag) return
    const { ball, id, rolling } = drag
    drag = null
    root.classList.remove('wiki-snow-rolling')
    try {
      root.releasePointerCapture(id)
    } catch {
      /* 이미 풀린 포인터 */
    }
    if (rolling) {
      ball.state = 'rest'
      settleBeside(ball)
    } else {
      ball.state = 'fall'
      ball.vy = 0
    }
    // 끌다 놓은 자리의 링크가 눌리지 않게
    suppressClickUntil = performance.now() + 350
  }

  const onPointerDown = (event: PointerEvent) => {
    if (drag || pending || !event.isPrimary) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    const element = event.target as Element | null
    if (element?.closest?.('[data-snow-tools], input, textarea, select, [contenteditable="true"]')) return
    const target = hit(event.clientX, event.clientY)
    if (!target) return
    if (building) {
      event.preventDefault()
      begin(event.pointerId, event.clientX, target)
      return
    }
    const { pointerId: id, clientX: x, clientY: y } = event
    const timer = window.setTimeout(() => {
      pending = null
      navigator.vibrate?.(10)
      begin(id, x, target)
    }, LONG_PRESS_MS)
    pending = { id, x, y, target, timer }
  }

  const onPointerMove = (event: PointerEvent) => {
    if (pending && event.pointerId === pending.id && Math.hypot(event.clientX - pending.x, event.clientY - pending.y) > 10) {
      window.clearTimeout(pending.timer)
      pending = null
    }
    if (!drag || event.pointerId !== drag.id) return
    // 창 밖에서 단추를 놓고 돌아온 마우스
    if (event.pointerType === 'mouse' && event.buttons === 0) {
      end()
      return
    }
    move(event.clientX, event.clientY)
  }

  const onPointerUp = (event: PointerEvent) => {
    if ((drag && event.pointerId === drag.id) || (pending && event.pointerId === pending.id)) end()
  }

  /** 눈사람 모드에서 눈을 누를 때 글이 선택되거나 그림이 끌려 나오지 않게 */
  const onMouseDown = (event: MouseEvent) => {
    if (drag) event.preventDefault()
    else if (!building || event.button !== 0) return
    else if ((event.target as Element | null)?.closest?.('[data-snow-tools]')) return
    else if (hit(event.clientX, event.clientY)) event.preventDefault()
  }
  const onTouchMove = (event: TouchEvent) => {
    if (drag && event.cancelable) event.preventDefault()
  }
  const onClick = (event: MouseEvent) => {
    if (performance.now() >= suppressClickUntil) return
    if ((event.target as Element | null)?.closest?.('[data-snow-tools]')) return
    event.preventDefault()
    event.stopPropagation()
  }
  const blockWhileDragging = (event: Event) => {
    if (drag) event.preventDefault()
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') end()
  }

  // ── 한 프레임 ─────────────────────────────────────────────
  const step = (dt: number, now: number) => {
    const wind = Math.sin(now / 7000) * 0.25
    for (const flake of flakes) {
      const previousY = flake.y
      flake.y += flake.vy * dt
      flake.x += (Math.sin(now / 1100 + flake.phase) * 0.35 + wind) * dt
      if (flake.x < -6) flake.x += W + 12
      else if (flake.x > W + 6) flake.x -= W + 12

      let landed = false
      if (flake.front) {
        for (const panel of panels) {
          const local = flake.x - panel.left
          if (local < PANEL_INSET || local > panel.width - PANEL_INSET) continue
          const surface = panel.top - panel.field[Math.floor(local)]
          if (previousY <= surface && flake.y >= surface) {
            deposit(panel.field, local, 1.2, PANEL_CAP)
            landed = true
            break
          }
        }
      }
      if (!landed && flake.y >= groundY(flake.x)) {
        deposit(ground, flake.x, 2.4, groundCap)
        landed = true
      }
      if (landed) spawnFlake(flake, false)
    }

    for (const ball of [...balls]) {
      if (ball.state === 'rest') {
        ball.y += (restY(ball) - ball.y) * 0.2
      } else if (ball.state === 'fall') {
        // 너무 빨라져 아래 공을 뚫고 지나가지 않게
        ball.vy = Math.min(11, ball.vy + 0.55 * dt)
        ball.y += ball.vy * dt
        if (tryStack(ball)) continue
        if (ball.y >= restY(ball)) {
          ball.state = 'rest'
          ball.vy = 0
          settleBeside(ball)
          burst(ball.x, ball.y + ball.r * 0.8, 5)
        }
      }
    }

    for (let i = sparks.length - 1; i >= 0; i -= 1) {
      const spark = sparks[i]
      spark.x += spark.vx * dt
      spark.y += spark.vy * dt
      spark.vy += 0.09 * dt
      spark.life -= 0.022 * dt
      if (spark.life <= 0) sparks.splice(i, 1)
    }
    while (pops.length && now - pops[0].born > 1600) pops.shift()
  }

  const drawFlakes = (front: boolean, color: string, alpha: number) => {
    ctx.globalAlpha = alpha
    ctx.fillStyle = color
    ctx.beginPath()
    for (const flake of flakes) {
      if (flake.front !== front) continue
      ctx.moveTo(flake.x + flake.r, flake.y)
      ctx.arc(flake.x, flake.y, flake.r, 0, Math.PI * 2)
    }
    ctx.fill()
    ctx.globalAlpha = 1
  }

  const drawBall = (x: number, y: number, r: number, spin: number, palette: (typeof PALETTE)['light']) => {
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fillStyle = palette.snow
    ctx.fill()
    ctx.lineWidth = 1
    ctx.strokeStyle = palette.edge
    ctx.stroke()
    // 아래쪽 그늘
    ctx.beginPath()
    ctx.arc(x, y, r * 0.82, 0.25, Math.PI - 0.55)
    ctx.lineWidth = Math.max(1, r * 0.14)
    ctx.strokeStyle = palette.shade
    ctx.stroke()
    // 굴러가는 게 보이도록 눈 알갱이 몇 개
    ctx.fillStyle = palette.shade
    for (let k = 0; k < 3; k += 1) {
      const angle = spin + k * 2.1
      ctx.beginPath()
      ctx.arc(x + Math.cos(angle) * r * 0.5, y + Math.sin(angle) * r * 0.5, Math.max(0.8, r * 0.07), 0, Math.PI * 2)
      ctx.fill()
    }
  }

  const drawSnowman = (snowman: Snowman, palette: (typeof PALETTE)['light']) => {
    const { x, radii } = snowman
    const centers = stackCenters(groundY(x), radii)
    const top = radii.length - 1
    const body = Math.max(0, top - 1)

    // 팔 — 몸통 뒤에 꽂힌 나뭇가지
    const armR = radii[body]
    const armY = centers[body] - armR * 0.15
    ctx.strokeStyle = '#7a5a3a'
    ctx.lineWidth = Math.max(1.2, armR * 0.09)
    ctx.lineCap = 'round'
    for (const side of [-1, 1]) {
      const startX = x + side * armR * 0.8
      const endX = startX + side * armR * 0.95
      const endY = armY - armR * 0.6
      ctx.beginPath()
      ctx.moveTo(startX, armY)
      ctx.lineTo(endX, endY)
      ctx.moveTo(startX + side * armR * 0.6, armY - armR * 0.38)
      ctx.lineTo(startX + side * armR * 0.68, armY - armR * 0.75)
      ctx.stroke()
    }

    radii.forEach((r, index) => drawBall(x, centers[index], r, 0.6 + index, palette))

    // 단추
    ctx.fillStyle = '#2b2f36'
    for (const offset of [-0.3, 0.15]) {
      ctx.beginPath()
      ctx.arc(x, centers[body] + radii[body] * offset, Math.max(1.1, radii[body] * 0.08), 0, Math.PI * 2)
      ctx.fill()
    }

    // 목도리 — 머리와 몸통 사이
    const headR = radii[top]
    const neckY = centers[top] + headR * 0.78
    ctx.fillStyle = SCARVES[snowman.scarf]
    ctx.beginPath()
    ctx.ellipse(x, neckY, headR * 0.86, Math.max(2, headR * 0.24), 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillRect(x + headR * 0.3, neckY, Math.max(3, headR * 0.3), headR * 0.75)

    // 얼굴
    const headY = centers[top]
    ctx.fillStyle = '#2b2f36'
    for (const side of [-1, 1]) {
      ctx.beginPath()
      ctx.arc(x + side * headR * 0.34, headY - headR * 0.22, Math.max(1.2, headR * 0.11), 0, Math.PI * 2)
      ctx.fill()
    }
    for (let k = -2; k <= 2; k += 1) {
      ctx.beginPath()
      ctx.arc(x + k * headR * 0.17, headY + headR * 0.42 - Math.abs(k) * headR * 0.07, Math.max(0.8, headR * 0.055), 0, Math.PI * 2)
      ctx.fill()
    }
    // 당근 코
    ctx.fillStyle = '#f08a24'
    ctx.beginPath()
    ctx.moveTo(x, headY - headR * 0.06)
    ctx.lineTo(x + headR * 0.8, headY + headR * 0.1)
    ctx.lineTo(x, headY + headR * 0.2)
    ctx.closePath()
    ctx.fill()
  }

  const draw = (now: number) => {
    const palette = root.dataset.wikiColor === 'dark' ? PALETTE.dark : PALETTE.light
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, W, H)

    drawFlakes(false, palette.flake, palette.backAlpha)

    // 패널 위에 얹힌 눈 — 상단 바 아래로만 그린다
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, clipTop, W, H - clipTop)
    ctx.clip()
    ctx.fillStyle = palette.snow
    ctx.strokeStyle = palette.edge
    ctx.lineWidth = 1
    for (const panel of panels) {
      const end = panel.width - PANEL_INSET
      const outline = new Path2D()
      const base = panel.top + 1
      outline.moveTo(panel.left + PANEL_INSET, base)
      let tallest = 0
      for (let i = PANEL_INSET; i <= end; i += 2) {
        // 양 끝으로 갈수록 낮아져 둥글게 끝난다
        const taper = Math.min(1, Math.sqrt(Math.min(i - PANEL_INSET, end - i) / 12))
        const height = panel.field[i] * taper
        if (height > tallest) tallest = height
        outline.lineTo(panel.left + i, base - height)
      }
      outline.lineTo(panel.left + end, base)
      if (tallest < 0.7) continue
      ctx.fill(outline)
      ctx.stroke(outline)
    }
    ctx.restore()

    snowmen.forEach((snowman) => drawSnowman(snowman, palette))
    for (const ball of balls) if (ball.state !== 'held') drawBall(ball.x, ball.y, ball.r, ball.spin, palette)

    // 바닥에 쌓인 눈 — 눈덩이 밑동을 덮어 눈에 묻힌 것처럼 보이게 나중에 그린다
    ctx.beginPath()
    ctx.moveTo(0, H + 2)
    for (let x = 0; x < W; x += 2) ctx.lineTo(x, H - ground[x])
    ctx.lineTo(W, H - ground[W - 1])
    ctx.lineTo(W, H + 2)
    ctx.closePath()
    ctx.fillStyle = palette.snow
    ctx.fill()
    ctx.strokeStyle = palette.edge
    ctx.lineWidth = 1
    ctx.stroke()

    drawFlakes(true, palette.flake, palette.frontAlpha)

    if (drag) drawBall(drag.ball.x, drag.ball.y, drag.ball.r, drag.ball.spin, palette)

    ctx.fillStyle = palette.flake
    for (const spark of sparks) {
      ctx.globalAlpha = Math.max(0, spark.life)
      ctx.beginPath()
      ctx.arc(spark.x, spark.y, 1.6, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1

    if (pops.length) {
      ctx.font = "600 13px 'Pretendard', system-ui, sans-serif"
      ctx.textAlign = 'center'
      ctx.fillStyle = palette.ink
      for (const pop of pops) {
        const age = (now - pop.born) / 1600
        ctx.globalAlpha = Math.max(0, 1 - age * age)
        ctx.fillText(pop.text, clamp(pop.x, 50, W - 50), Math.max(clipTop + 16, pop.y - age * 26))
      }
      ctx.globalAlpha = 1
    }
  }

  const frame = (now: number) => {
    if (destroyed) return
    raf = requestAnimationFrame(frame)
    const dt = Math.min(50, now - last) / (1000 / 60)
    last = now
    if (!W) return
    measure()
    step(dt, now)
    draw(now)
    frameNo += 1
  }

  const start = () => {
    cancelAnimationFrame(raf)
    last = performance.now()
    raf = requestAnimationFrame(frame)
  }
  const onVisibility = () => {
    if (document.hidden) {
      cancelAnimationFrame(raf)
      end()
    } else {
      start()
    }
  }

  // ── 시작 ─────────────────────────────────────────────────
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()

  const capture = { capture: true }
  window.addEventListener('pointerdown', onPointerDown, capture)
  window.addEventListener('pointermove', onPointerMove, capture)
  window.addEventListener('pointerup', onPointerUp, capture)
  window.addEventListener('pointercancel', onPointerUp, capture)
  window.addEventListener('mousedown', onMouseDown, capture)
  window.addEventListener('click', onClick, capture)
  window.addEventListener('touchmove', onTouchMove, { capture: true, passive: false })
  window.addEventListener('contextmenu', blockWhileDragging, capture)
  window.addEventListener('selectstart', blockWhileDragging, capture)
  window.addEventListener('dragstart', blockWhileDragging, capture)
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('blur', end)
  document.addEventListener('visibilitychange', onVisibility)
  if (!document.hidden) start()

  return {
    setBuilding(on) {
      building = on
      if (!on && pending) end()
    },
    clear() {
      end()
      balls.length = 0
      snowmen = []
      saveSnowmen()
      report()
    },
    destroy() {
      destroyed = true
      end()
      cancelAnimationFrame(raf)
      observer.disconnect()
      window.removeEventListener('pointerdown', onPointerDown, capture)
      window.removeEventListener('pointermove', onPointerMove, capture)
      window.removeEventListener('pointerup', onPointerUp, capture)
      window.removeEventListener('pointercancel', onPointerUp, capture)
      window.removeEventListener('mousedown', onMouseDown, capture)
      window.removeEventListener('click', onClick, capture)
      window.removeEventListener('touchmove', onTouchMove, capture)
      window.removeEventListener('contextmenu', blockWhileDragging, capture)
      window.removeEventListener('selectstart', blockWhileDragging, capture)
      window.removeEventListener('dragstart', blockWhileDragging, capture)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('blur', end)
      document.removeEventListener('visibilitychange', onVisibility)
      if (W) keptGround = ground
    },
  }
}
