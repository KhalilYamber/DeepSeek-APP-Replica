import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

import { EXPORT_FORMAT_VERSION } from '../src/services/chat/history/format.ts'

/**
 * 导出格式的冻结测试。
 *
 * 归档是跨版本、跨设备的交换格式：新字段一旦漏进 zip，旧版 App 会整包拒绝
 * （schema.ts 的 checkManifest 只认版本 3）。所以这里不测业务，只测「格式有没有被改」：
 * 版本号、会话层与消息层的键集合、以及新增的本地字段有没有混进导出路径。
 *
 * 之所以读源码而不是 import toArchive：toArchive 带运行时依赖（branches / describe），
 * 而本仓测试靠 Node 的类型剥离直跑 .ts，解析不了源码里的 `./x.js`。
 */

const source = (path: string): string =>
  readFileSync(new URL(`../src/services/chat/history/${path}`, import.meta.url), 'utf8')

/** 从 open 位置的 '{' 起，返回到匹配的 '}' 之间的正文 */
const block = (text: string, open: number): string => {
  let depth = 0
  for (let index = open; index < text.length; index += 1) {
    const char = text[index]
    if (char === '{') {
      depth += 1
    } else if (char === '}') {
      depth -= 1
      if (depth === 0) {
        return text.slice(open + 1, index)
      }
    }
  }
  throw new Error('括号没有配对')
}

/** 取对象 / 类型字面量在顶层声明的键名；嵌套对象里的键不算，注释行跳过 */
const topLevelKeys = (body: string): string[] => {
  const keys: string[] = []
  let depth = 0
  for (const line of body.split('\n')) {
    const trimmed = line.trim()
    if (depth === 0 && !trimmed.startsWith('/') && !trimmed.startsWith('...')) {
      // 带冒号的字段与简写字段（`messages,`）都要认
      const match = /^([A-Za-z_][\w]*)(\?)?:/.exec(trimmed) ?? /^([A-Za-z_][\w]*),?$/.exec(trimmed)
      if (match) {
        keys.push(match[1])
      }
    }
    for (const char of line) {
      if (char === '{' || char === '[' || char === '(') {
        depth += 1
      } else if (char === '}' || char === ']' || char === ')') {
        depth -= 1
      }
    }
  }
  return keys
}

/** format.ts 里某个 `export type X = { ... }` 的顶层字段 */
const typeKeys = (text: string, name: string): string[] => {
  const head = `export type ${name} = {`
  const start = text.indexOf(head)
  assert.ok(start >= 0, `format.ts 里找不到 ${name} 的定义`)
  return topLevelKeys(block(text, start + head.length - 1))
}

const format = source('format.ts')
const archive = source('toArchive.ts')

const sorted = (keys: string[]) => [...new Set(keys)].sort()

test('导出格式版本仍为 3（涨版本会让旧版 App 整包拒绝）', () => {
  assert.equal(EXPORT_FORMAT_VERSION, 3)
})

test('会话层写出的键与 SessionFile 定义一致，本地新字段不漏进 zip', () => {
  const body = block(archive, archive.indexOf('export const toSessionFile') + 1)
  const start = body.lastIndexOf('return {')
  assert.ok(start >= 0, 'toArchive.ts 里找不到 toSessionFile 的返回对象')
  const written = topLevelKeys(block(body, body.indexOf('{', start)))
  assert.deepEqual(sorted(written), sorted(typeKeys(format, 'SessionFile')))
  assert.equal(written.includes('prefs'), false, '会话级模型/档位不能写进归档')
})

test('消息层写出的键与 ChatMessage 定义一致，思考档位不写进 zip', () => {
  const body = block(archive, archive.indexOf('export const toSessionFile') + 1)
  const treeAt = body.indexOf('const tree = {')
  assert.ok(treeAt >= 0, '找不到消息树形字段')
  const treeKeys = topLevelKeys(block(body, body.indexOf('{', treeAt)))
  const messageAt = body.indexOf('...tree,')
  assert.ok(messageAt >= 0, '找不到消息对象的构造位置')
  const objectAt = body.lastIndexOf('return {', messageAt)
  const written = [...treeKeys, ...topLevelKeys(block(body, body.indexOf('{', objectAt)))]
  assert.deepEqual(sorted(written), sorted(typeKeys(format, 'ChatMessage')))
  assert.equal(written.includes('effort'), false, '思考档位属于本地字段，不能写进归档')
})

test('索引条目写出的键与 SessionIndexEntry 定义一致', () => {
  const at = archive.indexOf('export const toIndexEntry')
  assert.ok(at >= 0, '找不到 toIndexEntry')
  const start = archive.indexOf('=> (', at)
  assert.ok(start >= 0, 'toIndexEntry 的返回对象写法变了，请更新这条测试')
  const written = topLevelKeys(block(archive, archive.indexOf('{', start)))
  assert.deepEqual(sorted(written), sorted(typeKeys(format, 'SessionIndexEntry')))
})

test('字段集合本身没有被顺手扩过：会话 7 项、消息 9 项、索引 6 项', () => {
  assert.deepEqual(sorted(typeKeys(format, 'SessionFile')), [
    'current_message_id',
    'id',
    'inserted_at',
    'messages',
    'pinned',
    'title',
    'updated_at',
  ])
  assert.deepEqual(sorted(typeKeys(format, 'ChatMessage')), [
    'accumulated_token_usage',
    'fragments',
    'id',
    'inserted_at',
    'parent_id',
    'role',
    'search_enabled',
    'status',
    'thinking_enabled',
  ])
  assert.deepEqual(sorted(typeKeys(format, 'SessionIndexEntry')), [
    'id',
    'inserted_at',
    'message_count',
    'pinned',
    'title',
    'updated_at',
  ])
})
