import assert from 'node:assert/strict'
import { test } from 'node:test'

import { decideCalibration, isKeyboardUp } from '../src/app/viewport/geom.ts'

test('键盘没弹时不下结论', () => {
  assert.equal(
    decideCalibration({ keyboardUp: false, reportedOffsetTop: 120, markerHit: false }),
    'unknown'
  )
})

test('报告有平移且标记被命中：偏移可信', () => {
  assert.equal(
    decideCalibration({ keyboardUp: true, reportedOffsetTop: 120, markerHit: true }),
    'trusted'
  )
})

test('报告有平移但标记没被命中：偏移不可信', () => {
  assert.equal(
    decideCalibration({ keyboardUp: true, reportedOffsetTop: 120, markerHit: false }),
    'untrusted'
  )
})

test('报告没平移且标记被命中：说明不了问题，保持未知', () => {
  // 这是最常见的正常情形：键盘弹起、页面没被推走，标记就在原点
  assert.equal(
    decideCalibration({ keyboardUp: true, reportedOffsetTop: 0, markerHit: true }),
    'unknown'
  )
})

test('报告没平移却被看穿（标记没命中）：正是漏报平移的样子', () => {
  assert.equal(
    decideCalibration({ keyboardUp: true, reportedOffsetTop: 0, markerHit: false }),
    'untrusted'
  )
})

test('平移量极小（≤2px）按「没平移」处理，不拿噪声当证据', () => {
  assert.equal(
    decideCalibration({ keyboardUp: true, reportedOffsetTop: 2, markerHit: true }),
    'unknown'
  )
  assert.equal(
    decideCalibration({ keyboardUp: true, reportedOffsetTop: 2, markerHit: false }),
    'untrusted'
  )
})

test('isKeyboardUp 与 geom 的占位门槛同源', () => {
  assert.equal(isKeyboardUp({ innerHeight: 844, visualHeight: 430 }), true)
  assert.equal(isKeyboardUp({ innerHeight: 844, visualHeight: 800 }), false)
  assert.equal(isKeyboardUp({ innerHeight: 844 }), false)
})
