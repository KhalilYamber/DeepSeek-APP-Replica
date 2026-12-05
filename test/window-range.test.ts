import assert from 'node:assert/strict'
import test from 'node:test'
import { indexAtOffset, windowForIndex } from '../src/services/chat/windowRange.ts'

test('窗口覆盖目标消息，首尾和空列表不越界', () => {
  for (const count of [0, 1, 80, 81, 2000]) {
    for (const index of [0, Math.floor(count / 2), Math.max(0, count - 1)]) {
      const window = windowForIndex(count, index)
      assert.ok(window.start >= 0 && window.end <= count)
      assert.ok(window.end - window.start <= 80)
      if (count) assert.ok(index >= window.start && index < window.end)
    }
  }
})

test('滚动位置按已测量行高定位', () => {
  const rows = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
  const heights = new Map([['b', 600]])
  assert.equal(indexAtOffset(rows, heights, 0), 0)
  assert.equal(indexAtOffset(rows, heights, 320), 1)
  assert.equal(indexAtOffset(rows, heights, 919), 1)
  assert.equal(indexAtOffset(rows, heights, 920), 2)
})
