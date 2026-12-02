import {
  decideCalibration,
  frameHeightStyle,
  isKeyboardUp,
  markerOffsetInFrame,
  resolveViewport,
  resizesLayoutForKeyboard,
  shouldDropFocus,
} from './geom.js'
import type { Calibration, ViewportDecision, ViewportReading } from './geom.js'
import { readViewport } from './read.js'
import { logDiagnostic } from '../../services/diagnostics.js'

/**
 * 视觉视口的单例运行时。
 *
 * 职责只有三件：订阅事件、算一次结论、把结论写成样式。判定逻辑全在 `geom.ts`（纯函数），
 * 这里不做任何判断，这样真机出问题时可以先怀疑读数、再怀疑接线，不必三处一起猜。
 *
 * 写法上抄的是 elizaOS 聊天浮层的思路（键盘占位 = 布局视口 − 视觉视口 − 平移量），
 * 并补了它没有的一步：**标定宿主是否如实上报平移**，不可信时退到「抬起输入区」。
 */

export type ViewportSnapshot = {
  reading: ViewportReading
  decision: ViewportDecision
  calibration: Calibration
  at: number
}

/** 复核间隔：不少内核收键盘时既不发 resize 也不发 focusout */
const WATCH_MS = 500
/** 键盘动画大约这么久，标定放在动画之后 */
const CALIBRATE_DELAY_MS = 320

let frame: HTMLElement | null = null
let snapshot: ViewportSnapshot | null = null
let calibration: Calibration = 'unknown'
let watchTimer = 0
let rafId = 0
let calibrateTimer = 0
let detachEvents: (() => void) | null = null
/** 这台宿主会不会在键盘弹起时把布局视口一起压矮（Android adjustResize 一类），会的话永不主动失焦 */
let hostResizesLayout = false

const setStyle = (name: string, value: string) => {
  if (!frame) {
    return
  }
  if (frame.style.getPropertyValue(name) === value) {
    return
  }
  if (value) {
    frame.style.setProperty(name, value)
    return
  }
  frame.style.removeProperty(name)
}

/**
 * 三个值各有一个消费者：
 * - 内联 `height`：唯一真正决定高度的东西，硬兜底（「高度依赖 dvh 塌成 0」那条路）。
 * - `--app-viewport-height`：输入框的 `max-height` 在用它。
 * - `--kb-inset`：lift 模式下抬起输入区用。
 *
 * 读数坏掉时（`innerHeight` 为 0 / NaN）**必须清掉内联值**，不能写 `0px`：
 * 写 0 等于把整帧压没，整屏空白；清掉之后至少还能退回 CSS 的兜底高度。
 */
const writeFrame = (height: number, top: number, lift: number) => {
  const heightStyle = frameHeightStyle(height)
  setStyle('height', heightStyle)
  setStyle('--app-viewport-height', heightStyle)
  setStyle('--kb-inset', lift > 0 ? `${Math.round(lift)}px` : '0px')
  if (frame) {
    frame.style.top = Number.isFinite(top) ? `${Math.round(top)}px` : '0px'
  }
}

/** 标记要摆在「按上报偏移应当出现的位置」——注意是**视觉视口**的左上角，要扣掉帧自身的 top */
const markerTopInside = (offsetTop: number): number =>
  markerOffsetInFrame(offsetTop, frame ? Number.parseFloat(frame.style.top) || 0 : 0)

/**
 * 标记摆在「按上报偏移应当出现的位置」，用左上角那一格去点它。
 *
 * 三态：命中 → 偏移可信；命中的是本帧内部的其他元素 → 偏移不可信；
 * 命中的是**本帧之外**的东西（弹窗、遮罩、Toast）→ 这一格被挡住了，测不了，返回 null。
 * 最后这条是必须的：设置弹窗、使用前须知这类遮罩都盖在左上角，误判一次就会把整台设备
 * 切到 lift 模式。
 */
const probeMarkerHit = (offsetTop: number): boolean | null => {
  if (!frame || typeof document.elementFromPoint !== 'function') {
    return null
  }
  const marker = document.createElement('div')
  marker.setAttribute('data-viewport-marker', '')
  const top = markerTopInside(offsetTop)
  marker.style.cssText = `position:absolute;left:0;top:${top}px;width:2px;height:2px;z-index:2147483647;pointer-events:auto;background:transparent`
  frame.appendChild(marker)
  const hit = document.elementFromPoint(1, 1)
  marker.remove()
  if (hit === marker) {
    return true
  }
  if (hit && frame.contains(hit)) {
    return false
  }
  return null
}

const recalibrate = () => {
  const reading = readViewport()
  const hit = probeMarkerHit(Math.max(0, reading.offsetTop ?? 0))
  if (hit === null) {
    return
  }
  const next = decideCalibration({
    keyboardUp: isKeyboardUp(reading),
    reportedOffsetTop: reading.offsetTop ?? 0,
    markerHit: hit,
  })
  if (next === 'unknown' || next === calibration) {
    return
  }
  calibration = next
  apply()
}

export const apply = () => {
  if (!frame) {
    return
  }
  const reading = readViewport()
  const decision = resolveViewport(reading, calibration)
  const wasKeyboardUp = snapshot ? isKeyboardUp(snapshot.reading) : false
  const previousInnerHeight = snapshot?.reading.innerHeight
  snapshot = { reading, decision, calibration, at: Date.now() }

  if (decision.mode === 'keep') {
    return
  }

  if (decision.mode === 'idle') {
    frame.removeAttribute('data-viewport-pinned')
    frame.setAttribute('data-viewport-mode', 'idle')
    writeFrame(reading.innerHeight, 0, 0)
  } else {
    frame.setAttribute('data-viewport-pinned', '')
    frame.setAttribute('data-viewport-mode', decision.mode)
    writeFrame(decision.height ?? reading.innerHeight, decision.top ?? 0, decision.lift ?? 0)
  }

  // 键盘刚弹起：等动画走完再标定一次，避免量到动画中间态
  const keyboardUp = isKeyboardUp(reading)
  // 布局视口是否也动了：Android adjustResize 会，iOS 不会
  const layoutResized =
    previousInnerHeight !== undefined && Math.abs(reading.innerHeight - previousInnerHeight) > 2
  if (
    resizesLayoutForKeyboard({
      keyboardUp,
      wasKeyboardUp,
      previousInnerHeight,
      innerHeight: reading.innerHeight,
    })
  ) {
    hostResizesLayout = true
  }
  if (keyboardUp && !wasKeyboardUp) {
    window.clearTimeout(calibrateTimer)
    calibrateTimer = window.setTimeout(recalibrate, CALIBRATE_DELAY_MS)
  }
  if (keyboardUp !== wasKeyboardUp) {
    logDiagnostic(
      'keyboard',
      `${keyboardUp ? '弹起' : '收起'} inner=${Math.round(reading.innerHeight)} visual=${Math.round(
        reading.visualHeight ?? 0
      )} 模式=${decision.mode} 布局变化=${layoutResized ? '是' : '否'} hasFocus=${document.hasFocus()}`
    )
  }

  // 键盘收起时把输入框的焦点一并放掉（判据在 geom.shouldDropFocus）。
  // 真机复现（2026-12-01 作者 iPad）：焦点还留在输入框里时再次点它，键盘会带着大片空白弹出来；
  // 从别处把焦点移进来就正常——差别只在「有没有发生一次真正的焦点切换」。
  const active = document.activeElement as HTMLElement | null
  const activeEditableInside = Boolean(
    active &&
      frame.contains(active) &&
      (active.tagName === 'TEXTAREA' || active.tagName === 'INPUT')
  )
  if (
    shouldDropFocus({
      keyboardUp,
      wasKeyboardUp,
      activeEditableInside,
      layoutResized,
      hostResizesLayout,
    })
  ) {
    logDiagnostic(
      'keyboard',
      `主动失焦 inner=${Math.round(reading.innerHeight)} visual=${Math.round(
        reading.visualHeight ?? 0
      )} hostResizes=${hostResizesLayout ? '是' : '否'} hasFocus=${document.hasFocus()}`
    )
    active?.blur()
  }

}

const scheduleFrame = () => {
  cancelAnimationFrame(rafId)
  rafId = requestAnimationFrame(apply)
}

const schedule = () => {
  // 先同步跟上键盘动画，下一帧再校准延迟更新的读数
  apply()
  scheduleFrame()
}

export const attachViewport = (element: HTMLElement) => {
  frame = element
  hostResizesLayout = false
  const viewport = window.visualViewport

  viewport?.addEventListener('resize', schedule)
  viewport?.addEventListener('scroll', schedule)
  window.addEventListener('resize', schedule)
  window.addEventListener('orientationchange', schedule)
  document.addEventListener('focusin', scheduleFrame)
  document.addEventListener('focusout', scheduleFrame)
  document.addEventListener('visibilitychange', apply)
  watchTimer = window.setInterval(apply, WATCH_MS)

  detachEvents = () => {
    viewport?.removeEventListener('resize', schedule)
    viewport?.removeEventListener('scroll', schedule)
    window.removeEventListener('resize', schedule)
    window.removeEventListener('orientationchange', schedule)
    document.removeEventListener('focusin', scheduleFrame)
    document.removeEventListener('focusout', scheduleFrame)
    document.removeEventListener('visibilitychange', apply)
    window.clearInterval(watchTimer)
    window.clearTimeout(calibrateTimer)
    cancelAnimationFrame(rafId)
  }

  apply()
}

export const detachViewport = () => {
  detachEvents?.()
  detachEvents = null
  if (frame) {
    frame.removeAttribute('data-viewport-pinned')
    frame.removeAttribute('data-viewport-mode')
    frame.style.removeProperty('height')
    frame.style.removeProperty('top')
    frame.style.removeProperty('--app-viewport-height')
    frame.style.removeProperty('--kb-inset')
  }
  frame = null
  snapshot = null
  calibration = 'unknown'
}

export const getViewportSnapshot = () => snapshot
