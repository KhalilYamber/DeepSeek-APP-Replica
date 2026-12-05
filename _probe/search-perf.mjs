// Synthetic 20M-character search scan. No user data or network access.
import { performance } from 'node:perf_hooks'
import { searchAllSessions } from '../src/services/chat/search.ts'

const body = '普通文本 abc '.repeat(17000) // 153k characters per session
const sessions = Array.from({ length: 134 }, (_, index) => ({
  id: `perf-${index}`,
  title: '普通标题',
  createdAt: index,
  updatedAt: index,
  messages: [
    {
      id: `message-${index}`,
      role: 'user',
      content: body.slice(0, -3) + String(index).padStart(3, '0'),
      files: [],
      createdAt: index,
    },
  ],
}))
const characters = body.length * sessions.length
const start = performance.now()
const hits = searchAllSessions(sessions, '绝无此词')
const elapsed = performance.now() - start
console.log(
  `20M 搜索：${characters.toLocaleString('en-US')} 字符，${elapsed.toFixed(1)}ms，命中 ${hits.length}`
)
if (hits.length !== 0 || elapsed >= 300) process.exitCode = 1
