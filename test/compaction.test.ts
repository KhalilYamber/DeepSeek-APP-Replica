import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  applyCompaction,
  compactionOnPath,
  planCompaction,
  removeCompaction,
  splitByBudget,
} from '../src/services/chat/compaction.ts'
import { toRequestMessages } from '../src/services/chat/reply.ts'
import type { AssistantMessage, Compaction, Message, UserMessage } from '../src/services/chat/types.ts'

const user = (id: string): UserMessage => ({
  id,
  role: 'user',
  content: '问题',
  files: [],
  createdAt: 1,
})

const reply = (id: string): AssistantMessage => ({
  id,
  role: 'assistant',
  createdAt: 2,
  model: 'deepseek-flash',
  prefix: true,
  status: 'done',
  blocks: [{ type: 'text', text: '回答', citations: [] }],
})

const rounds = (count: number): Message[] =>
  Array.from({ length: count }, (_, index) => [
    user(`u${index}`),
    reply(`a${index}`),
  ]).flat()

const checkpoint = (anchorMessageId: string): Compaction => ({
  id: 'c1',
  anchorMessageId,
  summary: '之前的对话摘要',
  createdAt: 3,
  rounds: 4,
  model: 'deepseek-flash',
})

test('压缩计划：只选完整轮次，保留最近两轮', () => {
  const path = rounds(6)
  const plan = planCompaction(path, 2)
  assert.ok(plan)
  assert.equal(plan.rounds, 4)
  assert.equal(plan.anchorMessageId, 'a3')
  assert.deepEqual(
    plan.pairs.map(([question, answer]) => [question.id, answer.id]),
    [
      ['u0', 'a0'],
      ['u1', 'a1'],
      ['u2', 'a2'],
      ['u3', 'a3'],
    ]
  )
})

test('压缩计划：轮次不足时返回 null', () => {
  assert.equal(planCompaction(rounds(2), 2), null)
  assert.equal(planCompaction(rounds(1), 2), null)
  assert.equal(planCompaction([], 2), null)
})

test('预算分段：每段完整、不重叠，拼接后等于原轮次', () => {
  const plan = planCompaction(rounds(8), 2)
  assert.ok(plan)
  const segments = splitByBudget(plan.pairs, 10)
  assert.ok(segments.length > 1)
  assert.deepEqual(
    segments.flat().map(([question]) => question.id),
    plan.pairs.map(([question]) => question.id)
  )
  for (const segment of segments) {
    assert.ok(segment.length > 0)
  }
})

test('请求序列化：锚点之前的轮次被跳过，之后保留', () => {
  const history = rounds(6)
  const messages = toRequestMessages(
    history,
    user('q'),
    undefined,
    false,
    undefined,
    false,
    'a3'
  )
  assert.deepEqual(
    messages.map((message) => message.role),
    ['user', 'assistant', 'user', 'assistant', 'user']
  )
})

test('请求序列化：锚点不在历史里时整段保留', () => {
  const messages = toRequestMessages(
    rounds(3),
    user('q'),
    undefined,
    false,
    undefined,
    false,
    'missing'
  )
  assert.deepEqual(
    messages.map((message) => message.role),
    ['user', 'assistant', 'user', 'assistant', 'user', 'assistant', 'user']
  )
})

test('检查点只对包含锚点的分支生效', () => {
  const path = rounds(4)
  assert.equal(compactionOnPath(path, checkpoint('a2')), true)
  assert.equal(compactionOnPath(path, checkpoint('missing')), false)
  assert.equal(compactionOnPath(path, undefined), false)
})

test('空锚点不匹配空消息 id', () => {
  assert.equal(compactionOnPath([reply('')], checkpoint('')), false)
  assert.equal(compactionOnPath([], checkpoint('')), false)
})

test('应用与撤销只改检查点，不改原始消息', () => {
  const session = {
    id: 's',
    title: '',
    createdAt: 1,
    updatedAt: 1,
    messages: rounds(3),
  }
  const applied = applyCompaction(session, checkpoint('a1'))
  assert.equal(applied.compaction?.anchorMessageId, 'a1')
  assert.equal(applied.messages, session.messages)
  const removed = removeCompaction(applied)
  assert.equal(removed.compaction, undefined)
  assert.equal(removed.messages, session.messages)
  assert.equal(removeCompaction(session), session)
})
