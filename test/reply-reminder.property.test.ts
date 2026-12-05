import assert from 'node:assert/strict'
import { test } from 'node:test'

import { toRequestMessages } from '../src/services/chat/reply.ts'
import { supportsReminderRole } from '../src/services/models/parse.ts'
import type { AssistantMessage, Message, UserMessage } from '../src/services/chat/types.ts'

/** 固定种子的伪随机：同一批输入每次重放，失败可复现 */
const makeRandom = (seed: number) => () => {
  seed |= 0
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const rng = makeRandom(20261205)
const int = (min: number, max: number) => min + Math.floor(rng() * (max - min + 1))
const pick = <T>(items: readonly T[]) => items[int(0, items.length - 1)]

const CASES = 300
const MODELS = ['deepseek-flash', 'deepseek-v4-pro', 'ghost-model', '', 'DeepSeek-Flash']
const REMINDERS = [undefined, '', '2026-12-01,星期一,Web,中文', '2026-12-05,星期五,,Web,中文', 'x']

const user = (id: string, content = '问题'): UserMessage => ({
  id,
  role: 'user',
  content,
  files: [],
  createdAt: 1,
})

const reply = (id: string, latestReminder?: string): AssistantMessage => ({
  id,
  role: 'assistant',
  createdAt: 2,
  model: 'deepseek-flash',
  prefix: true,
  status: 'done',
  blocks: [{ type: 'text', text: '回答', citations: [] }],
  ...(latestReminder === undefined ? {} : { latestReminder }),
})

const rolesAfterRemoval = (messages: ReturnType<typeof toRequestMessages>) =>
  messages.filter((message) => message.role !== 'latest_reminder').map((message) => message.role)

const expectedRoles = (rounds: number) => [
  ...Array.from({ length: rounds }, () => ['user', 'assistant'] as const).flat(),
  'user' as const,
]

test('属性：不支持扩展角色的模型，历史与当前 latest_reminder 一条都不发', () => {
  for (let index = 0; index < CASES; index += 1) {
    const rounds = int(0, 5)
    const history: Message[] = []
    for (let round = 0; round < rounds; round += 1) {
      history.push(user(`u${round}`), reply(`a${round}`, pick(REMINDERS)))
    }
    const question = user(`q${index}`)
    const current = pick(REMINDERS)
    const model = pick(MODELS)
    const include = supportsReminderRole(model)
    const messages = toRequestMessages(history, question, undefined, false, current, include)

    if (!include) {
      assert.equal(
        messages.some((message) => message.role === 'latest_reminder'),
        false,
        `模型 ${JSON.stringify(model)} 不应出现 latest_reminder`
      )
    }
    assert.deepEqual(
      rolesAfterRemoval(messages),
      expectedRoles(rounds),
      '过滤 reminder 后消息顺序必须不变'
    )
  }
})

test('属性：支持扩展角色的模型，每条 latest_reminder 都紧挨 user 之前且不重复', () => {
  for (let index = 0; index < CASES; index += 1) {
    const rounds = int(0, 5)
    const history: Message[] = []
    for (let round = 0; round < rounds; round += 1) {
      history.push(user(`u${round}`), reply(`a${round}`, pick(REMINDERS)))
    }
    const current = pick(REMINDERS)
    const messages = toRequestMessages(history, user(`q${index}`), undefined, false, current, true)
    const reminders = messages.filter((message) => message.role === 'latest_reminder')

    for (let at = 0; at < messages.length; at += 1) {
      if (messages[at].role === 'latest_reminder') {
        assert.equal(messages[at + 1]?.role, 'user', 'reminder 必须紧跟 user')
      }
    }
    for (let at = 1; at < reminders.length; at += 1) {
      assert.notEqual(
        (reminders[at] as { content: string }).content,
        (reminders[at - 1] as { content: string }).content,
        '相同快照不得连续重复'
      )
    }
    assert.ok(reminders.length <= rounds + 1, 'reminder 数不得超过历史轮数加当前轮')
  }
})

test('属性：省略 reminder 不修改历史里的本地快照', () => {
  for (let index = 0; index < CASES; index += 1) {
    const rounds = int(1, 5)
    const history: Message[] = []
    const before: Array<string | undefined> = []
    for (let round = 0; round < rounds; round += 1) {
      const reminder = pick(REMINDERS)
      history.push(user(`u${round}`), reply(`a${round}`, reminder))
      before.push(reminder)
    }
    toRequestMessages(history, user(`q${index}`), undefined, false, pick(REMINDERS), false)
    const after = history
      .filter((message): message is AssistantMessage => message.role === 'assistant')
      .map((message) => message.latestReminder)
    assert.deepEqual(after, before, '快照必须原样留在本地消息上')
  }
})

test('属性：只有已知 flash 接受 latest_reminder 角色', () => {
  for (const model of MODELS) {
    assert.equal(supportsReminderRole(model), model === 'deepseek-flash', model)
  }
})
