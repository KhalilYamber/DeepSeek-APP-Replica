import assert from 'node:assert/strict'
import { test } from 'node:test'

import type { MessageStreamEvent, MessageUsage } from '../src/services/api/types.ts'
import { applyEvent, settleStreamUsage } from '../src/services/chat/reply.ts'
import type { AssistantMessage, Message } from '../src/services/chat/types.ts'
import {
  contextWindowLimit,
  formatPercent,
  formatTokens,
  latestUsageReply,
  mergeUsage,
  percentOf,
  usageContextState,
  usageReplyForModel,
  usageTokensForContext,
  usedTokens,
} from '../src/services/contextUsage.ts'

const usage = (patch: Partial<MessageUsage> = {}): MessageUsage => ({
  input_tokens: 0,
  cache_creation_input_tokens: 0,
  cache_read_input_tokens: 0,
  output_tokens: 0,
  ...patch,
})

const reply = (patch: Partial<AssistantMessage> = {}): AssistantMessage => ({
  id: 'reply',
  role: 'assistant',
  createdAt: 0,
  model: 'deepseek-flash',
  prefix: true,
  status: 'done',
  blocks: [],
  ...patch,
})

const percentText = (used: number, limit: number): string => {
  const percent = percentOf(used, limit)
  assert.ok(percent !== null)
  return formatPercent(percent)
}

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

const messageStart = (patch: Partial<MessageUsage> = {}): MessageStreamEvent => ({
  type: 'message_start',
  message: { id: 'msg', model: 'deepseek-flash', usage: usage(patch) },
})

const messageDelta = (patch: Partial<MessageUsage> = {}): MessageStreamEvent => ({
  type: 'message_delta',
  delta: { stop_reason: 'end_turn', stop_sequence: null },
  usage: usage(patch),
})

test('续写的新请求不继承上一请求用量：真实零缓存不被回填', () => {
  const previousUsage = usage({
    input_tokens: 10000,
    cache_read_input_tokens: 800000,
    cache_creation_input_tokens: 0,
    output_tokens: 12000,
  })
  let continued = reply({
    id: 'a1',
    status: 'pending',
    usage: previousUsage,
    usageSource: { model: 'deepseek-flash', compactionId: null },
  })
  continued = applyEvent(
    continued,
    messageStart({ input_tokens: 65536, cache_read_input_tokens: 0 }),
    1,
    new Map()
  )
  continued = applyEvent(continued, messageDelta({ output_tokens: 100 }), 2, new Map())
  assert.equal(continued.usage?.input_tokens, 65536)
  assert.equal(continued.usage?.cache_read_input_tokens, 0)
  assert.equal(continued.usage?.cache_creation_input_tokens, 0)
  assert.equal(continued.usage?.output_tokens, 100)
  assert.equal(usedTokens(continued.usage as MessageUsage), 65636)
})

test('同一请求的 message_delta 零占位不抹掉 message_start 的输入', () => {
  let next = reply({ id: 'a1', status: 'pending', usage: undefined })
  next = applyEvent(
    next,
    messageStart({ input_tokens: 65536, cache_read_input_tokens: 4096 }),
    1,
    new Map()
  )
  next = applyEvent(next, messageDelta({ output_tokens: 100 }), 2, new Map())
  assert.equal(next.usage?.input_tokens, 65536)
  assert.equal(next.usage?.cache_read_input_tokens, 4096)
  assert.equal(next.usage?.cache_creation_input_tokens, 0)
  assert.equal(next.usage?.output_tokens, 100)
  assert.equal(usedTokens(next.usage as MessageUsage), 69732)
})

test('流结束只认领本轮新输入：无新输入的失败保留原配对，成功按未知处理', () => {
  const prior = {
    usage: usage({ input_tokens: 1000, output_tokens: 20 }),
    usageSource: { model: 'deepseek-flash', compactionId: null },
  }
  const source = { model: 'deepseek-flash', compactionId: 'c1' }
  const confirmed = settleStreamUsage(reply({ status: 'done' }), prior, true, source)
  assert.deepEqual(confirmed.usageSource, source)

  for (const status of ['error', 'stopped'] as const) {
    const kept = settleStreamUsage(reply({ status }), prior, false, source)
    assert.deepEqual(kept.usage, prior.usage)
    assert.deepEqual(kept.usageSource, prior.usageSource)
  }

  const empty = settleStreamUsage(
    reply({ status: 'done', usage: usage({ output_tokens: 100 }) }),
    prior,
    false,
    source
  )
  assert.equal(empty.usage, undefined)
  assert.equal(empty.usageSource, undefined)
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
  assert.equal(usedTokens(usage({ input_tokens: 865900 })), 865900)
})

test('上下文占用按整个窗口算，不扣输出预留', () => {
  assert.equal(percentOf(720, 1000), 72)
  assert.equal(percentOf(800000, 1000000), 80)
  assert.equal(percentOf(865900, 1048576), (865900 / 1048576) * 100)
  assert.equal(percentText(865900, 1048576), '83%')
  assert.equal(percentText(800000, 1000000), '80%')
})

test('零、恰好用满与近满：只有整窗才是 100%', () => {
  assert.equal(percentOf(0, 1000000), 0)
  assert.equal(formatPercent(0), '0%')
  assert.equal(percentOf(999000, 1000000), 99.9)
  assert.equal(percentText(999000, 1000000), '99.9%')
  assert.equal(percentOf(999999, 1000000), 99.9999)
  assert.equal(percentText(999999, 1000000), '99.9%')
  assert.equal(percentOf(1000000, 1000000), 100)
  assert.equal(formatPercent(100), '100%')
  assert.equal(percentText(1000001, 1000000), '100.1%')
})

test('百分比舍入不把 99.x 显示成用满，也不把 100.0x 显示成刚好用满', () => {
  assert.equal(formatPercent(0), '0%')
  assert.equal(formatPercent(99.49), '99%')
  assert.equal(formatPercent(99.5), '99.5%')
  assert.equal(formatPercent(99.99), '99.9%')
  assert.equal(formatPercent(100), '100%')
  assert.equal(formatPercent(100.01), '100.1%')
  assert.equal(formatPercent(100.07), '100.1%')
  assert.equal(formatPercent(132.13), '132%')
  assert.equal(formatPercent(Number.NaN), '--')
})

test('token 文案：1,000,000 写 1M，1,048,576 写 1.05M', () => {
  assert.equal(formatTokens(999), '999')
  assert.equal(formatTokens(1000), '1K')
  assert.equal(formatTokens(1500), '1.5K')
  assert.equal(formatTokens(393216), '393.2K')
  assert.equal(formatTokens(655360), '655.4K')
  assert.equal(formatTokens(800000), '800K')
  assert.equal(formatTokens(865900), '865.9K')
  assert.equal(formatTokens(999999), '999.9K')
  assert.equal(formatTokens(1000000), '1M')
  assert.equal(formatTokens(1048576), '1.05M')
  assert.equal(formatTokens(1500000), '1.5M')
  assert.equal(formatTokens(2000000), '2M')
  assert.equal(formatTokens(Number.NaN), '--')
})

test('窗口只认真实正数，缺失或坏数据不产生读数', () => {
  assert.equal(contextWindowLimit(1048576), 1048576)
  assert.equal(contextWindowLimit(1000000), 1000000)
  assert.equal(contextWindowLimit(undefined), null)
  assert.equal(contextWindowLimit(null), null)
  assert.equal(contextWindowLimit(0), null)
  assert.equal(contextWindowLimit(-1), null)
  assert.equal(contextWindowLimit(Number.NaN), null)
  assert.equal(contextWindowLimit(Number.POSITIVE_INFINITY), null)

  assert.equal(percentOf(undefined, 1000000), null)
  assert.equal(percentOf(null, 1000000), null)
  assert.equal(percentOf(50, null), null)
  assert.equal(percentOf(50, undefined), null)
  assert.equal(percentOf(50, 0), null)
  assert.equal(percentOf(50, -1), null)
  assert.equal(percentOf(50, Number.NaN), null)
  assert.equal(percentOf(50, Number.POSITIVE_INFINITY), null)
  assert.equal(percentOf(-1, 1000), null)
  assert.equal(percentOf(Number.NaN, 1000), null)
  assert.equal(percentOf(Number.POSITIVE_INFINITY, 1000), null)
})

test('只在可见路径里取最后一条有效用量，报错无用量时向前退回', () => {
  const first = reply({ id: 'a1', createdAt: 1, usage: usage({ input_tokens: 100 }) })
  const second = reply({ id: 'a2', createdAt: 2, usage: usage({ input_tokens: 200 }) })
  assert.equal(latestUsageReply([first, second])?.id, 'a2')
  assert.equal(latestUsageReply([]), undefined)
  assert.equal(latestUsageReply([{ role: 'user' } as unknown as Message]), undefined)

  const failed = reply({
    id: 'a3',
    createdAt: 3,
    status: 'error',
    usage: undefined,
    error: { kind: 'http', message: 'maximum context length', status: 400 },
  })
  assert.equal(latestUsageReply([first, failed])?.id, 'a1')
})

test('生成中的回复不能拿沿用来源为新增用量背书', () => {
  const done = reply({ id: 'a1', usage: usage({ input_tokens: 100 }) })
  const source = { model: 'deepseek-flash', compactionId: null }
  for (const status of ['pending', 'streaming'] as const) {
    const active = reply({
      id: `a-${status}`,
      status,
      usage: usage({ input_tokens: 900 }),
      usageSource: source,
    })
    assert.equal(latestUsageReply([done, active]), undefined)
  }
})

test('400 报错里的历史与预留不进入已用，回退到同口径有效回复', () => {
  const compaction = { id: 'c1', createdAt: 100 }
  const source = { model: 'deepseek-flash', compactionId: 'c1' }
  const prior = reply({
    id: 'a1',
    createdAt: 120,
    usage: usage({ input_tokens: 800, output_tokens: 50 }),
    usageSource: source,
  })
  const failed = reply({
    id: 'a2',
    createdAt: 130,
    status: 'error',
    usage: undefined,
    error: {
      kind: 'http',
      status: 400,
      message:
        "This model's maximum context length is 1,048,576 tokens. However, you requested 1,049,287 tokens (961,747 in the messages, 87,540 in the completion).",
    },
  })
  const latest = latestUsageReply([prior, failed])
  assert.equal(latest?.id, 'a1')
  assert.equal(usageTokensForContext(latest, 'deepseek-flash', source, compaction), 850)
})

test('上下文用量要求模型、检查点与来源都有效', () => {
  const compaction = { id: 'c1', createdAt: 100 }
  const source = { model: 'deepseek-flash', compactionId: 'c1' }
  const current = reply({
    createdAt: 120,
    usage: usage({
      input_tokens: 800,
      cache_read_input_tokens: 100,
      output_tokens: 50,
    }),
    usageSource: source,
  })
  assert.equal(usageTokensForContext(current, 'deepseek-flash', source, compaction), 950)
  assert.equal(usageTokensForContext(current, 'deepseek-v4-pro', source, compaction), null)
  assert.equal(usageTokensForContext(current, 'deepseek-flash', source, undefined), null)
  assert.equal(
    usageTokensForContext(current, 'deepseek-flash', { ...source, compactionId: 'c0' }, compaction),
    null
  )

  // 旧数据没有来源记录：有检查点时只能退回创建时间，没有检查点则按来源未知
  const legacy = reply({
    createdAt: 120,
    usage: usage({ input_tokens: 500 }),
  })
  assert.equal(usageTokensForContext(legacy, 'deepseek-flash', undefined, compaction), 500)
  assert.equal(usageTokensForContext(legacy, 'deepseek-flash', undefined, undefined), null)

  assert.equal(usageTokensForContext(undefined, 'deepseek-flash', undefined, undefined), null)
  assert.equal(usageTokensForContext(legacy, '', undefined, compaction), null)
  const bad = reply({ createdAt: 120, usage: usage({ input_tokens: -10 }), usageSource: source })
  assert.equal(usageTokensForContext(bad, 'deepseek-flash', source, compaction), null)
})

test('用量按发送时模型认领：旧模型的最新用量不能除当前模型窗口', () => {
  const latest = reply({
    model: 'deepseek-flash',
    usage: usage({ input_tokens: 865900, output_tokens: 50 }),
  })
  assert.equal(usageReplyForModel(latest, 'deepseek-flash'), latest)
  assert.equal(usageReplyForModel(latest, 'deepseek-v4-pro'), undefined)
  assert.equal(usageReplyForModel(latest, null), undefined)
  assert.equal(usageReplyForModel(undefined, 'deepseek-flash'), undefined)
})

test('来源记录里的模型也参与认领，空模型 id 不匹配', () => {
  const latest = reply({
    model: 'deepseek-flash',
    usage: usage({ input_tokens: 100 }),
  })
  assert.equal(
    usageReplyForModel(latest, 'deepseek-v4-pro', {
      model: 'deepseek-flash',
      compactionId: null,
    }),
    undefined
  )
  assert.equal(
    usageReplyForModel(latest, 'deepseek-v4-pro', {
      model: 'deepseek-v4-pro',
      compactionId: null,
    }),
    latest
  )
  assert.equal(
    usageReplyForModel(latest, 'deepseek-flash', { model: '', compactionId: null }),
    undefined
  )
})

test('请求来源优先于创建时间：压缩后续写或重试的用量仍属当前上下文', () => {
  const compaction = { id: 'c1', createdAt: 100 }
  assert.equal(
    usageContextState(
      { createdAt: 10 },
      { model: 'deepseek-flash', compactionId: 'c1' },
      compaction
    ),
    'current'
  )
  assert.equal(
    usageContextState(
      { createdAt: 10 },
      { model: 'deepseek-flash', compactionId: null },
      compaction
    ),
    'stale'
  )
  assert.equal(
    usageContextState(
      { createdAt: 10 },
      { model: 'deepseek-flash', compactionId: 'c0' },
      compaction
    ),
    'stale'
  )
})

test('来源状态三分：确认未压缩、使用某个检查点、来源未知', () => {
  const reply = { createdAt: 50 }
  const compaction = { id: 'c1', createdAt: 100 }
  assert.equal(
    usageContextState(reply, { model: 'deepseek-flash', compactionId: null }, undefined),
    'current'
  )
  assert.equal(
    usageContextState(reply, { model: 'deepseek-flash', compactionId: null }, compaction),
    'stale'
  )
  assert.equal(
    usageContextState(reply, { model: 'deepseek-flash', compactionId: 'c1' }, compaction),
    'current'
  )
  assert.equal(
    usageContextState(reply, { model: 'deepseek-flash', compactionId: 'c1' }, undefined),
    'stale'
  )
  assert.equal(usageContextState(reply, undefined, undefined), 'unknown')
  assert.equal(usageContextState(reply, undefined, compaction), 'stale')
  assert.equal(usageContextState({ createdAt: 120 }, undefined, compaction), 'current')
  assert.equal(usageContextState(undefined, undefined, compaction), 'current')
})

test('撤销压缩后，压缩期间测得的用量属于旧上下文', () => {
  assert.equal(
    usageContextState(
      { createdAt: 200 },
      { model: 'deepseek-flash', compactionId: 'c1' },
      undefined
    ),
    'stale'
  )
  // 压缩后没发过请求就撤销：来源确认未压缩，原先的全量读数仍然有效
  assert.equal(
    usageContextState(
      { createdAt: 200 },
      { model: 'deepseek-flash', compactionId: null },
      undefined
    ),
    'current'
  )
  assert.equal(usageContextState({ createdAt: 200 }, undefined, undefined), 'unknown')
  assert.equal(
    usageContextState({ createdAt: 200 }, undefined, { id: 'c1', createdAt: 100 }),
    'current'
  )
})

test('属性：旧数据有检查点时按创建时间判定，没有检查点时一律来源未知', () => {
  let seed = 20261205
  const next = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed
  }
  for (let index = 0; index < 300; index += 1) {
    const item = { createdAt: next() % 100000 }
    const compaction = { createdAt: next() % 100000 }
    assert.equal(
      usageContextState(item, undefined, compaction),
      item.createdAt < compaction.createdAt ? 'stale' : 'current'
    )
    assert.equal(usageContextState(item, undefined, undefined), 'unknown')
  }
})
