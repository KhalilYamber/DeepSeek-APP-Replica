import type { Message, Session, TextPart } from './types.js'

export type SearchSnippet = { before: string; match: string; after: string }

/** 每条命中对应一条消息；只有标题命中时 messageId 为 null。 */
export type SearchHit = {
  sessionId: string
  title: string
  at: number
  messageId: string | null
  snippet: SearchSnippet | null
  count: number
  hidden: boolean
  needsExpand: boolean
  position: number
}

const RADIUS = 26
const LONG_PREVIEW = 8000

/** 查询与正文使用同一规则，兼容全角文字、换行和连续空格。 */
export const normalizeQuery = (value: string): string =>
  value.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase()

export const messageText = (message: Message): string => {
  if (message.role === 'user') {
    return [message.content, ...message.files.map((file) => file.name)].join('\n')
  }
  return message.blocks
    .filter((block): block is TextPart => block.type === 'text')
    .map((block) => block.text)
    .join('\n')
}

export const flattenText = (value: string): string =>
  value.normalize('NFKC').replace(/\s+/g, ' ').trim()

const snippetAt = (
  value: string,
  needle: string
): { snippet: SearchSnippet; at: number } | null => {
  if (!needle) {
    return null
  }
  // 没有空格的查询不会因压缩正文空白而凭空命中；未命中时省掉整篇空白替换。
  if (!needle.includes(' ')) {
    const normalized = value.normalize('NFKC')
    const caseFree = needle.toUpperCase() === needle.toLowerCase()
    if ((caseFree ? normalized : normalized.toLowerCase()).indexOf(needle) < 0) {
      return null
    }
  }
  const flat = flattenText(value)
  const at = flat.toLowerCase().indexOf(needle)
  if (at < 0) {
    return null
  }
  const start = Math.max(0, at - RADIUS)
  const end = Math.min(flat.length, at + needle.length + RADIUS)
  return {
    at,
    snippet: {
      before: (start > 0 ? '…' : '') + flat.slice(start, at),
      match: flat.slice(at, at + needle.length),
      after: flat.slice(at + needle.length, end) + (end < flat.length ? '…' : ''),
    },
  }
}

export const makeSnippet = (value: string, query: string): SearchSnippet | null =>
  snippetAt(value, normalizeQuery(query))?.snippet ?? null

const selectedIds = (session: Session): Set<string> | null => {
  if (session.rootMessageId === undefined) {
    return null
  }
  const byId = new Map(session.messages.map((message) => [message.id, message]))
  const ids = new Set<string>()
  let id = session.rootMessageId
  while (id && !ids.has(id)) {
    ids.add(id)
    id = byId.get(id)?.selectedChildId ?? null
  }
  return ids
}

/** 返回该会话的全部消息命中，计数不受跨会话结果上限影响。 */
export const findInSession = (session: Session, query: string): SearchHit[] => {
  const needle = normalizeQuery(query)
  if (!needle) {
    return []
  }
  const visible = selectedIds(session)
  const hits: SearchHit[] = []
  if (normalizeQuery(session.title ?? '').includes(needle)) {
    hits.push({
      sessionId: session.id,
      title: session.title ?? '',
      at: session.updatedAt,
      messageId: null,
      snippet: null,
      count: 0,
      hidden: false,
      needsExpand: false,
      position: -1,
    })
  }
  for (let index = session.messages.length - 1; index >= 0; index--) {
    const message = session.messages[index]
    const body = messageText(message)
    const found = snippetAt(body, needle)
    if (found) {
      hits.push({
        sessionId: session.id,
        title: session.title ?? '',
        at: session.updatedAt,
        messageId: message.id,
        snippet: found.snippet,
        count: 0,
        hidden: visible !== null && !visible.has(message.id),
        needsExpand:
          message.role === 'assistant' && body.length > 30000 && found.at >= LONG_PREVIEW,
        position: index,
      })
    }
  }
  for (const hit of hits) {
    hit.count = hits.length
  }
  return hits
}

/** 从隐藏分支上的消息回溯到根，选择沿途各级版本。 */
export const selectPathToMessage = (session: Session, messageId: string): Session => {
  if (session.rootMessageId === undefined) {
    return session
  }
  const byId = new Map(session.messages.map((message) => [message.id, message]))
  const path: string[] = []
  const seen = new Set<string>()
  let id: string | null | undefined = messageId
  while (id) {
    if (seen.has(id) || !byId.has(id)) {
      return session
    }
    seen.add(id)
    path.push(id)
    id = byId.get(id)?.parentId
  }
  path.reverse()
  if (path.length === 0) {
    return session
  }
  const next = new Map<string, string>()
  for (let index = 0; index < path.length - 1; index++) {
    next.set(path[index], path[index + 1])
  }
  return {
    ...session,
    rootMessageId: path[0],
    messages: session.messages.map((message) =>
      next.has(message.id) ? { ...message, selectedChildId: next.get(message.id) } : message
    ),
  }
}

export const sortHits = (hits: SearchHit[], limit = 40): SearchHit[] =>
  hits
    .sort(
      (a, b) => b.at - a.at || a.sessionId.localeCompare(b.sessionId) || a.position - b.position
    )
    .slice(0, limit)

export const searchAllSessions = (
  sessions: readonly Session[],
  query: string,
  limit = 40
): SearchHit[] => {
  if (!normalizeQuery(query)) {
    return []
  }
  const hits: SearchHit[] = []
  for (const session of sessions) {
    hits.push(...findInSession(session, query))
  }
  return sortHits(hits, limit)
}
