import { useEffect, useReducer, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useTranslate } from '../../i18n/index.js'
import {
  clampScale,
  clampTranslate,
  doubleTapScale,
  MIN_SCALE,
  pinchScale,
  translateLimit,
} from '../../utils/imageGesture.js'
import { IconCloseOutline16 } from '../base/icons.js'
import { viewerKeyAction } from './imageViewerKeys.js'
import { closeImage, useImageViewer } from './imageViewerState.js'
import styles from './ImageViewer.module.css'

/** 单指下滑超过这个距离就关掉 */
const SWIPE_DOWN_CLOSE = 120
/** 两次点按之间的最长间隔 */
const DOUBLE_TAP_WINDOW = 300
/** 一次点按的时长与位移上限，超过就算拖动 */
const TAP_MAX_DURATION = 260
const TAP_MAX_MOVE = 12
/** 滚轮每一格的缩放比例 */
const WHEEL_STEP = 1.15

type View = { scale: number; x: number; y: number }
const IDENTITY: View = { scale: MIN_SCALE, x: 0, y: 0 }

/**
 * 应用内看图：全屏黑底、双指缩放、双击放大、单指拖动、下滑关闭。
 *
 * 为什么不用 <a href={blobUrl} target="_blank">：原生壳里同一窗口导航到 blob: 地址，
 * 会把整个 SPA 卸载掉——返回就是重载，回到新会话，正在流式输出的回复也断了。
 * 网页版同一个坑：新标签页打开的是原始尺寸的图，没有缩放，也没有返回原位的能力。
 *
 * 手势一律走原生 addEventListener + passive:false：React 合成事件的 touchmove 是 passive 的，
 * 里面 preventDefault 无效，页面会跟着手指滚。
 */
export const ImageViewer = () => {
  const t = useTranslate()
  const image = useImageViewer((state) => state.image)
  const stageRef = useRef<HTMLDivElement>(null)
  const imgRef = useRef<HTMLImageElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  // 手势每帧都在改这三个数：放 ref 里直接驱动 transform，不走 React 状态，省掉 60Hz 的重渲染
  const view = useRef<View>(IDENTITY)
  const [, bump] = useReducer((version: number) => version + 1, 0)

  const apply = (next: View) => {
    view.current = next
    bump()
  }

  // 打开时归位，并把焦点交给关闭键；关闭时把焦点还给原来那个元素
  useEffect(() => {
    if (!image) {
      return
    }
    view.current = IDENTITY
    bump()
    const previous = document.activeElement as HTMLElement | null
    const timer = window.setTimeout(() => closeRef.current?.focus({ preventScroll: true }), 0)
    return () => {
      window.clearTimeout(timer)
      if (previous && typeof previous.focus === 'function') {
        previous.focus({ preventScroll: true })
      }
    }
  }, [image])

  useEffect(() => {
    const stage = stageRef.current
    if (!image || !stage) {
      return
    }

    let anchorX = 0
    let anchorY = 0
    let originX = 0
    let originY = 0
    let startScale = MIN_SCALE
    let startDistance = 0
    let moved = 0
    let swipe = 0
    let startedAt = 0
    let pinching = false
    let lastTapAt = 0

    const now = () => performance.now()
    const gapBetween = (touches: TouchList) =>
      Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY)

    /** 某个倍数下能偏多少：图片按 max-width/height 铺满，用不受 transform 影响的 offset 尺寸算 */
    const limitFor = (scale: number) =>
      translateLimit(
        scale,
        { width: stage.clientWidth, height: stage.clientHeight },
        { width: imgRef.current?.offsetWidth ?? 0, height: imgRef.current?.offsetHeight ?? 0 }
      )

    const pan = (x: number, y: number) => {
      const offset = clampTranslate({ x, y }, limitFor(view.current.scale))
      apply({ scale: view.current.scale, x: offset.x, y: offset.y })
    }

    const onTouchStart = (event: TouchEvent) => {
      event.preventDefault()
      if (event.touches.length >= 2) {
        pinching = true
        startScale = view.current.scale
        startDistance = gapBetween(event.touches)
        // 双指落下就不再算点按，双击判定要排除掉
        moved = Number.POSITIVE_INFINITY
        return
      }
      const touch = event.touches[0]
      if (!touch) {
        return
      }
      pinching = false
      anchorX = touch.clientX
      anchorY = touch.clientY
      originX = view.current.x
      originY = view.current.y
      moved = 0
      swipe = 0
      startedAt = now()
    }

    const onTouchMove = (event: TouchEvent) => {
      event.preventDefault()
      if (event.touches.length >= 2) {
        // 单指途中加入第二根：以「此刻」为捏合起点，不要拿上一次的状态硬算
        if (!pinching || startDistance <= 0) {
          pinching = true
          startScale = view.current.scale
          startDistance = gapBetween(event.touches)
          moved = Number.POSITIVE_INFINITY
        }
        const next = pinchScale(startScale, startDistance, gapBetween(event.touches))
        const offset = clampTranslate({ x: view.current.x, y: view.current.y }, limitFor(next))
        apply({ scale: next, x: offset.x, y: offset.y })
        return
      }
      const touch = event.touches[0]
      if (!touch) {
        return
      }
      const dx = touch.clientX - anchorX
      const dy = touch.clientY - anchorY
      moved = Math.max(moved, Math.abs(dx), Math.abs(dy))
      if (view.current.scale > MIN_SCALE) {
        pan(originX + dx, originY + dy)
        return
      }
      // 没放大时整图已经在视口内，单指往下就是「想关掉」
      swipe = dy
    }

    const onTouchEnd = (event: TouchEvent) => {
      event.preventDefault()
      if (event.touches.length > 0) {
        // 双指松开一根：剩下的那根接着拖，不重新取锚点会跳一下
        const touch = event.touches[0]
        if (touch) {
          pinching = false
          anchorX = touch.clientX
          anchorY = touch.clientY
          originX = view.current.x
          originY = view.current.y
          startedAt = Number.NEGATIVE_INFINITY
          moved = Number.POSITIVE_INFINITY
        }
        return
      }
      if (pinching) {
        pinching = false
        return
      }
      const dragged = moved
      const swipedDown = swipe
      moved = 0
      swipe = 0
      if (view.current.scale <= MIN_SCALE && swipedDown > SWIPE_DOWN_CLOSE) {
        closeImage()
        return
      }
      if (dragged > TAP_MAX_MOVE || now() - startedAt > TAP_MAX_DURATION) {
        return
      }
      const tappedAt = now()
      if (tappedAt - lastTapAt < DOUBLE_TAP_WINDOW) {
        lastTapAt = 0
        apply({ scale: doubleTapScale(view.current.scale), x: 0, y: 0 })
        return
      }
      lastTapAt = tappedAt
    }

    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const next = clampScale(view.current.scale * (event.deltaY < 0 ? WHEEL_STEP : 1 / WHEEL_STEP))
      const offset = clampTranslate({ x: view.current.x, y: view.current.y }, limitFor(next))
      apply({ scale: next, x: offset.x, y: offset.y })
    }

    const onKeyDown = (event: KeyboardEvent) => {
      const action = viewerKeyAction(event.key)
      if (action === 'ignore') {
        return
      }
      event.preventDefault()
      if (action === 'close') {
        closeImage()
        return
      }
      if (action === 'trap-focus') {
        // Tab / Shift+Tab 都留在关闭键上：浮层里只有它是可聚焦的，跑出去就等于跑到黑底后面
        closeRef.current?.focus({ preventScroll: true })
      }
    }

    stage.addEventListener('touchstart', onTouchStart, { passive: false })
    stage.addEventListener('touchmove', onTouchMove, { passive: false })
    stage.addEventListener('touchend', onTouchEnd, { passive: false })
    stage.addEventListener('touchcancel', onTouchEnd, { passive: false })
    stage.addEventListener('wheel', onWheel, { passive: false })
    document.addEventListener('keydown', onKeyDown)
    return () => {
      stage.removeEventListener('touchstart', onTouchStart)
      stage.removeEventListener('touchmove', onTouchMove)
      stage.removeEventListener('touchend', onTouchEnd)
      stage.removeEventListener('touchcancel', onTouchEnd)
      stage.removeEventListener('wheel', onWheel)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [image])

  if (!image) {
    return null
  }

  const { scale, x, y } = view.current

  return createPortal(
    <div
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-label={t('imageViewerLabel', { name: image.name })}
    >
      <div
        ref={stageRef}
        className={styles.stage}
        onClick={(event) => {
          // 点黑底关掉；点图本身不关（图要留给双击缩放）
          if (event.target === event.currentTarget) {
            closeImage()
          }
        }}
      >
        <img
          ref={imgRef}
          className={styles.image}
          src={image.url}
          alt={image.name}
          draggable={false}
          style={{ transform: `translate(${x}px, ${y}px) scale(${scale})` }}
        />
      </div>
      <button
        ref={closeRef}
        type="button"
        className={styles.close}
        aria-label={t('closeImage')}
        onClick={closeImage}
      >
        <IconCloseOutline16 />
      </button>
    </div>,
    document.body
  )
}
