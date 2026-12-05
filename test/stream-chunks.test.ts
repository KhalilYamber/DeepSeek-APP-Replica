import assert from 'node:assert/strict'
import test from 'node:test'
import { streamMarkdownChunks } from '../src/services/markdown/streamChunks.ts'

test('流式分段合并后与原文逐字相同，旧边界不会因新文本移动', () => {
  let text = ''
  let previous: string[] = []
  for (let i = 0; i < 120; i++) {
    text += `第 ${i} 段 **正文**\n\n`
    const result = streamMarkdownChunks(text, 80)
    assert.equal(result.complete.join('') + result.tail, text)
    assert.deepEqual(result.complete.slice(0, previous.length), previous)
    previous = result.complete
  }
  assert.ok(previous.length > 1)
})

test('代码围栏和块公式内的空行不切段', () => {
  const input = '开头正文\n\n```ts\nconst a = 1\n\nconst b = 2\n```\n\n$$\na+b\n\n=c\n$$\n\n结尾'
  const result = streamMarkdownChunks(input, 1)
  assert.equal(result.complete.join('') + result.tail, input)
  assert.ok(result.complete.some((part) => part.includes('const a = 1\n\nconst b = 2')))
  assert.ok(result.complete.some((part) => part.includes('a+b\n\n=c')))
})

test('未完成段落一直留在尾部', () => {
  const result = streamMarkdownChunks('第一段\n\n未写完的 **段落', 1)
  assert.deepEqual(result.complete, ['第一段\n\n'])
  assert.equal(result.tail, '未写完的 **段落')
})
