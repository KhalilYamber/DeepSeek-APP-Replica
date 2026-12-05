import assert from 'node:assert/strict'
import { test } from 'node:test'

import { toRequestMessages } from '../src/services/chat/reply.ts'
import type { AssistantMessage, Message, UserMessage } from '../src/services/chat/types.ts'

const user = (id: string, content = '问题'): UserMessage => ({
  id,
  role: 'user',
  content,
  files: [],
  createdAt: 1,
})

const reply = (id: string, text = '回答', latestReminder?: string): AssistantMessage => ({
  id,
  role: 'assistant',
  createdAt: 2,
  model: 'deepseek-flash',
  prefix: true,
  status: 'done',
  blocks: [{ type: 'text', text, citations: [] }],
  ...(latestReminder ? { latestReminder } : {}),
})

const roles = (messages: ReturnType<typeof toRequestMessages>) =>
  messages.map((message) => message.role)

const reminders = (messages: ReturnType<typeof toRequestMessages>) =>
  messages.filter((message) => message.role === 'latest_reminder')

test('pro 新会话：历史与当前都不发 latest_reminder', () => {
  const history: Message[] = [user('u1'), reply('a1', '答', '2026-12-01,星期一,Web,中文')]
  const messages = toRequestMessages(
    history,
    user('u2'),
    undefined,
    false,
    '2026-12-05,星期五,Web,中文',
    false
  )
  assert.deepEqual(roles(messages), ['user', 'assistant', 'user'])
  assert.equal(reminders(messages).length, 0)
})

test('flash 保持：历史与当前按原规则插入，且紧挨 user 之前', () => {
  const history: Message[] = [user('u1'), reply('a1', '答', '2026-12-01,星期一,Web,中文')]
  const messages = toRequestMessages(
    history,
    user('u2'),
    undefined,
    false,
    '2026-12-05,星期五,Web,中文',
    true
  )
  assert.deepEqual(roles(messages), [
    'latest_reminder',
    'user',
    'assistant',
    'latest_reminder',
    'user',
  ])
  for (let index = 0; index < messages.length; index += 1) {
    if (messages[index].role === 'latest_reminder') {
      assert.equal(messages[index + 1]?.role, 'user')
    }
  }
})

test('flash 相同快照只发一次', () => {
  const same = '2026-12-05,星期五,Web,中文'
  const history: Message[] = [user('u1'), reply('a1', '答', same)]
  const messages = toRequestMessages(history, user('u2'), undefined, false, same, true)
  assert.equal(reminders(messages).length, 1)
  assert.deepEqual(roles(messages), ['latest_reminder', 'user', 'assistant', 'user'])
})

test('pro 续写：prefix 的历史快照也不进请求体，正文仍保留', () => {
  const history: Message[] = [user('u1'), reply('a1', '答', '2026-12-01,星期一,Web,中文')]
  const prefix = reply('a2', '半截回答', '2026-12-05,星期五,Web,中文')
  const messages = toRequestMessages(
    history,
    user('u2'),
    prefix,
    true,
    '2026-12-05,星期五,Web,中文',
    false
  )
  assert.equal(reminders(messages).length, 0)
  const last = messages.at(-1)
  assert.equal(last?.role, 'assistant')
  assert.equal(
    last?.role === 'assistant'
      ? last.content.some((block) => block.type === 'text' && block.text === '半截回答')
      : false,
    true
  )
})

test('省略角色不修改本地快照', () => {
  const history: Message[] = [user('u1'), reply('a1', '答', 'D1')]
  toRequestMessages(history, user('u2'), undefined, false, 'D2', false)
  assert.equal((history[1] as AssistantMessage).latestReminder, 'D1')
})
