// Read-only before/after snapshot for an installed debug APK. No user text or API key is printed.
// Run on the same device with the app open: node _probe/data-preserve.mjs before
// After installing the new APK: node _probe/data-preserve.mjs after
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repo = resolve(fileURLToPath(new URL('.', import.meta.url)), '..')
const beforeFile = join(repo, 'screenshots', 'data-before.json')
const afterFile = join(repo, 'screenshots', 'data-after.json')
const mode = process.argv[2]
if (mode !== 'before' && mode !== 'after') {
  console.log('用法：node _probe/data-preserve.mjs before|after；先打开旧版，再覆盖安装新版')
  process.exit(mode === '--help' ? 0 : 2)
}

const capture = async () => {
  const open = () =>
    new Promise((resolve, reject) => {
      const request = indexedDB.open('chat-demo')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  const getAll = (db, name) =>
    new Promise((resolve, reject) => {
      const request = db.transaction(name, 'readonly').objectStore(name).getAll()
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  const stable = (value) => {
    if (Array.isArray(value)) return value.map(stable)
    if (value && typeof value === 'object') {
      const out = {}
      for (const key of Object.keys(value).sort()) out[key] = stable(value[key])
      return out
    }
    return value
  }
  const hash = async (value) => {
    const bytes =
      typeof value === 'string'
        ? new TextEncoder().encode(value)
        : value instanceof Blob
          ? await value.arrayBuffer()
          : new TextEncoder().encode(JSON.stringify(stable(value)))
    const digest = await crypto.subtle.digest('SHA-256', bytes)
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
  }
  const db = await open()
  const stores = Array.from(db.objectStoreNames).sort()
  const sessionRows = stores.includes('sessions') ? await getAll(db, 'sessions') : []
  const groupRows = stores.includes('groups') ? await getAll(db, 'groups') : []
  const fileRows = stores.includes('files') ? await getAll(db, 'files') : []
  const sessions = []
  for (const row of sessionRows) {
    sessions.push({
      id: row.id,
      titleHash: await hash(row.title ?? ''),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      groupId: row.groupId ?? null,
      messages: row.messages?.length ?? 0,
      jsonHash: await hash(row),
    })
  }
  sessions.sort((a, b) => a.id.localeCompare(b.id))
  const groups = []
  for (const row of groupRows) {
    groups.push({
      id: row.id,
      nameHash: await hash(row.name ?? ''),
      createdAt: row.createdAt,
      jsonHash: await hash(row),
    })
  }
  groups.sort((a, b) => a.id.localeCompare(b.id))
  const files = []
  for (const row of fileRows) {
    files.push({
      id: row.id,
      size: row.blob.size,
      type: row.blob.type,
      sha256: await hash(row.blob),
    })
  }
  files.sort((a, b) => a.id.localeCompare(b.id))
  const storage = {}
  for (const key of Object.keys(localStorage).sort()) {
    if (
      key.startsWith('chat-demo:') &&
      !['chat-demo:model-list', 'chat-demo:diagnostics', 'chat-demo:groups-migrated-13'].includes(
        key
      )
    ) {
      storage[key] = await hash(localStorage.getItem(key))
    }
  }
  db.close()
  return {
    environment: { userAgent: navigator.userAgent, origin: location.origin },
    dbVersion: db.version,
    stores,
    sessions,
    groups,
    files,
    storage,
  }
}

const output = execFileSync(
  process.execPath,
  [join(repo, 'tools', 'webview-eval.mjs'), `(${capture.toString()})()`],
  {
    cwd: repo,
    encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024,
  }
)
const marker = output.indexOf('RESULT: ')
if (marker < 0) throw new Error('WebView 没有返回数据快照')
const snapshot = JSON.parse(output.slice(marker + 8))
const file = mode === 'before' ? beforeFile : afterFile
await writeFile(file, `${JSON.stringify(snapshot, null, 2)}\n`)
console.log(
  `${mode}: DB v${snapshot.dbVersion}，${snapshot.sessions.length} 会话，${snapshot.groups.length} 分组，${snapshot.files.length} 附件，${Object.keys(snapshot.storage).length} 个用户存储键`
)
if (mode === 'after') {
  const before = JSON.parse(await readFile(beforeFile, 'utf8'))
  assert.equal(snapshot.environment.origin, before.environment.origin, 'WebView origin 变化')
  assert.ok(snapshot.dbVersion >= before.dbVersion, '数据库版本下降')
  for (const store of before.stores)
    assert.ok(snapshot.stores.includes(store), `旧 store 丢失：${store}`)
  assert.deepEqual(snapshot.sessions, before.sessions, '会话数据变化')
  assert.deepEqual(snapshot.groups, before.groups, '分组数据变化')
  assert.deepEqual(snapshot.files, before.files, '附件数据变化')
  assert.deepEqual(snapshot.storage, before.storage, '用户设置／头像／壁纸／草稿变化')
  console.log('PASS  覆盖安装前后四类数据逐项相等；旧 store 全保留，数据库版本未下降')
}
