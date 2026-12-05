import { Capacitor } from '@capacitor/core'
import { StatusBar, type Style } from '@capacitor/status-bar'
import { useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import { resolveSafeSide } from './safeArea.js'
import { attachViewport, detachViewport } from './viewport/engine.js'
import { enterSendsFor, isAppleTouchDevice } from './viewport/inputMode.js'
import { statusBarTheme } from './viewport/statusBarTheme.js'

/**
 * 按移动端布局的三种情况，逗号＝或：
 * 1. 宽不足 768px（手机竖屏、窄窗口）；
 * 2. 高不足 520px（手机横过来，键盘一弹就没有可用空间）；
 * 3. 宽 > 高 且 高不足 700px（小平板、折叠屏横过来）——放不下 261px 的常驻侧栏，
 *    判成桌面布局就会把会话区挤掉一块，所以也走抽屉。
 *
 * 与 CSS 里全仓 11 处 @media 是同一条件，改这里必须一起改（tools/measure-layout.mjs 守着两边的数字）。
 */
const query = window.matchMedia(
  'not all and (min-width: 768px), (max-height: 519px), (min-aspect-ratio: 1/1) and (max-height: 699px)'
)
/** 主指针是粗的（手指）：手机、平板、纯触屏设备。它们没有 Shift 键 */
const coarseQuery = window.matchMedia('(pointer: coarse)')
/** 主指针能悬停：鼠标、触控板。触屏设备通常为 none */
const hoverQuery = window.matchMedia('(hover: hover)')

const subscribeMedia = (media: MediaQueryList) => (onChange: () => void) => {
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}

// 订阅函数必须稳定：useSyncExternalStore 把它当 effect 依赖，每次渲染新建一个就会退订重订。
// 输入框每敲一个字重渲染一次，这里不稳定等于每个字重挂一遍监听。
const subscribeMobile = subscribeMedia(query)
const subscribeCoarse = subscribeMedia(coarseQuery)
const subscribeHover = subscribeMedia(hoverQuery)

export const useIsMobile = () => useSyncExternalStore(subscribeMobile, () => query.matches)

/**
 * 这台设备是不是「以手指为主」。
 *
 * 不能只看 `(pointer: coarse)`：iPad 上的第三方浏览器（夸克一类）会把它报成细指针，
 * 于是回车被当成发送、输入框被自动聚焦，两个毛病一起回来。所以再补一条
 * 「有触摸点且不能悬停」的判据；带鼠标的触屏笔电因为 `hover: hover` 为真，不会误判。
 */
export const useTouchFirst = () => {
  const coarse = useSyncExternalStore(subscribeCoarse, () => coarseQuery.matches)
  const hover = useSyncExternalStore(subscribeHover, () => hoverQuery.matches)
  return coarse || (navigator.maxTouchPoints > 0 && !hover)
}

/**
 * 回车是否代表发送。
 *
 * 规则本体在 `viewport/inputMode.ts`（纯函数，属性测试直接测它）；这里只负责把两个信号喂进去。
 */
export const useEnterSends = () => enterSendsFor(useIsMobile(), useTouchFirst())

/** 当前是不是 Apple 触屏设备；只在事件处理里现读，不需要订阅 */
export const isAppleTouch = () =>
  isAppleTouchDevice(
    navigator.vendor ?? '',
    navigator.platform ?? '',
    navigator.maxTouchPoints ?? 0
  )

/**
 * 把根容器交给视口引擎。
 *
 * 判定与写入都在 `viewport/engine.ts`（结果来自纯函数 `viewport/geom.ts`），这里只负责
 * 「有这个元素就挂上、卸载时摘掉」。`enabled` 由调用方决定——触屏设备都该开，
 * 因为 iPad 横屏走的是桌面布局，但键盘照样会把可见区域压矮。
 */
export const useMobileViewport = (enabled: boolean) => {
  const frameRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const frame = frameRef.current
    if (!enabled || !frame) {
      return
    }
    attachViewport(frame)
    return () => detachViewport()
  }, [enabled])

  return frameRef
}

/** 布局突变（转屏、键盘、窗口缩放）期间临时关掉过渡，避免闪与晕 */
const LAYOUT_CHANGE_CLASS = 'change-layout'
const LAYOUT_CHANGE_HOLD_MS = 120
/** 安全边距只由样式解析（APK 里是 Capacitor 注入的变量），借这个隐形探针把它读成像素值（样式见 global.css） */
const SAFE_AREA_PROBE_CLASS = 'safe-area-probe'

const readSideInsets = () => {
  const probe = document.createElement('div')
  probe.className = SAFE_AREA_PROBE_CLASS
  document.body.appendChild(probe)
  const style = getComputedStyle(probe)
  const insets = {
    left: parseFloat(style.paddingLeft) || 0,
    right: parseFloat(style.paddingRight) || 0,
  }
  probe.remove()
  return insets
}

/** 把横屏镜像安全边距写进 `--app-safe-side`，并在布局突变期间压住过渡 */
export const useViewportLayoutSync = () => {
  useLayoutEffect(() => {
    if (Capacitor.getPlatform() !== 'android') {
      return
    }
    const syncStatusBar = () => {
      const theme = statusBarTheme(document.body.hasAttribute('data-ds-dark-theme'))
      void StatusBar.setBackgroundColor({ color: theme.color }).catch(() => {})
      void StatusBar.setStyle({ style: theme.style as Style }).catch(() => {})
    }
    const observer = new MutationObserver(syncStatusBar)
    observer.observe(document.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] })
    syncStatusBar()
    return () => observer.disconnect()
  }, [])

  useLayoutEffect(() => {
    const root = document.documentElement
    let insets = readSideInsets()
    let landscape = window.innerWidth > window.innerHeight
    let holdTimer = 0
    const syncSafeSide = (refetchInsets: boolean) => {
      const next = window.innerWidth > window.innerHeight
      // 安全区只在转屏时变；orientationchange 可能早于新视口尺寸，缩到尺寸稳定再读一次
      if (refetchInsets || next !== landscape) {
        insets = readSideInsets()
      }
      landscape = next
      root.style.setProperty(
        '--app-safe-side',
        `${resolveSafeSide(insets.left, insets.right, landscape)}px`
      )
    }
    const holdTransitions = () => {
      document.body.classList.add(LAYOUT_CHANGE_CLASS)
      window.clearTimeout(holdTimer)
      holdTimer = window.setTimeout(() => {
        document.body.classList.remove(LAYOUT_CHANGE_CLASS)
      }, LAYOUT_CHANGE_HOLD_MS)
    }
    const onResize = () => {
      holdTransitions()
      syncSafeSide(false)
    }
    const onOrientationChange = () => {
      holdTransitions()
      syncSafeSide(true)
    }

    syncSafeSide(true)
    window.addEventListener('resize', onResize)
    window.addEventListener('orientationchange', onOrientationChange)
    return () => {
      window.clearTimeout(holdTimer)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('orientationchange', onOrientationChange)
      document.body.classList.remove(LAYOUT_CHANGE_CLASS)
      root.style.removeProperty('--app-safe-side')
    }
  }, [])
}
