import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  isContextLimitError,
  isTruncatedRequestBody,
  parseContextLimitError,
} from '../src/services/chat/contextError.ts'

const context =
  "This model's maximum context length is 1,048,576 tokens. However, you requested 1,049,287 tokens (961,747 in the messages, 87,540 in the completion)."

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
