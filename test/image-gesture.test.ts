/**
 * 属性测试：看图手势的四个纯函数在坏读数下仍守住边界。
 *
 * 随机输入有界、种子写死；NaN/Infinity/0/负数按固定比例掺进去，这些正是真机上
 * 「图突然没了」与「怎么拖都不动」的来源。
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  clampScale,
  clampTranslate,
  DOUBLE_TAP_SCALE,
  doubleTapScale,
  MAX_SCALE,
  MIN_SCALE,
  pinchScale,
  translateLimit,
} from '../src/utils/imageGesture.ts'

/** 固定种子的伪随机：同一条属性每次都撞同一批输入，失败可复现 */
const makeRandom = (seed: number) => () => {
  seed |= 0
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const rng = makeRandom(20261201)
const int = (min: number, max: number) => min + Math.floor(rng() * (max - min + 1))
const pick = <T>(items: readonly T[]) => items[int(0, items.length - 1)]
const maybeNa = (value: number) => (rng() < 0.12 ? NaN : value)

const CASES = 300

const SCALE_EDGES = [NaN, Infinity, -Infinity, -2, 0, 0.999, 1, 2.5, 4, 4.001, 1e6]
const TAP_EDGES = [1, 1.01, 1.011, 2.5, 4, 0.5, 0, -3, 1e6]

test('属性：clampScale 的输出恒在 [1,4]，非有限输入回 1', () => {
  for (let i = 0; i < CASES; i++) {
    const scale = rng() < 0.5 ? pick(SCALE_EDGES) : rng() * 12 - 4
    const clamped = clampScale(scale)
    assert.ok(clamped >= MIN_SCALE && clamped <= MAX_SCALE, `越界: ${scale} -> ${clamped}`)
    if (!Number.isFinite(scale)) {
      assert.equal(clamped, MIN_SCALE, `非有限输入没有回 1: ${scale}`)
    }
  }
})

test('属性：clampTranslate 不越出 limit，limit 全 0 时恒为原点', () => {
  for (let i = 0; i < CASES; i++) {
    const limit = translateLimit(
      rng() * 6 - 1,
      { width: int(1, 4000), height: int(1, 4000) },
      { width: int(1, 8000), height: int(1, 8000) }
    )
    const offset = { x: maybeNa(int(-12000, 12000)), y: maybeNa(int(-12000, 12000)) }
    const clamped = clampTranslate(offset, limit)
    assert.ok(
      Number.isFinite(clamped.x) && Number.isFinite(clamped.y),
      `出现非有限数: ${clamped.x}/${clamped.y}`
    )
    assert.ok(Math.abs(clamped.x) <= limit.x, `横向越界: ${clamped.x} 超出 ±${limit.x}`)
    assert.ok(Math.abs(clamped.y) <= limit.y, `纵向越界: ${clamped.y} 超出 ±${limit.y}`)
    const zeroed = clampTranslate(offset, { x: 0, y: 0 })
    assert.ok(zeroed.x === 0 && zeroed.y === 0, `limit 全 0 时没有归零: ${zeroed.x}/${zeroed.y}`)
  }
})

test('属性：pinchScale 对距离单调不减，坏读数不产生 NaN 也不放大', () => {
  for (let i = 0; i < CASES; i++) {
    const startScale = 1 + rng() * 5
    const startDistance = int(1, 4000)
    const near = rng() * startDistance * 3
    const far = near + rng() * 100
    const loose = pinchScale(startScale, startDistance, near)
    const tight = pinchScale(startScale, startDistance, far)
    assert.ok(Number.isFinite(loose) && Number.isFinite(tight), `出现非有限数: ${loose}/${tight}`)
    assert.ok(tight >= loose, `距离 ${near} -> ${far} 时倍数反而变小: ${loose} -> ${tight}`)

    const broken = pinchScale(startScale, pick([0, -1, NaN, -0.5]), int(0, 4000))
    assert.ok(Number.isFinite(broken), `坏起始距离产生了 NaN: ${broken}`)
    assert.equal(broken, clampScale(startScale), `坏起始距离改变了倍数: ${startScale} -> ${broken}`)
    assert.ok(broken <= startScale, `坏起始距离下被放大: ${startScale} -> ${broken}`)

    const brokenDistance = pinchScale(startScale, startDistance, maybeNa(int(0, 4000)))
    assert.ok(Number.isFinite(brokenDistance), `坏距离产生了 NaN: ${brokenDistance}`)
  }
})

test('属性：doubleTapScale 只返回 1 或 2.5，已放大过则回 1', () => {
  for (let i = 0; i < CASES; i++) {
    const scale = maybeNa(rng() < 0.5 ? pick(TAP_EDGES) : rng() * 8 - 2)
    const next = doubleTapScale(scale)
    if (scale > 1.01) {
      assert.equal(next, MIN_SCALE, `已放大过还要再放大: ${scale} -> ${next}`)
    } else {
      assert.equal(next, DOUBLE_TAP_SCALE, `没放大过却没给 2.5: ${scale} -> ${next}`)
    }
  }
})
