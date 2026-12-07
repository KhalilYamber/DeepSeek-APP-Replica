import assert from 'node:assert/strict'
import { test } from 'node:test'

import type { MessageUsage } from '../src/services/api/types.ts'
import { normalizeSession } from '../src/services/chat/branches.ts'
import { readRequestSource } from '../src/services/chat/requestSource.ts'
import { toRequestMessages } from '../src/services/chat/reply.ts'
import type {
  AssistantMessage,
  RequestSource,
  Session,
  UserMessage,
} from '../src/services/chat/types.ts'
import { usageContextState } from '../src/services/contextUsage.ts'

const usage: MessageUsage = {
  input_tokens: 65536,
  cache_creation_input_tokens: 0,
  cache_read_input_tokens: 0,
  output_tokens: 50,
}

const source = (compactionId: string | null): RequestSource => ({
  model: 'deepseek-flash',
  compactionId,
})

const user = (id: string): UserMessage => ({
  id,
  role: 'user',
  content: '问题',
  files: [],
  createdAt: 1,
})

const reply = (patch: Partial<AssistantMessage> = {}): AssistantMessage => ({
  id: 'a1',
  role: 'assistant',
  createdAt: 10,
  model: 'deepseek-flash',
  prefix: true,
  status: 'done',
  blocks: [{ type: 'text', text: '回答' }],
  usage,
  ...patch,
})

/** 与 db.saveSession 一样，IndexedDB 保存的是整条会话对象（结构化克隆）。 */
const saveAndLoad = (session: Session): Session =>
  normalizeSession(structuredClone(session))

test('旧存档的可选来源字段缺失或形状不对时按来源未知处理', () => {
  assert.equal(readRequestSource(undefined), undefined)
  assert.equal(readRequestSource(null), undefined)
  assert.equal(readRequestSource({}), undefined)
  assert.equal(readRequestSource({ model: '', compactionId: null }), undefined)
  assert.equal(readRequestSource({ model: 'deepseek-flash', compactionId: 5 }), undefined)
  assert.deepEqual(readRequestSource({ model: 'deepseek-flash', compactionId: null }), {
    model: 'deepseek-flash',
    compactionId: null,
  })
  assert.deepEqual(
    readRequestSource({ model: 'deepseek-flash', compactionId: 'c1', extra: true }),
    { model: 'deepseek-flash', compactionId: 'c1' }
  )
})

test('保存并重新加载后，来源仍随用量恢复：撤销压缩不能把压缩期间读数冒充当前', () => {
  const saved: Session = {
    id: 's1',
    title: '',
    createdAt: 1,
    updatedAt: 2,
    rootMessageId: 'u1',
    messages: [user('u1'), reply({ usageSource: source('c1') })],
    compaction: {
      id: 'c1',
      anchorMessageId: 'a1',
      summary: '摘要',
      createdAt: 5,
      rounds: 1,
      model: 'deepseek-flash',
    },
  }
  const loaded = saveAndLoad(saved)
  const loadedReply = loaded.messages[1] as AssistantMessage
  assert.deepEqual(loadedReply.usage, usage)
  assert.deepEqual(loadedReply.usageSource, source('c1'))
  // 压缩还在：这次用量确实出自当前检查点
  assert.equal(
    usageContextState(
      loadedReply,
      readRequestSource(loadedReply.usageSource),
      loaded.compaction
    ),
    'current'
  )

  // 撤销后重新保存/加载：来源仍记得那次请求用过 c1，不能当作完整上下文读数
  const undone: Session = { ...loaded }
  delete undone.compaction
  const reloaded = saveAndLoad(undone)
  const reloadedReply = reloaded.messages[1] as AssistantMessage
  assert.deepEqual(reloadedReply.usageSource, source('c1'))
  assert.equal(
    usageContextState(reloadedReply, readRequestSource(reloadedReply.usageSource), undefined),
    'stale'
  )
})

test('旧存档缺来源字段：不能假定未压缩，也不能把未知混成确认未压缩', () => {
  const saved: Session = {
    id: 's2',
    title: '',
    createdAt: 1,
    updatedAt: 2,
    rootMessageId: 'u1',
    messages: [user('u1'), reply()],
  }
  const loadedReply = saveAndLoad(saved).messages[1] as AssistantMessage
  assert.equal(loadedReply.usageSource, undefined)
  assert.equal(readRequestSource(loadedReply.usageSource), undefined)
  // 旧存档 + 没有检查点：来源未知，当前读数应显示待更新
  assert.equal(
    usageContextState(loadedReply, readRequestSource(loadedReply.usageSource), undefined),
    'unknown'
  )
  // 只有显式记下 compactionId: null 才算确认未压缩
  assert.equal(
    usageContextState(
      loadedReply,
      readRequestSource({ model: 'deepseek-flash', compactionId: null }),
      undefined
    ),
    'current'
  )
})

test('来源与用量只是本地读数元数据，不进入模型请求消息', () => {
  const history = [
    user('u1'),
    reply({
      usageSource: source('c1'),
      errorSource: source('c1'),
      error: { kind: 'http', status: 400, message: 'maximum context length' },
    }),
  ]
  const params = toRequestMessages(history, user('q'), undefined, false)
  const json = JSON.stringify(params)
  assert.deepEqual(
    params.map((message) => message.role),
    ['user', 'assistant', 'user']
  )
  assert.ok(!json.includes('usageSource'), '用量来源不能进入请求')
  assert.ok(!json.includes('errorSource'), '报错来源不能进入请求')
  assert.ok(!json.includes('compactionId'), '检查点元数据不能进入请求')
  assert.ok(!json.includes('input_tokens'), '本地用量不能进入请求')
})
