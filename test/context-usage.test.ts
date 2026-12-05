import assert from 'node:assert/strict'
import { test } from 'node:test'

import type { MessageUsage } from '../src/services/api/types.ts'
import type { Message } from '../src/services/chat/types.ts'
import {
  budgetModelId,
  formatTokens,
  latestUsageReply,
  mergeUsage,
  percentOf,
  usedTokens,
  usageStaleAfterCompaction,
} from '../src/services/contextUsage.ts'

const usage = (patch: Partial<MessageUsage> = {}): MessageUsage => ({
  input_tokens: 0,
  cache_creation_input_tokens: 0,
  cache_read_input_tokens: 0,
  output_tokens: 0,
  ...patch,
})

test('两段用量合并：后到的 0 不覆盖先到的输入', () => {
  const start = usage({ input_tokens: 1000, cache_read_input_tokens: 500 })
  const delta = usage({ output_tokens: 200 })
  const merged = mergeUsage(start, delta)
  assert.equal(merged?.input_tokens, 1000)
  assert.equal(merged?.cache_read_input_tokens, 500)
  assert.equal(merged?.output_tokens, 200)
})

test('只有一段时原样返回', () => {
  const start = usage({ input_tokens: 10 })
  assert.deepEqual(mergeUsage(undefined, start), start)
  assert.deepEqual(mergeUsage(start, undefined), start)
})

test('已用 = 输入 + 缓存读写 + 输出', () => {
  assert.equal(
    usedTokens(
      usage({
        input_tokens: 100,
        cache_creation_input_tokens: 20,
        cache_read_input_tokens: 30,
        output_tokens: 50,
      })
    ),
    200
  )
})

test('百分比按下一请求输入预算算：80、90、100，超限夹到 100', () => {
  assert.equal(percentOf(720, 1000, 100), 80)
  assert.equal(percentOf(810, 1000, 100), 90)
  assert.equal(percentOf(900, 1000, 100), 100)
  assert.equal(percentOf(961747, 1048576, 87540), 100)
  assert.equal(percentOf(50, null, 10), null)
  assert.equal(percentOf(50, 100, null), null)
  assert.equal(percentOf(50, 100, 100), null)
})

test('token 格式化：千、百万', () => {
  assert.equal(formatTokens(999), '999')
  assert.equal(formatTokens(1500), '1.5K')
  assert.equal(formatTokens(1048576), '1.0M')
})

test('只在可见路径里取最后一条带用量的回复', () => {
  const visible = [
    { role: 'assistant', usage: usage({ input_tokens: 1 }) },
    { role: 'assistant' },
  ] as unknown as Message[]
  assert.equal(latestUsageReply(visible)?.usage?.input_tokens, 1)
  const hidden = { role: 'assistant', usage: usage({ input_tokens: 999 }) } as Message
  assert.equal(latestUsageReply([...visible, hidden])?.usage?.input_tokens, 999)
  assert.equal(latestUsageReply(visible)?.usage?.input_tokens, 1)
})

test('没有会话或没有用量时返回 undefined', () => {
  assert.equal(latestUsageReply([]), undefined)
  assert.equal(latestUsageReply([{ role: 'user' }] as unknown as Message[]), undefined)
})

test('续写使用旧回复的模型，普通请求使用当前选择', () => {
  assert.equal(budgetModelId('deepseek-flash', { status: 'stopped', prefix: true, model: 'deepseek-v4-pro' }), 'deepseek-v4-pro')
  assert.equal(budgetModelId('deepseek-flash', { status: 'done', prefix: true, model: 'deepseek-v4-pro' }), 'deepseek-flash')
})

test('压缩后的旧用量标记为待更新，只有新回复才算数', () => {
  assert.equal(usageStaleAfterCompaction({ createdAt: 10 }, { createdAt: 20 }), true)
  assert.equal(usageStaleAfterCompaction({ createdAt: 20 }, { createdAt: 20 }), false)
  assert.equal(usageStaleAfterCompaction({ createdAt: 21 }, { createdAt: 20 }), false)
  assert.equal(usageStaleAfterCompaction(undefined, { createdAt: 20 }), false)
  assert.equal(usageStaleAfterCompaction({ createdAt: 20 }, undefined), false)
})

test('属性：压缩后读数过期当且仅当回复早于检查点', () => {
  let seed = 20261205
  const next = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed
  }
  for (let index = 0; index < 300; index += 1) {
    const reply = { createdAt: next() % 100000 }
    const compaction = { createdAt: next() % 100000 }
    assert.equal(
      usageStaleAfterCompaction(reply, compaction),
      reply.createdAt < compaction.createdAt
    )
  }
})
