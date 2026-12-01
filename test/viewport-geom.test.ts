import assert from 'node:assert/strict'
import { test } from 'node:test'

import { keyboardInset, resolveViewport } from '../src/app/viewport/geom.ts'

const H = 844

test('没有 visualViewport 或没有键盘：交回 CSS 全高', () => {
  assert.deepEqual(resolveViewport({ innerHeight: H }), { mode: 'idle' })
  assert.deepEqual(resolveViewport({ innerHeight: H, visualHeight: H }), { mode: 'idle' })
})

test('键盘占位 = 布局视口 − 视觉视口 − 平移量', () => {
  assert.equal(keyboardInset({ innerHeight: H, visualHeight: 430, offsetTop: 0 }), 414)
  assert.equal(keyboardInset({ innerHeight: H, visualHeight: 430, offsetTop: 120 }), 294)
  // 平移量超过差额时不该算出负数
  assert.equal(keyboardInset({ innerHeight: H, visualHeight: 430, offsetTop: 999 }), 0)
  // 读数缺失按 0 处理
  assert.equal(keyboardInset({ innerHeight: H }), 0)
})

test('键盘弹出时钉在视觉视口上', () => {
  assert.deepEqual(resolveViewport({ innerHeight: H, visualHeight: 430, offsetTop: 0 }), {
    mode: 'shrink',
    height: 430,
    top: 0,
  })
})

test('视觉视口被推下去时按 offsetTop 平移', () => {
  assert.deepEqual(resolveViewport({ innerHeight: H, visualHeight: 430, offsetTop: 120 }), {
    mode: 'shrink',
    height: 430,
    top: 120,
  })
})

test('offsetTop 越界或为负都夹回 [0, innerHeight - height]', () => {
  assert.deepEqual(resolveViewport({ innerHeight: H, visualHeight: 430, offsetTop: 999 }), {
    mode: 'shrink',
    height: 430,
    top: H - 430,
  })
  assert.deepEqual(resolveViewport({ innerHeight: H, visualHeight: 430, offsetTop: -50 }), {
    mode: 'shrink',
    height: 430,
    top: 0,
  })
  assert.deepEqual(resolveViewport({ innerHeight: H, visualHeight: 430, offsetTop: NaN }), {
    mode: 'shrink',
    height: 430,
    top: 0,
  })
})

test('读数不可信时一律交回 CSS，不照着写', () => {
  assert.deepEqual(resolveViewport({ innerHeight: H, visualHeight: 0 }), { mode: 'idle' })
  assert.deepEqual(resolveViewport({ innerHeight: H, visualHeight: NaN }), { mode: 'idle' })
  assert.deepEqual(resolveViewport({ innerHeight: 0, visualHeight: 0 }), { mode: 'idle' })
  assert.deepEqual(resolveViewport({ innerHeight: NaN, visualHeight: 400 }), { mode: 'idle' })
  // 只剩四分之一不到：不可能是键盘，是坏读数
  assert.deepEqual(resolveViewport({ innerHeight: H, visualHeight: 100 }), { mode: 'idle' })
})

test('只是地址栏在挤（占位不足门槛）时不接管', () => {
  assert.deepEqual(resolveViewport({ innerHeight: H, visualHeight: H - 60 }), { mode: 'idle' })
})

test('占位够门槛、但视觉视口没缩到 75%：走 lift 而不是硬缩', () => {
  // 这是「键盘真的弹了、可宿主的比例读数不像键盘」那种情况，靠占位认出来
  assert.deepEqual(resolveViewport({ innerHeight: H, visualHeight: 640 }), {
    mode: 'lift',
    height: H,
    top: 0,
    lift: 204,
  })
})

test('双指缩放期间保持现状，不改布局', () => {
  assert.deepEqual(resolveViewport({ innerHeight: H, visualHeight: 430, scale: 1.5 }), {
    mode: 'keep',
  })
  assert.deepEqual(resolveViewport({ innerHeight: H, visualHeight: 430, scale: 1 }), {
    mode: 'shrink',
    height: 430,
    top: 0,
  })
})

test('键盘占位够大但视觉视口没怎么缩：改成抬起输入区', () => {
  // 布局视口没变、视觉视口只矮了一点，比例判据不认，但占位已经超过门槛
  const decision = resolveViewport({ innerHeight: H, visualHeight: 700, offsetTop: 0 })
  assert.equal(decision.mode, 'lift')
  assert.equal(decision.height, H)
  assert.equal(decision.top, 0)
  assert.equal(decision.lift, 144)
})

test('标定判定偏移不可信时退到 lift 模式', () => {
  const decision = resolveViewport({ innerHeight: H, visualHeight: 430, offsetTop: 0 }, 'untrusted')
  assert.equal(decision.mode, 'lift')
  assert.equal(decision.height, H)
  assert.equal(decision.lift, 414)
})

test('标定判定偏移可信时照常 shrink', () => {
  const decision = resolveViewport({ innerHeight: H, visualHeight: 430, offsetTop: 120 }, 'trusted')
  assert.deepEqual(decision, { mode: 'shrink', height: 430, top: 120 })
})

test('返回值都是整数像素', () => {
  const decision = resolveViewport({ innerHeight: 844.6, visualHeight: 430.4, offsetTop: 12.7 })
  assert.equal(decision.mode, 'shrink')
  assert.equal(Number.isInteger(decision.height), true)
  assert.equal(Number.isInteger(decision.top), true)
  assert.equal(Number.isInteger(keyboardInset({ innerHeight: 844.6, visualHeight: 430.4 })), true)
})
