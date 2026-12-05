import assert from 'node:assert/strict'
import test from 'node:test'
import { statusBarTheme } from '../src/app/viewport/statusBarTheme.ts'

test('状态栏与页面顶栏使用同一明暗底色和可读图标', () => {
  assert.deepEqual(statusBarTheme(false), { color: '#FFFFFF', style: 'LIGHT' })
  assert.deepEqual(statusBarTheme(true), { color: '#151517', style: 'DARK' })
})
