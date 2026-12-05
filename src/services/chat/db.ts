import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { findInSession, sortHits, type SearchHit } from './search.js'
import { toSessionSummary, type Group, type Session, type SessionSummary } from './types.js'

/** IndexedDB 存储结构版本；新增或调整存储、索引时递增。 */
const DB_VERSION = 13

/** 文件原件按附件的本地 id 存储，所有引用同一 id 的消息共用一份；用于缩略图、打开查看，以及没有 serverId 时补传。 */
export type StoredFile = {
  id: string
  blob: Blob
}

/** 文件引用留在摘要中，删除会话时通过索引判断原件是否仍被引用。 */
type StoredSessionSummary = SessionSummary & { fileIds: string[] }

interface ChatDB extends DBSchema {
  /** 当前使用的会话，界面读写都在这里 */
  sessions: { key: string; value: Session }
  sessionSummaries: {
    key: string
    value: StoredSessionSummary
    indexes: { fileIds: string }
  }
  /** 当前使用的文件原件 */
  files: { key: string; value: StoredFile }
  /**
   * 历史导入的暂存：导入过程中会话与原件只写入这两个存储，`sessions` / `files` 保持不变；
   * 全部校验通过后在一个事务中替换正式数据并清空暂存，失败时只清空暂存。
   */
  sessionsStaging: { key: string; value: Session }
  filesStaging: { key: string; value: StoredFile }
  /** 会话分组；只加表，不改已有会话，老数据的 groupId 读取时兜底成未分类 */
  groups: { key: string; value: Group }
}

let dbPromise: Promise<IDBPDatabase<ChatDB>> | null = null

const storedSummary = (session: Session): StoredSessionSummary => ({
  ...toSessionSummary(session),
  fileIds: [
    ...new Set(
      session.messages.flatMap((message) =>
        message.role === 'user' ? message.files.map((file) => file.id) : []
      )
    ),
  ],
})

const abortTransaction = (tx: { abort(): void }) => {
  try {
    tx.abort()
  } catch {
    // 事务已因请求失败中止。
  }
}

// 每个操作拿到连接后立即创建事务；IndexedDB 按创建顺序执行范围重叠的事务，读取总能看到之前发起的写入。
const getDB = () =>
  (dbPromise ??= openDB<ChatDB>('chat-demo', DB_VERSION, {
    upgrade(db, _oldVersion, _newVersion, tx) {
      // 初始化当前格式需要的存储与索引，不迁移旧消息。
      for (const name of ['sessions', 'files', 'sessionsStaging', 'filesStaging'] as const) {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name, { keyPath: 'id' })
        }
      }
      // 13：分组表取代 12 版的 folders 表。12 版留下的 folders 由 migrateGroups 搬完再清空，
      // 不在这里删——删除存储只能在版本变更事务里做，且这里抛错会让整个库打不开（见 migrateGroups.ts）
      if (!db.objectStoreNames.contains('groups')) {
        db.createObjectStore('groups', { keyPath: 'id' })
      }
      const summaries = db.objectStoreNames.contains('sessionSummaries')
        ? tx.objectStore('sessionSummaries')
        : db.createObjectStore('sessionSummaries', { keyPath: 'id' })
      if (!summaries.indexNames.contains('fileIds')) {
        summaries.createIndex('fileIds', 'fileIds', { multiEntry: true })
      }
    },
  }).catch((error: unknown) => {
    // 打开失败后允许界面重试，避免一直复用已拒绝的 Promise。
    dbPromise = null
    throw error
  }))

export const loadSessionSummaries = async (): Promise<SessionSummary[]> =>
  (await (await getDB()).getAll('sessionSummaries')).map(toSessionSummary)

export const loadSession = async (id: string): Promise<Session | undefined> =>
  (await getDB()).get('sessions', id)

/**
 * 跨会话搜索历史对话。
 * 用游标逐条读，不 `getAll`——消息全在会话对象里，一次读进内存会白白吃下几十 MB。
 * 代价是要扫完才能给出正确的排序（按最近更新），所以没有中途截断。
 */
let searchQueue: Promise<void> = Promise.resolve()

const scanSessions = async (query: string, limit: number, signal?: AbortSignal): Promise<SearchHit[]> => {
  if (signal?.aborted) {return []}
  const tx = (await getDB()).transaction('sessions', 'readonly')
  const hits: SearchHit[] = []
  for (let cursor = await tx.store.openCursor(); cursor; cursor = await cursor.continue()) {
    if (signal?.aborted) {return []}
    hits.push(...findInSession(cursor.value, query))
  }
  return sortHits(hits, limit)
}

/** 搜索串行执行；输入变化时旧扫描尽快停下，避免五次停顿输入同时扫库。 */
export const searchSessions = (query: string, limit = 40, signal?: AbortSignal): Promise<SearchHit[]> => {
  const task = searchQueue.then(() => scanSessions(query, limit, signal))
  searchQueue = task.then(() => undefined, () => undefined)
  return task
}

export const saveSession = async (session: Session, files: StoredFile[] = []): Promise<void> => {
  const summary = storedSummary(session)
  const tx = (await getDB()).transaction(['sessions', 'sessionSummaries', 'files'], 'readwrite')
  await Promise.all([
    (async () => {
      try {
        for (const file of files) {
          await tx.objectStore('files').put(file)
        }
        await tx.objectStore('sessions').put(session)
        await tx.objectStore('sessionSummaries').put(summary)
      } catch (error) {
        abortTransaction(tx)
        throw error
      }
    })(),
    tx.done,
  ])
}

/** 未打开的会话也可重命名，只读取该会话，原子更新详情和列表。 */
export const renameSession = async (id: string, title: string): Promise<void> => {
  const tx = (await getDB()).transaction(['sessions', 'sessionSummaries'], 'readwrite')
  await Promise.all([
    (async () => {
      try {
        const sessions = tx.objectStore('sessions')
        const session = await sessions.get(id)
        if (session) {
          session.title = title
          await sessions.put(session)
          await tx.objectStore('sessionSummaries').put(storedSummary(session))
        }
      } catch (error) {
        abortTransaction(tx)
        throw error
      }
    })(),
    tx.done,
  ])
}

/** 把会话归到某个分组（null = 未分类），原子更新详情和列表。 */
export const moveSessionGroup = async (id: string, groupId: string | null): Promise<void> => {
  const tx = (await getDB()).transaction(['sessions', 'sessionSummaries'], 'readwrite')
  await Promise.all([
    (async () => {
      try {
        const sessions = tx.objectStore('sessions')
        const session = await sessions.get(id)
        if (session) {
          session.groupId = groupId
          await sessions.put(session)
          await tx.objectStore('sessionSummaries').put(storedSummary(session))
        }
      } catch (error) {
        abortTransaction(tx)
        throw error
      }
    })(),
    tx.done,
  ])
}

/**
 * 只改会话的模型与档位覆盖，原子更新详情与列表。
 * 刻意不碰 updatedAt：改设置不该把会话顶到列表最上面。
 */
export const saveSessionPrefs = async (id: string, prefs: Session['prefs']): Promise<void> => {
  const tx = (await getDB()).transaction(['sessions', 'sessionSummaries'], 'readwrite')
  await Promise.all([
    (async () => {
      try {
        const sessions = tx.objectStore('sessions')
        const session = await sessions.get(id)
        if (session) {
          if (prefs) {
            session.prefs = prefs
          } else {
            delete session.prefs
          }
          await sessions.put(session)
        }
      } catch (error) {
        abortTransaction(tx)
        throw error
      }
    })(),
    tx.done,
  ])
}

/** 删除会话，仅清理已无会话引用的本地原件；远端文件不删。 */
export const deleteSession = async (sessionId: string): Promise<void> => {
  const tx = (await getDB()).transaction(['sessions', 'sessionSummaries', 'files'], 'readwrite')
  await Promise.all([
    (async () => {
      try {
        const summaries = tx.objectStore('sessionSummaries')
        const summary = await summaries.get(sessionId)
        await tx.objectStore('sessions').delete(sessionId)
        await summaries.delete(sessionId)
        for (const id of summary?.fileIds ?? []) {
          if ((await summaries.index('fileIds').count(id)) === 0) {
            await tx.objectStore('files').delete(id)
          }
        }
      } catch (error) {
        abortTransaction(tx)
        throw error
      }
    })(),
    tx.done,
  ])
}

/** 读取全部分组，按创建时间升序 */
export const loadGroups = async (): Promise<Group[]> => {
  const groups = await (await getDB()).getAll('groups')
  return groups.sort((a, b) => a.createdAt - b.createdAt)
}

/** 新建或重命名分组（按 id 覆盖） */
export const saveGroup = async (group: Group): Promise<void> => {
  const db = await getDB()
  await db.put('groups', group)
}

/** 只删分组记录；里面的会话由调用方处理（移回未分类或一起删） */
export const deleteGroupRecord = async (id: string): Promise<void> => {
  const db = await getDB()
  await db.delete('groups', id)
}

/**
 * 迁移用的连接：12 版遗留的 folders 表不在 ChatDB 里，迁移代码按无类型结构访问它。
 * 复用同一个连接，是为了让 12 → 13 的结构升级只由 upgrade 做一次；类型要显式退回去——
 * 带 ChatDB 的句柄只认得自己声明过的表，表达不了「按名字访问一张已摘掉的表」。
 */
export const openMigrationDB = async (): Promise<IDBPDatabase<unknown>> =>
  (await getDB()) as unknown as IDBPDatabase<unknown>

const putFiles = async (store: 'files' | 'filesStaging', files: StoredFile[]) => {  const tx = (await getDB()).transaction(store, 'readwrite')
  await Promise.all([...files.map((file) => tx.store.put(file)), tx.done])
}

export const saveFiles = (files: StoredFile[]): Promise<void> => putFiles('files', files)

export const loadFile = async (id: string): Promise<Blob | undefined> =>
  (await (await getDB()).get('files', id))?.blob

/** 清空导入暂存：开始导入前清除上次中断（如关闭页面）遗留的数据，导入失败后清除本次写入。 */
export const clearStaging = async (): Promise<void> => {
  const tx = (await getDB()).transaction(['sessionsStaging', 'filesStaging'], 'readwrite')
  await Promise.all([
    tx.objectStore('sessionsStaging').clear(),
    tx.objectStore('filesStaging').clear(),
    tx.done,
  ])
}

export const addStagingSession = async (session: Session): Promise<void> => {
  await (await getDB()).add('sessionsStaging', session)
}

export const saveStagingFiles = (files: StoredFile[]): Promise<void> =>
  putFiles('filesStaging', files)

/** 图片位于会话 JSON 之后；全部读完后回填具体 MIME，保留归档给出的 isImage 标识。 */
export const updateStagingFileTypes = async (types: ReadonlyMap<string, string>): Promise<void> => {
  const tx = (await getDB()).transaction('sessionsStaging', 'readwrite')
  await Promise.all([
    (async () => {
      for (let cursor = await tx.store.openCursor(); cursor; cursor = await cursor.continue()) {
        const session = cursor.value
        let changed = false
        for (const message of session.messages) {
          if (message.role !== 'user') {
            continue
          }
          for (const file of message.files) {
            const type = types.get(file.id) ?? ''
            if (file.mimeType !== type) {
              file.mimeType = type
              changed = true
            }
          }
        }
        if (changed) {
          await cursor.update(session)
        }
      }
    })(),
    tx.done,
  ])
}

/** 暂存写入正式数据的方式：合并保留现有会话，替换清空现有会话。 */
export type CommitMode = 'merge' | 'replace'

export type CommitResult = {
  /** 本次真正写入的会话摘要 */
  summaries: SessionSummary[]
  /** 合并模式下因会话 ID 已存在而跳过的条数 */
  skipped: number
}

/**
 * 导入完成后把暂存写入正式数据，并清空暂存。
 * 逐条游标复制，同一时间只读取一条记录；事务失败时整体回滚，正式数据不变。
 *
 * 合并模式下不再清空正式存储：会话 ID 已存在视为同一份对话，跳过而不是覆盖，
 * 避免重复导入同一份归档时把本地版本改写成归档里的旧版本。附件仍按 ID 覆盖写入
 * （内容相同，重复写入不产生副本）。
 */
export const commitStaging = async (mode: CommitMode = 'replace'): Promise<CommitResult> => {
  const summaries: SessionSummary[] = []
  let skipped = 0
  const tx = (await getDB()).transaction(
    ['sessions', 'sessionSummaries', 'files', 'sessionsStaging', 'filesStaging'],
    'readwrite'
  )
  const move = async (from: 'sessionsStaging' | 'filesStaging', to: 'sessions' | 'files') => {
    try {
      const target = tx.objectStore(to)
      if (mode === 'replace') {
        await target.clear()
        if (to === 'sessions') {
          await tx.objectStore('sessionSummaries').clear()
        }
      }
      for (
        let cursor = await tx.objectStore(from).openCursor();
        cursor;
        cursor = await cursor.continue()
      ) {
        const value = cursor.value
        if (mode === 'merge' && to === 'sessions' && (await target.getKey(value.id)) !== undefined) {
          skipped += 1
          continue
        }
        await target.put(value)
        if (to === 'sessions') {
          const summary = storedSummary(value as Session)
          await tx.objectStore('sessionSummaries').put(summary)
          summaries.push(toSessionSummary(summary))
        }
      }
      await tx.objectStore(from).clear()
    } catch (error) {
      // 同步抛出的错误不会让事务自动回滚，需显式中止，避免只提交清空和部分移入。
      abortTransaction(tx)
      throw error
    }
  }
  await Promise.all([move('sessionsStaging', 'sessions'), move('filesStaging', 'files'), tx.done])
  // 直接返回本次提交的列表，调用方无需在替换成功后再发起可能失败的读取。
  return { summaries, skipped }
}

/** 本地存储失败不打断对话，只在控制台留痕 */
export const reportStorageError = (action: string) => (error: unknown) => {
  // eslint-disable-next-line no-console
  console.error(`[storage] ${action} failed`, error)
}
