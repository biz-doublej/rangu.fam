/**
 * 쌓인 눈의 계산 — 화면에 그리는 일과 떼어 둔 순수 함수들.
 *
 * 눈밭은 가로 1px 마다 눈 높이(px)를 담은 Float32Array 하나다.
 * 화면 바닥도, 패널 윗변도 같은 모양의 눈밭을 하나씩 가진다.
 */

/** 눈송이 하나가 떨어질 때 좌우로 퍼지는 모양 */
const KERNEL = [0.2, 0.5, 0.85, 1, 0.85, 0.5, 0.2]
const KERNEL_REACH = (KERNEL.length - 1) / 2

/** 이웃한 칸의 높이 차가 이보다 크면 눈이 흘러내린다 */
const MAX_SLOPE = 1.5
/** 흘러내림을 살피는 범위(떨어진 자리 좌우) */
const RELAX_REACH = 16

/** x 자리에 눈을 얹는다. cap 에 가까울수록 덜 쌓이고, cap 을 넘지 않는다. */
export function deposit(field: Float32Array, x: number, amount: number, cap: number): void {
  const center = Math.round(x)
  const last = field.length - 1
  if (last < 0 || center < -KERNEL_REACH || center > last + KERNEL_REACH) return

  for (let k = 0; k < KERNEL.length; k += 1) {
    const i = center + k - KERNEL_REACH
    if (i < 0 || i > last) continue
    const room = 1 - field[i] / cap
    if (room <= 0) continue
    field[i] = Math.min(cap, field[i] + amount * KERNEL[k] * room)
  }
  relax(field, center - RELAX_REACH, center + RELAX_REACH)
}

/** 가파른 곳의 눈을 낮은 쪽으로 옮긴다. 양쪽으로 한 번씩 훑는다. */
export function relax(field: Float32Array, from: number, to: number): void {
  const start = Math.max(0, from)
  const end = Math.min(field.length - 1, to)
  const settle = (i: number) => {
    const diff = field[i] - field[i + 1]
    const excess = Math.abs(diff) - MAX_SLOPE
    if (excess <= 0) return
    const moved = (excess / 2) * Math.sign(diff)
    field[i] -= moved
    field[i + 1] += moved
  }
  for (let i = start; i < end; i += 1) settle(i)
  for (let i = end - 1; i >= start; i -= 1) settle(i)
}

/**
 * 눈덩이가 지나간 칸(fromX ~ toX)에서 눈을 걷어 낸다.
 * 각 칸 높이의 fraction 만큼 가져가고, 걷어 낸 양(px²)을 돌려준다.
 */
export function carve(field: Float32Array, fromX: number, toX: number, fraction: number): number {
  const last = field.length - 1
  if (last < 0) return 0
  const start = Math.max(0, Math.round(Math.min(fromX, toX)))
  const end = Math.min(last, Math.round(Math.max(fromX, toX)))
  let taken = 0
  for (let i = start; i <= end; i += 1) {
    const amount = field[i] * fraction
    field[i] -= amount
    taken += amount
  }
  return taken
}

/** 모은 눈의 양(px²)으로 눈덩이 반지름을 구한다. */
export function ballRadius(area: number, maxRadius: number): number {
  return Math.min(maxRadius, Math.sqrt(Math.max(0, area) / Math.PI))
}

export interface BallShape {
  x: number
  r: number
}

/** top 을 below 위에 올릴 수 있는지 — 위의 공이 더 크지 않고, 바로 위에 놓였을 때만. */
export function canStack(top: BallShape, below: BallShape): boolean {
  return top.r <= below.r * 1.05 && Math.abs(top.x - below.x) <= below.r * 0.85
}

/** 바닥 높이와 공 반지름들(아래→위)로 각 공의 중심 y 를 구한다. 공은 서로 조금씩 묻힌다. */
export function stackCenters(groundY: number, radii: readonly number[]): number[] {
  const centers: number[] = []
  radii.forEach((r, index) => {
    centers.push(index === 0 ? groundY - r * 0.88 : centers[index - 1] - radii[index - 1] * 0.8 - r * 0.72)
  })
  return centers
}

/** 창 폭이 바뀌었을 때 눈밭을 새 폭에 맞춘다. 쌓인 모양은 그대로 늘이거나 줄인다. */
export function resample(field: Float32Array, width: number): Float32Array {
  const next = new Float32Array(Math.max(0, width))
  if (field.length === 0 || next.length === 0) return next
  const scale = field.length / next.length
  for (let i = 0; i < next.length; i += 1) {
    next[i] = field[Math.min(field.length - 1, Math.floor(i * scale))]
  }
  return next
}
