/**
 * 视口读数的唯一来源。
 *
 * 为什么单列：真机上这些数字的语义各不相同（iOS 键盘不改 `innerHeight`、Android 的
 * `adjustResize` 会改），判定逻辑必须能拿假数据反复测；把「读环境」和「算结论」分开，
 * 后者才能进单测。
 */

export type ViewportReading = {
  /** 布局视口高度：`window.innerHeight` */
  innerHeight: number
  /** 视觉视口高度：`visualViewport.height`；不支持该接口时为 undefined */
  visualHeight?: number
  /** 视觉视口相对布局视口被推下去的距离 */
  offsetTop?: number
  /** 双指缩放比；不是 1 时布局由浏览器接管，我们一个像素都不该改 */
  scale?: number
  /** 屏幕高度（CSS 像素），只给诊断用 */
  screenHeight?: number
}

export const readViewport = (): ViewportReading => {
  const viewport = window.visualViewport
  return {
    innerHeight: window.innerHeight,
    visualHeight: viewport?.height,
    offsetTop: viewport?.offsetTop,
    scale: viewport?.scale,
    screenHeight: window.screen?.height,
  }
}
