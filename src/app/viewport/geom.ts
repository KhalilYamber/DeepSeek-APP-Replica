/**
 * 视口判定的纯函数层：只吃读数，吐结论，不碰 DOM。
 *
 * 术语：
 * - **布局视口**（`innerHeight`）：CSS 里 `100vh` 对应的那块。
 * - **视觉视口**（`visualViewport`）：键盘弹起后真正能看见的那块；iOS 上只有它变小。
 * - **键盘占位**（`keyboardInset`）：键盘从布局视口底部吃掉了多少。
 *
 * 公式来自 elizaOS 的聊天浮层实现（`ContinuousChatOverlay.tsx`）：
 * `keyboardInset = max(0, innerHeight - visualViewport.height - offsetTop)`。
 * 减去 `offsetTop` 是因为视觉视口可能被整体推下去，推下去的那一截不算键盘。
 */

import type { ViewportReading } from './read.js'

export type { ViewportReading }

/** 宿主是否如实上报 `offsetTop`，由 `calibrate.ts` 在真机上测出来 */
export type Calibration = 'trusted' | 'untrusted' | 'unknown'

export type ViewportMode =
  /** 缩放进行中：保持现状 */
  | 'keep'
  /** 没有键盘：帧按布局视口取全高 */
  | 'idle'
  /** 帧贴着视觉视口（高度 = 视觉视口，顶部让出平移量） */
  | 'shrink'
  /** 帧按布局视口取全高，输入区按键盘占位抬起来（偏移不可信时的退路） */
  | 'lift'

export type ViewportDecision = {
  mode: ViewportMode
  /** 帧的目标高度（px），`keep` 时不写 */
  height?: number
  /** 帧的目标顶部偏移（px），`keep` 时不写 */
  top?: number
  /** 输入区要抬起来的高度（px），只有 lift 模式非 0 */
  lift?: number
}

/** 键盘最小高度：低于这个数不当作键盘，避免被地址栏、工具栏的小幅变化带着跑 */
export const KEYBOARD_MIN_INSET = 120
/** 视觉视口低于布局视口的这个比例，才认为键盘真的弹出来了 */
const KEYBOARD_TRIGGER_RATIO = 0.75
/** 低于这个比例说明读数是坏的（旧内核会报 0 或极小值） */
const MIN_HEIGHT_RATIO = 0.25

const finite = (value: number | undefined): value is number =>
  typeof value === 'number' && Number.isFinite(value)

/** 键盘从布局视口底部吃掉了多少 px；读数不可信时返回 0 */
export const keyboardInset = (reading: ViewportReading): number => {
  const { innerHeight, visualHeight, offsetTop } = reading
  if (!finite(innerHeight) || !finite(visualHeight)) {
    return 0
  }
  const pan = finite(offsetTop) ? Math.max(0, offsetTop) : 0
  return Math.max(0, Math.round(innerHeight - visualHeight - pan))
}

/**
 * 这一帧该怎么摆。
 *
 * 判定顺序（每一步都对应一种真机行为）：
 * 1. 缩放中 → 不动；
 * 2. 读数坏了（0 / NaN / 小得不可能是键盘）→ 交回 CSS；
 * 3. 没有键盘 → `idle`；
 * 4. 有键盘且偏移可信 → `shrink`；
 * 5. 有键盘但偏移不可信、或键盘把布局视口也一起压矮了 → `lift`。
 */
export const resolveViewport = (
  reading: ViewportReading,
  calibration: Calibration = 'unknown'
): ViewportDecision => {
  const { innerHeight, visualHeight, offsetTop, scale } = reading

  if (finite(scale) && scale !== 1) {
    return { mode: 'keep' }
  }
  if (!finite(innerHeight) || innerHeight <= 0) {
    return { mode: 'idle' }
  }
  if (!finite(visualHeight) || visualHeight <= 0) {
    return { mode: 'idle' }
  }

  const inset = keyboardInset(reading)
  const shrunk = visualHeight <= innerHeight * KEYBOARD_TRIGGER_RATIO
  const keyboardUp = inset >= KEYBOARD_MIN_INSET || shrunk

  if (!keyboardUp) {
    return { mode: 'idle' }
  }

  // 读数不可能成立：丢弃，别照着写
  if (visualHeight < innerHeight * MIN_HEIGHT_RATIO) {
    return { mode: 'idle' }
  }

  const pan = finite(offsetTop) ? Math.round(offsetTop) : 0
  const height = Math.round(visualHeight)
  const room = Math.round(innerHeight) - height
  const clampedTop = Math.min(Math.max(pan, 0), room)

  // 键盘弹着，但布局视口没被压矮、视觉视口也没怎么缩：多半是外壳没把键盘算进视口，
  // 只能按键盘占位把输入区抬起来
  if (!shrunk) {
    return { mode: 'lift', height: Math.round(innerHeight), top: 0, lift: inset }
  }

  if (calibration === 'untrusted') {
    return { mode: 'lift', height: Math.round(innerHeight), top: 0, lift: inset }
  }

  return { mode: 'shrink', height, top: clampedTop }
}

/** 从一份读数里判断键盘是否弹着（与 `resolveViewport` 同一门槛，避免两套判据打架） */
export const isKeyboardUp = (reading: ViewportReading): boolean =>
  keyboardInset(reading) >= KEYBOARD_MIN_INSET

/**
 * 宿主可信度标定：**这个宿主报的 `offsetTop` 可不可信？**
 *
 * 不可信时不能用「帧钉到视觉视口」（顶部会算错），要退到 lift 模式按键盘占位抬输入区。
 * 判据来自一个 2×2 的标记：把它摆在「按上报偏移应当出现的位置」，再用
 * `document.elementFromPoint(1, 1)` 点左上角那一格——命中说明偏移是真的。
 *
 * 判不出来一律 `unknown`，调用方保持现状，绝不据此乱切模式。
 */
export type CalibrationSample = {
  keyboardUp: boolean
  reportedOffsetTop: number
  markerHit: boolean
}

export const decideCalibration = (sample: CalibrationSample): Calibration => {
  if (!sample.keyboardUp) {
    return 'unknown'
  }
  // 报的偏移本来就接近 0：标记就在原点，命中说明一致，但说明不了它会不会漏报平移。
  // 只有「明显有键盘、报告说没平移、标记却没被命中」才是硬证据——那正是漏报平移的样子。
  if (sample.reportedOffsetTop <= 2) {
    return sample.markerHit ? 'unknown' : 'untrusted'
  }
  return sample.markerHit ? 'trusted' : 'untrusted'
}

/**
 * 键盘收起时要不要主动把输入框的焦点放掉。
 *
 * 真机复现（2026-12-01 作者 iPad）：焦点留在输入框里时再次点它，键盘会带着大片空白弹出；
 * 从别处把焦点移进来就正常。差别只在「有没有发生一次真正的焦点切换」，所以收起时主动失焦，
 * 下次点击就退回那条正常路径。
 *
 * 只在「键盘从上一次的开→关」这个转变上做，平时不动焦点。
 *
 * 2026-12-02 Android 16 真机：adjustResize + interactive-widget=resizes-content 会让布局视口
 * 跟着键盘一起变矮。键盘弹起的过程中，视觉视口先缩、布局视口后缩，两帧拼起来正好是
 * 「占位从有到无」——被误判成键盘收起，于是 blur 把刚弹出来的键盘又关了。
 * 所以再加一道：**键盘收起必须不是布局视口变化造成的**（iPad 收键盘时 innerHeight 不变）。
 */
export type FocusDropInput = {
  keyboardUp: boolean
  wasKeyboardUp: boolean
  /** 当前焦点是不是本帧内部的可编辑元素 */
  activeEditableInside: boolean
  /** 相对上一帧，布局视口高度是否变化超过 2px */
  layoutResized: boolean
  /** 这台宿主是否出现过「键盘弹起的同时布局视口被压矮」（Android adjustResize 一类） */
  hostResizesLayout: boolean
}

export const shouldDropFocus = (input: FocusDropInput): boolean =>
  input.wasKeyboardUp &&
  !input.keyboardUp &&
  input.activeEditableInside &&
  !input.layoutResized &&
  !input.hostResizesLayout

/**
 * 键盘出现的同时，布局视口是不是被压矮了至少一个键盘高度。
 *
 * Android 16 真机（2026-12-02）的读数：inner 从 787 掉到 504，键盘收起前后视觉视口报 222 → 505。
 * 收敛那一帧 inner 不再变化，layoutResized 看不见它，于是「视觉视口回到全高」被误读成键盘收起。
 * 判据放在宿主这一层：只要键盘参与时布局视口被压矮过，就记下这台宿主的性格，之后不再靠单帧猜。
 */
export type LayoutResizeSample = {
  keyboardUp: boolean
  wasKeyboardUp: boolean
  /** 上一帧的布局视口高度；首帧没有 */
  previousInnerHeight?: number
  innerHeight: number
}

export const resizesLayoutForKeyboard = (sample: LayoutResizeSample): boolean =>
  (sample.keyboardUp || sample.wasKeyboardUp) &&
  typeof sample.previousInnerHeight === 'number' &&
  Number.isFinite(sample.previousInnerHeight) &&
  sample.previousInnerHeight - sample.innerHeight >= KEYBOARD_MIN_INSET

/**
 * 帧高度要写成的内联值。
 *
 * 为什么单列成纯函数：0.4.25 在这里犯过一次错——`innerHeight` 读数坏掉（0 / NaN）时仍写 `0px`，
 * 整帧塌成 0、整屏空白。规矩只有一条：**读数不可信时返回空串**（清掉内联值、退回 CSS 兜底），
 * 绝不把 0 或 NaN 写进样式。
 */
export const frameHeightStyle = (height: number): string => {
  if (!Number.isFinite(height)) {
    return ''
  }
  // 判护栏要看取整之后的值：0.4px 取整成 0，写进样式同样是把帧压没
  const rounded = Math.round(height)
  return rounded > 0 ? `${rounded}px` : ''
}

/**
 * 标定标记在帧内的纵坐标。
 *
 * 标记要落在**视觉视口**左上角，而帧自己可能已经被钉在 `top = offsetTop` 上。
 * 0.4.25 就是忘了扣这一层，标记落到两倍偏移处，命中测试必然失败，
 * 真机上一旦平移就会把可信的偏移误判成不可信。
 */
export const markerOffsetInFrame = (offsetTop: number, frameTop: number): number => {
  const offset = Number.isFinite(offsetTop) ? offsetTop : 0
  const base = Number.isFinite(frameTop) ? frameTop : 0
  return Math.max(0, Math.round(offset - base))
}
