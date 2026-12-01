/**
 * 看图手势的纯计算：缩放区间、可平移边界、捏合与双击的目标倍数。
 *
 * 放在这里而不是组件里，是为了能单测——坏读数（NaN、除零、负可视区）在真机上
 * 表现为「图突然没了」或「怎么拖都不动」，那种 bug 看代码看不出来，只能靠边界测试钉住。
 */

export const MIN_SCALE = 1
export const MAX_SCALE = 4
/** 双击放大到的倍数 */
export const DOUBLE_TAP_SCALE = 2.5
/** 已经放大过就还原；留一点余量，免得浮点误差让「还原」变成「再放大一次」 */
const DOUBLE_TAP_RESET_ABOVE = 1.01

export type Size = { width: number; height: number }
export type Offset = { x: number; y: number }

/** 非有限数一律当没缩放：读不到视口或图片尺寸时宁可显示原图，也不要把图缩成看不见 */
export const clampScale = (scale: number): number => {
  if (!Number.isFinite(scale)) {
    return MIN_SCALE
  }
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale))
}

/**
 * 缩放后图片还能往某个方向偏多少。
 * 图片比视口小的一边是 0——scale=1 时整图已经铺满，这时候不该能拖动。
 */
export const translateLimit = (scale: number, view: Size, image: Size): Offset => {
  const value = clampScale(scale)
  const limit = (inner: number, outer: number) => {
    const overflow = (inner * value - outer) / 2
    return Number.isFinite(overflow) && overflow > 0 ? overflow : 0
  }
  return { x: limit(image.width, view.width), y: limit(image.height, view.height) }
}

/** 边界夹取：拖到边就停住，不做过冲回弹，免得多一套动画状态 */
export const clampTranslate = (offset: Offset, limit: Offset): Offset => ({
  x: Math.min(limit.x, Math.max(-limit.x, Number.isFinite(offset.x) ? offset.x : 0)),
  y: Math.min(limit.y, Math.max(-limit.y, Number.isFinite(offset.y) ? offset.y : 0)),
})

/** 捏合：按两指距离的比例缩放；两指落在同一点（距离 0）时不缩放，避免除零放大 */
export const pinchScale = (startScale: number, startDistance: number, distance: number): number => {
  if (!Number.isFinite(startDistance) || startDistance <= 0 || !Number.isFinite(distance)) {
    return clampScale(startScale)
  }
  return clampScale(startScale * (distance / startDistance))
}

/** 双击：放大过就还原，否则放大到 2.5 倍 */
export const doubleTapScale = (scale: number): number =>
  scale > DOUBLE_TAP_RESET_ABOVE ? MIN_SCALE : DOUBLE_TAP_SCALE
