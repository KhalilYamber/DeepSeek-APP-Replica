import assert from 'node:assert/strict'
import { test } from 'node:test'

import type { AssistantMessage } from '../src/services/chat/types.ts'
import {
  contextLimitForReply,
  contextLimitStaleForReply,
  isContextLimitError,
  isTruncatedRequestBody,
  parseContextLimitError,
} from '../src/services/chat/contextError.ts'

const context =
  "This model's maximum context length is 1,048,576 tokens. However, you requested 1,049,287 tokens (961,747 in the messages, 87,540 in the completion)."

const errorReply = (patch: Partial<AssistantMessage> = {}): AssistantMessage =>
  ({
    id: 'a',
    role: 'assistant',
    createdAt: 20,
    model: 'deepseek-flash',
    prefix: false,
    status: 'error',
    blocks: [],
    error: { kind: 'http', status: 400, message: context },
    ...patch,
  }) as AssistantMessage

test('上下文超限的四个数字来自服务端原文', () => {
  assert.deepEqual(parseContextLimitError(context), {
    history: 961747,
    reserved: 87540,
    limit: 1048576,
    excess: 711,
  })
  assert.equal(isContextLimitError(context), true)
})

test('缺数字或无超出时不捏造细节，其他 400 不被误判', () => {
  assert.equal(parseContextLimitError('maximum context length reached'), null)
  assert.equal(
    parseContextLimitError(
      'maximum context length is 100 tokens (50 in the messages, 20 in the completion)'
    ),
    null
  )
  assert.equal(isContextLimitError('Invalid attachment purpose'), false)
})

test('仅把 JSON 起始处 EOF 识别为请求未完整送达', () => {
  assert.equal(
    isTruncatedRequestBody(
      'Failed to parse the request body as JSON: EOF while parsing a value at line 1 column 0'
    ),
    true
  )
  assert.equal(isTruncatedRequestBody('Invalid attachment purpose'), false)
  assert.equal(
    isTruncatedRequestBody('Failed to parse the request body as JSON: expected object'),
    false
  )
})

test('只有当前模型、压缩检查点之后的 400 才作为预算读数', () => {
  const compaction = { id: 'c1', createdAt: 10 }
  assert.deepEqual(contextLimitForReply(errorReply(), 'deepseek-flash', compaction), {
    history: 961747,
    reserved: 87540,
    limit: 1048576,
    excess: 711,
  })
  assert.equal(contextLimitForReply(errorReply(), 'deepseek-v4-pro', compaction), null)
  assert.equal(contextLimitForReply(errorReply({ model: null }), 'deepseek-flash', compaction), null)
  assert.equal(
    contextLimitForReply(errorReply(), 'deepseek-flash', { id: 'c1', createdAt: 21 }),
    null
  )
  assert.equal(
    contextLimitForReply(
      errorReply({ error: { kind: 'http', status: 500, message: context } }),
      'deepseek-flash',
      compaction
    ),
    null
  )
  assert.equal(
    contextLimitForReply(errorReply({ status: 'done' }), 'deepseek-flash', compaction),
    null
  )
  assert.equal(contextLimitForReply(undefined, 'deepseek-flash', compaction), null)
})

test('请求来源优先于创建时间：压缩后续写或重试的 400 仍算当前读数', () => {
  const reply = errorReply({ createdAt: 5 })
  const compaction = { id: 'c1', createdAt: 100 }
  assert.deepEqual(
    contextLimitForReply(reply, 'deepseek-flash', compaction, {
      model: 'deepseek-flash',
      compactionId: 'c1',
    }),
    { history: 961747, reserved: 87540, limit: 1048576, excess: 711 }
  )
  // 来源确认未压缩、或来自别的检查点：这条 400 不属于当前压缩上下文
  assert.equal(
    contextLimitForReply(reply, 'deepseek-flash', compaction, {
      model: 'deepseek-flash',
      compactionId: null,
    }),
    null
  )
  assert.equal(
    contextLimitForReply(reply, 'deepseek-flash', compaction, {
      model: 'deepseek-flash',
      compactionId: 'c0',
    }),
    null
  )
  // 没有来源字段且当前没有检查点：旧存档不能冒充完整上下文读数
  assert.equal(contextLimitForReply(reply, 'deepseek-flash', undefined), null)
  assert.equal(contextLimitStaleForReply(reply, 'deepseek-flash', undefined), true)
  // 撤销压缩后，基于旧压缩发出的 400 不能算进当前全量上下文
  assert.equal(
    contextLimitForReply(reply, 'deepseek-flash', undefined, {
      model: 'deepseek-flash',
      compactionId: 'c1',
    }),
    null
  )
  assert.equal(contextLimitForReply(errorReply({ model: '' }), '', undefined), null)
})

test('撤销压缩后，压缩期间 400 的数字不再顶替当前上下文', () => {
  const reply = errorReply({ createdAt: 5 })
  // 压缩期间发出的 400：撤销后来源仍是 c1，当前已无压缩
  assert.equal(
    contextLimitStaleForReply(reply, 'deepseek-flash', undefined, {
      model: 'deepseek-flash',
      compactionId: 'c1',
    }),
    true
  )
  assert.equal(
    contextLimitForReply(reply, 'deepseek-flash', undefined, {
      model: 'deepseek-flash',
      compactionId: 'c1',
    }),
    null
  )
  // 压缩后没发过请求就撤销：压缩前的 400 按创建时间口径已过期，同样待更新
  assert.equal(
    contextLimitStaleForReply(reply, 'deepseek-flash', { id: 'c1', createdAt: 10 }),
    true
  )
  // 旧存档没有来源记录、当前也没有检查点：无法证明 400 来自完整上下文，按待更新处理
  assert.equal(contextLimitStaleForReply(errorReply(), 'deepseek-flash', undefined), true)
  assert.equal(contextLimitForReply(errorReply(), 'deepseek-flash', undefined), null)
  // 来源确认未压缩的正常 400 仍算当前读数
  assert.equal(
    contextLimitStaleForReply(errorReply(), 'deepseek-flash', undefined, {
      model: 'deepseek-flash',
      compactionId: null,
    }),
    false
  )
  assert.deepEqual(
    contextLimitForReply(errorReply(), 'deepseek-flash', undefined, {
      model: 'deepseek-flash',
      compactionId: null,
    }),
    { history: 961747, reserved: 87540, limit: 1048576, excess: 711 }
  )
  // 来源与当前压缩一致时不算过期
  assert.equal(
    contextLimitStaleForReply(errorReply(), 'deepseek-flash', { id: 'c1', createdAt: 10 }, {
      model: 'deepseek-flash',
      compactionId: 'c1',
    }),
    false
  )
  // 模型不同不据此判过期；非 400 或数字不全也不算
  assert.equal(
    contextLimitStaleForReply(errorReply(), 'deepseek-v4-pro', undefined, {
      model: 'deepseek-flash',
      compactionId: 'c1',
    }),
    false
  )
  assert.equal(
    contextLimitStaleForReply(
      errorReply({ error: { kind: 'http', status: 500, message: context } }),
      'deepseek-flash',
      undefined,
      { model: 'deepseek-flash', compactionId: 'c1' }
    ),
    false
  )
  assert.equal(
    contextLimitStaleForReply(
      errorReply({ error: { kind: 'http', status: 400, message: 'maximum context length' } }),
      'deepseek-flash',
      undefined,
      { model: 'deepseek-flash', compactionId: 'c1' }
    ),
    false
  )
})
