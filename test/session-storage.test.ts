import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const runner = fileURLToPath(new URL('./stubs/session-storage-runner.mjs', import.meta.url))
const repo = fileURLToPath(new URL('..', import.meta.url))

/**
 * Node 没有 IndexedDB。子进程里把 idb 换成 test/stubs/idb.mjs，再调用真实的
 * db.saveSession / db.loadSession；这里只断言子进程退出码，场景断言在 runner 里。
 * 放子进程是为了让桩在 db.ts 第一次被加载前生效（其他测试会经 migrateGroups 间接加载它）。
 */
test('真实 saveSession / loadSession 保存并重载用量与 400 来源（本地 IndexedDB 桩）', () => {
  const result = spawnSync(process.execPath, [runner], { cwd: repo, stdio: 'inherit' })
  assert.equal(result.error, undefined, `无法启动本地存储回归脚本：${result.error?.message}`)
  assert.equal(result.status, 0, '本地存储回归脚本未通过')
})
