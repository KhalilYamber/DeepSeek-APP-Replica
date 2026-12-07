// 独立进程跑真实 saveSession / loadSession：先在干净进程里把 idb 换成桩，
// 再加载 db.ts。放在子进程里是为了避免其他测试先加载 db.ts、把真实 idb 缓存下来。
// 覆盖：压缩期间用量、压缩期间 400、撤销后重载、旧存档缺来源。
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'

const usage = {
  input_tokens: 65536,
  cache_creation_input_tokens: 0,
  cache_read_input_tokens: 0,
  output_tokens: 50,
}

const user = (id) => ({
  id,
  role: 'user',
  content: '问题',
  files: [],
  createdAt: 1,
})

const reply = (patch = {}) => ({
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

const session = (id, compaction, source) => ({
  id,
  title: '',
  createdAt: 1,
  updatedAt: 2,
  rootMessageId: 'u1',
  messages: [
    user('u1'),
    reply(source ? { usageSource: { model: 'deepseek-flash', compactionId: 'c1' } } : {}),
  ],
  ...(compaction
    ? {
        compaction: {
          id: 'c1',
          anchorMessageId: 'a1',
          summary: '摘要',
          createdAt: 5,
          rounds: 1,
          model: 'deepseek-flash',
        },
      }
    : {}),
})

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'idb') {
      return { url: new URL('./idb.mjs', import.meta.url).href, shortCircuit: true }
    }
    try {
      return nextResolve(specifier, context)
    } catch (error) {
      if (!specifier.endsWith('.js') || !context.parentURL) throw error
      const target = new URL(specifier, context.parentURL)
      const candidate = new URL(`${target.href.slice(0, -3)}.ts`)
      if (!existsSync(fileURLToPath(candidate))) throw error
      return { url: candidate.href, shortCircuit: true }
    }
  },
})

const db = await import('../../src/services/chat/db.ts')
const { usageContextState } = await import('../../src/services/contextUsage.ts')
const { contextLimitForReply, contextLimitStaleForReply } = await import(
  '../../src/services/chat/contextError.ts'
)

const contextError =
  "This model's maximum context length is 1,048,576 tokens. However, you requested 1,049,287 tokens (961,747 in the messages, 87,540 in the completion)."

const errorReply = () => ({
  id: 'e1',
  role: 'assistant',
  createdAt: 10,
  model: 'deepseek-flash',
  prefix: false,
  status: 'error',
  blocks: [],
  error: { kind: 'http', status: 400, message: contextError },
  errorSource: { model: 'deepseek-flash', compactionId: 'c1' },
})

const errorSession = (id, source) => ({
  id,
  title: '',
  createdAt: 1,
  updatedAt: 2,
  rootMessageId: 'u1',
  messages: [
    user('u1'),
    source ? errorReply() : { ...errorReply(), errorSource: undefined },
  ],
  compaction: {
    id: 'c1',
    anchorMessageId: 'e1',
    summary: '摘要',
    createdAt: 5,
    rounds: 1,
    model: 'deepseek-flash',
  },
})

// 1. 压缩期间发出的用量：撤销后重新加载，来源仍记得用过 c1
await db.saveSession(session('storage-compacted', true, true))
const loaded = await db.loadSession('storage-compacted')
assert.ok(loaded, '会话应能从存储读回')
const loadedReply = loaded.messages[1]
assert.deepEqual(loadedReply.usage, usage)
assert.deepEqual(loadedReply.usageSource, { model: 'deepseek-flash', compactionId: 'c1' })
assert.equal(usageContextState(loadedReply, loadedReply.usageSource, loaded.compaction), 'current')

const undone = { ...loaded }
delete undone.compaction
await db.saveSession(undone)
const reloaded = await db.loadSession('storage-compacted')
const reloadedReply = reloaded.messages[1]
assert.deepEqual(reloadedReply.usageSource, { model: 'deepseek-flash', compactionId: 'c1' })
assert.equal(usageContextState(reloadedReply, reloadedReply.usageSource, reloaded.compaction), 'stale')

// 2. 旧存档缺字段：重新加载后仍是来源未知，不冒充「确认未压缩」
await db.saveSession(session('storage-legacy', false, false))
const legacy = await db.loadSession('storage-legacy')
const legacyReply = legacy.messages[1]
assert.equal(legacyReply.usageSource, undefined)
assert.equal(usageContextState(legacyReply, legacyReply.usageSource, undefined), 'unknown')

await db.saveSession({
  ...legacy,
  messages: [
    legacy.messages[0],
    { ...legacyReply, usageSource: { model: 'deepseek-flash', compactionId: null } },
  ],
})
const confirmed = await db.loadSession('storage-legacy')
const confirmedReply = confirmed.messages[1]
assert.deepEqual(confirmedReply.usageSource, { model: 'deepseek-flash', compactionId: null })
assert.equal(usageContextState(confirmedReply, confirmedReply.usageSource, undefined), 'current')

// 3. 压缩期间发出的 400：撤销后重新加载，错误来源仍记得用过 c1
await db.saveSession(errorSession('storage-error', true))
const errorLoaded = await db.loadSession('storage-error')
const errorReplyLoaded = errorLoaded.messages[1]
assert.equal(errorReplyLoaded.errorSource.compactionId, 'c1')
assert.deepEqual(
  contextLimitForReply(
    errorReplyLoaded,
    'deepseek-flash',
    errorLoaded.compaction,
    errorReplyLoaded.errorSource
  ),
  { history: 961747, reserved: 87540, limit: 1048576, excess: 711 }
)
const errorUndone = { ...errorLoaded }
delete errorUndone.compaction
await db.saveSession(errorUndone)
const errorReloaded = await db.loadSession('storage-error')
assert.equal(
  contextLimitForReply(
    errorReloaded.messages[1],
    'deepseek-flash',
    errorReloaded.compaction,
    errorReloaded.messages[1].errorSource
  ),
  null
)
assert.equal(
  contextLimitStaleForReply(
    errorReloaded.messages[1],
    'deepseek-flash',
    errorReloaded.compaction,
    errorReloaded.messages[1].errorSource
  ),
  true
)

// 4. 旧存档的 400 没有来源、当前也没有检查点：同样不能冒充当前读数
await db.saveSession({
  ...errorSession('storage-error-legacy', false),
  compaction: undefined,
})
const legacyError = await db.loadSession('storage-error-legacy')
assert.equal(legacyError.messages[1].errorSource, undefined)
assert.equal(
  contextLimitForReply(
    legacyError.messages[1],
    'deepseek-flash',
    legacyError.compaction,
    legacyError.messages[1].errorSource
  ),
  null
)
assert.equal(
  contextLimitStaleForReply(
    legacyError.messages[1],
    'deepseek-flash',
    legacyError.compaction,
    legacyError.messages[1].errorSource
  ),
  true
)

console.log('session-storage stub passed: 4 scenarios')
