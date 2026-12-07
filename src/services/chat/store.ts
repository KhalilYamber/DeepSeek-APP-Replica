import { create } from 'zustand'
import { createId } from '../../utils/id.js'
import { ApiError, streamMessage } from '../api/client.js'
import type { MessageParam, MessageStreamEvent } from '../api/types.js'
import {
  extractFileIds,
  getFileErrorCode,
  getUploadErrorInfo,
  isRetryableApiError,
} from '../api/errors.js'
import { cancelUpload, describeUploadError, uploadAttachment, useUploads } from '../attachments.js'
import { describeParseFailed } from '../imageFormat.js'
import { requestBalanceRefresh } from '../balanceRefresh.js'
import { useSettings } from '../settings.js'
import {
  clampEffort,
  continuationEffort,
  effectivePrefs,
  extendedRequestFields,
  supportsExtendedMode,
  supportsReminderRole,
  type EffectivePrefs,
} from '../models/parse.js'
import { findModel } from '../models/store.js'
import type { EffortLevel, EffortMode, SessionPrefs } from '../models/types.js'
import {
  DEFAULT_SAMPLING,
  resolveSampling,
  samplingApplies,
  samplingRequestFields,
} from '../sampling.js'
import { appendBranch, getVisibleMessages, normalizeSession, selectVersion } from './branches.js'
import {
  applyCompaction,
  compactionBlock,
  compactionOnPath,
  planCompaction,
  removeCompaction,
  splitByBudget,
  toSummaryMessages,
  type CompactionPlan,
} from './compaction.js'
import * as db from './db.js'
import {
  clearAllDrafts,
  clearDraft,
  clearSentDraft,
  getDraft,
  prepareDraftMessage,
} from './drafts.js'
import { createLatestReminder } from './latestReminder.js'
import { migrateGroupsIfNeeded } from './migrateGroups.js'
import { selectPathToMessage, type SearchHit } from './search.js'
import {
  applyEvent,
  canContinueReply,
  getContextRounds,
  getReplyText,
  settleReply,
  settleStreamUsage,
  toRequestMessages,
} from './reply.js'
import {
  toSessionSummary,
  type AssistantMessage,
  type FileAttachment,
  type Group,
  type Message,
  type RequestSource,
  type Session,
  type SessionSummary,
  type UserMessage,
} from './types.js'

/**
 * 目标会话当前生效的模型与档位：会话级覆盖 → 新会话草稿 → 设置默认，最后按模型能力夹一次。
 * 每次请求现读，界面上的选择改了立刻生效。
 */
export const sessionPrefsFor = (sessionId: string | null): EffectivePrefs => {
  const session = sessionId === null ? undefined : getSession(sessionId)
  const prefs = session ? session.prefs : get().draftPrefs
  const settings = useSettings.getState()
  const wanted = prefs?.model?.trim() || settings.model
  const base = effectivePrefs(prefs, settings, findModel(wanted))
  return {
    ...base,
    sampling: resolveSampling(prefs?.sampling, settings.sampling),
  }
}

/**
 * 发送前的二次兜底：历史里残留的档位按本次模型再夹一次。
 * 清单里没有这个模型时不改（拿不到能力信息不等于不支持）。
 */
const requestEffort = (effort: EffortLevel | undefined, model: string): EffortMode => {
  if (!effort) {
    return 'off'
  }
  const info = findModel(model)
  return info ? clampEffort(effort, info) : effort
}
/** 所有生成请求统一携带的助手身份说明与输出格式约定 */
const SYSTEM_PROMPT = [
  '该助手为DeepSeek，由深度求索公司创造。',
  '',
  '输出格式约定：',
  '- 数学公式用 KaTeX：行内 $...$，块级 $$...$$。',
  '- 不要用 HTML 标签（如 <span style="...">）模拟颜色、字号或加粗——本客户端会把标签原样显示成源码。',
  '- 需要颜色时用 KaTeX 的 \\textcolor{颜色}{文字}（写在 $...$ 里面）；中文强调优先用 Markdown 的 **加粗**，KaTeX 对中文加粗支持有限。',
].join('\n')
/** 保留最近打开的详情；当前会话、生成中及尚未成功保存的会话不淘汰。 */
const SESSION_CACHE_LIMIT = 5
/** 服务端判定 file_id 失效后，重新补传并重发的最多次数（不含首次请求） */
const FILE_RETRY_LIMIT = 2
/** 退避基数，第 n 次重试等待 2^n 倍；连续失败达到上限就放弃，把原始报错展示出来 */
const FILE_RETRY_BASE_DELAY = 1000

/** 允许自动补标题的请求；手动重命名后取消本轮标题写入，包含主动清空标题的情况。 */
const titleRequests = new Set<AbortController>()

type ChatState = {
  ready: boolean
  initError: boolean
  /** 历史导入或全部删除期间锁定交互，提交成功前仍展示原有记录。 */
  importingHistory: boolean
  /** 仅列表元数据，按 updatedAt 降序；流式消息更新不会改变此数组。 */
  sessions: SessionSummary[]
  /** 会话分组，按 createdAt 升序 */
  groups: Group[]
  sessionCache: Record<string, Session>
  sessionLoadErrors: Record<string, boolean>
  sessionSaveErrors: Record<string, boolean>
  /** null 表示新对话（欢迎页） */
  activeId: string | null
  /** 新对话尚未创建会话时选的模型与档位；发送第一条消息时并入会话并清空 */
  draftPrefs: SessionPrefs
  /** 正在生成回复的会话 */
  streaming: Record<string, AbortController>
  /** 正在生成摘要的会话；期间禁止发送、续写与重新生成 */
  compacting: Record<string, boolean>
  /** 已生成、等待用户确认应用的摘要草稿 */
  compactionDrafts: Record<string, { summary: string; plan: CompactionPlan; model: string }>
  /** 最近一次压缩失败的原因；成功或取消后清空 */
  compactionError: Record<string, string | null>
  searchTarget: { sessionId: string; messageId: string; nonce: number } | null
}

export const useChatStore = create<ChatState>(() => ({
  ready: false,
  initError: false,
  importingHistory: false,
  sessions: [],
  groups: [],
  sessionCache: {},
  sessionLoadErrors: {},
  sessionSaveErrors: {},
  activeId: null,
  draftPrefs: {},
  streaming: {},
  compacting: {},
  compactionDrafts: {},
  compactionError: {},
  searchTarget: null,
}))

const { getState: get, setState: set } = useChatStore

const sortSessions = (sessions: SessionSummary[]) =>
  [...sessions].sort((a, b) => b.updatedAt - a.updatedAt)

const getSession = (id: string) => {
  const cache = get().sessionCache
  return Object.hasOwn(cache, id) ? cache[id] : undefined
}

const getStreamController = (id: string) => {
  const streams = get().streaming
  return Object.hasOwn(streams, id) ? streams[id] : undefined
}

const sameSummary = (a: SessionSummary, b: SessionSummary) =>
  a.title === b.title &&
  a.createdAt === b.createdAt &&
  a.updatedAt === b.updatedAt &&
  (a.groupId ?? null) === (b.groupId ?? null)

const sessionAccess = new Map<string, number>()
const unsavedSessions = new Set<string>()
/** 保存失败时保留原件，重试成功后才释放。 */
const pendingFiles = new Map<string, db.StoredFile[]>()
const deletingSessions = new Set<string>()
const deletionTasks = new Set<Promise<boolean>>()
const streamFlushes = new Map<string, () => void>()
let accessSequence = 0
let historyEpoch = 0
let searchNavigationSequence = 0
let initTask: Promise<void> | undefined
const sessionLoads = new Map<string, { promise: Promise<void> }>()

const touchSession = (id: string) => sessionAccess.set(id, ++accessSequence)

const trimSessionCache = () => {
  const state = get()
  const ids = Object.keys(state.sessionCache)
  if (ids.length <= SESSION_CACHE_LIMIT) {
    return
  }
  const removable = ids
    .filter(
      (id) =>
        id !== state.activeId &&
        !Object.hasOwn(state.streaming, id) &&
        !unsavedSessions.has(id) &&
        !deletingSessions.has(id)
    )
    .sort((a, b) => (sessionAccess.get(a) ?? 0) - (sessionAccess.get(b) ?? 0))
  const evicted = new Set(removable.slice(0, ids.length - SESSION_CACHE_LIMIT))
  for (const id of evicted) {
    sessionAccess.delete(id)
  }
  if (evicted.size > 0) {
    set({
      sessionCache: Object.fromEntries(
        Object.entries(state.sessionCache).filter(([id]) => !evicted.has(id))
      ),
    })
  }
}

const updateSession = (id: string, update: (session: Session) => Session) =>
  set((state) => {
    const previous = Object.hasOwn(state.sessionCache, id) ? state.sessionCache[id] : undefined
    if (!previous) {
      return state
    }
    const session = update(previous)
    if (session === previous) {
      return state
    }
    return {
      sessionCache: { ...state.sessionCache, [id]: session },
      sessions: sameSummary(previous, session)
        ? state.sessions
        : sortSessions(
            state.sessions.map((summary) =>
              summary.id === id ? toSessionSummary(session) : summary
            )
          ),
    }
  })

const updateReply = (sessionId: string, reply: AssistantMessage) =>
  updateSession(sessionId, (session) => ({
    ...session,
    messages: session.messages.map((message) =>
      message.id === reply.id
        ? { ...reply, parentId: message.parentId, selectedChildId: message.selectedChildId }
        : message
    ),
  }))

const persist = (sessionId: string) => {
  const session = getSession(sessionId)
  if (session) {
    unsavedSessions.add(sessionId)
    if (deletingSessions.has(sessionId)) {
      return
    }
    const epoch = historyEpoch
    const files = pendingFiles.get(sessionId)
    void db
      .saveSession(session, files)
      .then(() => {
        if (epoch !== historyEpoch || !getSession(sessionId)) {
          return
        }
        if (pendingFiles.get(sessionId) === files) {
          pendingFiles.delete(sessionId)
        }
        if (getSession(sessionId) === session) {
          unsavedSessions.delete(sessionId)
          set((state) => ({
            sessionSaveErrors: Object.fromEntries(
              Object.entries(state.sessionSaveErrors).filter(([id]) => id !== sessionId)
            ),
          }))
          trimSessionCache()
        }
      })
      .catch((error: unknown) => {
        db.reportStorageError('save session')(error)
        if (epoch === historyEpoch && getSession(sessionId)) {
          set((state) => ({
            sessionSaveErrors: { ...state.sessionSaveErrors, [sessionId]: true },
          }))
        }
      })
  }
}

export const retrySaveSessions = () => {
  if (!get().importingHistory) {
    unsavedSessions.forEach(persist)
  }
}

/** 离开前先合并尚未绘制的增量；隐藏期间浏览器可能暂停动画帧。 */
export const bindChatPersistence = () => {
  const save = () => {
    if (get().importingHistory) {
      return
    }
    for (const [id, flush] of streamFlushes) {
      flush()
      persist(id)
    }
    for (const id of unsavedSessions) {
      if (!streamFlushes.has(id)) {
        persist(id)
      }
    }
  }
  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      save()
    }
  }
  document.addEventListener('visibilitychange', onVisibilityChange)
  window.addEventListener('pagehide', save)
  return () => {
    document.removeEventListener('visibilitychange', onVisibilityChange)
    window.removeEventListener('pagehide', save)
  }
}

/** 按会话的生效选择创建回复：开关对应 thinking + effort，智能搜索控制 deepseek_web_search。 */
const createReply = (prefs: EffectivePrefs): AssistantMessage => {
  const { search } = useSettings.getState()
  // 发送时就把本轮采样固定下来，包括「两项都不发」的空快照；附件准备期间改设置不影响本轮。
  const sampling = samplingApplies(
    prefs.model,
    prefs.effort !== 'off',
    supportsExtendedMode(prefs.model)
  )
    ? samplingRequestFields(prefs.sampling ?? DEFAULT_SAMPLING)
    : {}
  return {
    id: createId(),
    role: 'assistant',
    createdAt: Date.now(),
    model: prefs.model,
    thinking: prefs.effort !== 'off',
    ...(prefs.effort === 'off' ? {} : { effort: prefs.effort }),
    sampling,
    search,
    prefix: true,
    status: 'pending',
    blocks: [],
  }
}

/** 仍在生成中的回复（页面关闭或导出时未结束）按「已停止」处理 */
const settleInterrupted = (session: Session): Session => {
  if (
    !session.messages.some(
      (m) => m.role === 'assistant' && (m.status === 'pending' || m.status === 'streaming')
    )
  ) {
    return session
  }
  return {
    ...session,
    messages: session.messages.map((m) =>
      m.role === 'assistant' && (m.status === 'pending' || m.status === 'streaming')
        ? settleReply(m, 'stopped', session.updatedAt)
        : m
    ),
  }
}

export const initChat = (): Promise<void> => {
  if (get().ready) {
    return Promise.resolve()
  }
  if (initTask) {
    return initTask
  }
  const epoch = historyEpoch
  set({ initError: false })
  initTask = (async () => {
    try {
      // 12 → 13 的分组搬迁先跑完：否则列表读到的是还没改名的 groupId，分组全显示成未分类
      await migrateGroupsIfNeeded()
      const [summaries, groups] = await Promise.all([db.loadSessionSummaries(), db.loadGroups()])
      if (epoch === historyEpoch) {
        set({ ready: true, sessions: sortSessions(summaries), groups })
      }
    } catch (error) {
      if (epoch === historyEpoch) {
        set({ initError: true })
        db.reportStorageError('read local sessions')(error)
      }
    } finally {
      if (epoch === historyEpoch) {
        initTask = undefined
      }
    }
  })()
  return initTask
}

/** 同一会话合并并发读取；切换只改变 activeId，旧请求不会把界面切回去。 */
const ensureSessionLoaded = (id: string): Promise<void> => {
  if (getSession(id)) {
    return Promise.resolve()
  }
  const pending = sessionLoads.get(id)
  if (pending) {
    return pending.promise
  }
  const epoch = historyEpoch
  set((state) => ({ sessionLoadErrors: { ...state.sessionLoadErrors, [id]: false } }))
  const load = { promise: Promise.resolve() }
  sessionLoads.set(id, load)
  load.promise = (async () => {
    try {
      const stored = await db.loadSession(id)
      if (epoch !== historyEpoch || sessionLoads.get(id) !== load) {
        return
      }
      const summary = get().sessions.find((session) => session.id === id)
      if (!summary) {
        return
      }
      if (!stored) {
        throw new Error(`Session ${id} is missing from local storage`)
      }
      const settled = settleInterrupted(normalizeSession(stored))
      // 读取期间可能已在列表重命名，保留最新元数据，不能让旧读取覆盖它。
      const session = sameSummary(settled, summary) ? settled : { ...settled, ...summary }
      touchSession(id)
      set((state) => ({ sessionCache: { ...state.sessionCache, [id]: session } }))
      if (session !== stored) {
        persist(id)
      }
      trimSessionCache()
    } catch (error) {
      if (epoch === historyEpoch && sessionLoads.get(id) === load) {
        set((state) => ({ sessionLoadErrors: { ...state.sessionLoadErrors, [id]: true } }))
        db.reportStorageError('read session')(error)
      }
    } finally {
      if (sessionLoads.get(id) === load) {
        sessionLoads.delete(id)
      }
    }
  })()
  return load.promise
}

/** 等所有回复的收尾（落盘）完成 */
const waitForIdle = (sessionId?: string) =>
  new Promise<void>((resolve) => {
    const isIdle = (state: ChatState) =>
      sessionId === undefined
        ? Object.keys(state.streaming).length === 0
        : !Object.hasOwn(state.streaming, sessionId)
    if (isIdle(get())) {
      resolve()
      return
    }
    const unsubscribe = useChatStore.subscribe((state) => {
      if (isIdle(state)) {
        unsubscribe()
        resolve()
      }
    })
  })

/**
 * 替换历史对话：先写入暂存，成功后按模式写入正式记录；写入为空即删除全部会话与附件。
 * 合并模式保留现有会话，覆盖模式清空现有会话。
 * 期间停止生成并禁止修改会话；失败时清除暂存，保留原有记录。
 */
export const replaceHistory = async <T>(
  write: () => Promise<T>,
  mode: db.CommitMode = 'replace'
): Promise<{ written: T; imported: number; skipped: number }> => {
  if (get().importingHistory) {
    throw new Error('History replacement is already in progress')
  }
  set({ importingHistory: true })
  try {
    for (const controller of Object.values(get().streaming)) {
      controller.abort()
    }
    // 已开始的单条删除先同步到内存，避免本次替换失败后列表残留已被删除的记录。
    await Promise.all(deletionTasks)
    historyEpoch += 1
    initTask = undefined
    sessionLoads.clear()
    await waitForIdle()
    await db.clearStaging()
    let written: T
    let summaries: SessionSummary[]
    let skipped: number
    try {
      written = await write()
      const committed = await db.commitStaging(mode)
      summaries = committed.summaries
      skipped = committed.skipped
    } catch (error) {
      await db.clearStaging().catch(db.reportStorageError('clear unfinished history replacement'))
      throw error
    }
    sessionAccess.clear()
    unsavedSessions.clear()
    pendingFiles.clear()
    if (mode === 'replace') {
      clearAllDrafts()
    }
    // 合并模式不动现有会话：列表要从存储重读，已加载的详情与当前会话继续有效。
    const nextSessions =
      mode === 'replace' ? summaries : await db.loadSessionSummaries().catch(() => summaries)
    const activeId = get().activeId
    set({
      ready: true,
      initError: false,
      sessions: sortSessions(nextSessions),
      ...(mode === 'replace'
        ? {
            sessionCache: {},
            sessionLoadErrors: {},
            sessionSaveErrors: {},
            activeId: null,
          }
        : activeId !== null && !nextSessions.some((session) => session.id === activeId)
          ? { activeId: null }
          : {}),
    })
    return { written, imported: summaries.length, skipped }
  } finally {
    set({ importingHistory: false })
    retrySaveSessions()
    const { activeId, ready } = get()
    // 替换失败时恢复被取消的详情读取，原有记录继续可用。
    if (activeId !== null) {
      void ensureSessionLoaded(activeId)
    } else if (!ready) {
      void initChat()
    }
  }
}

/**
 * 新对话要落在哪个分组：只记在这里，等第一条消息真正建出会话时才写进会话。
 * 没发消息就离开的话，不会在分组里留下一个空会话。
 */
let pendingGroupId: string | null = null

export const newChat = (groupId: string | null = null) => {
  if (!get().importingHistory) {
    pendingGroupId = groupId
    // 新对话从不带上一次的会话级选择，回到设置里的默认值
    set({ activeId: null, draftPrefs: {} })
    trimSessionCache()
  }
}

/** 在指定分组里开新对话；未分类传 null */
export const newChatInGroup = (groupId: string | null) => newChat(groupId)

export const selectSession = (id: string) => {
  if (!get().importingHistory && get().sessions.some((session) => session.id === id)) {
    // 切到已有会话，之前选的分组归属与草稿选择就都作废了
    pendingGroupId = null
    touchSession(id)
    set({ activeId: id, draftPrefs: {}, searchTarget: null })
    void ensureSessionLoaded(id)
    trimSessionCache()
  }
}

/** 搜索结果点到隐藏分支时，先恢复路径，再让消息列滚到该消息。 */
export const openSearchHit = async (hit: SearchHit): Promise<void> => {
  const nonce = ++searchNavigationSequence
  selectSession(hit.sessionId)
  if (!hit.messageId) {
    return
  }
  await ensureSessionLoaded(hit.sessionId)
  if (nonce !== searchNavigationSequence || get().activeId !== hit.sessionId) {
    return
  }
  const previous = getSession(hit.sessionId)
  if (!previous) {
    return
  }
  const selected = selectPathToMessage(previous, hit.messageId)
  if (selected !== previous) {
    updateSession(hit.sessionId, () => selected)
    persist(hit.sessionId)
  }
  set({ searchTarget: { sessionId: hit.sessionId, messageId: hit.messageId, nonce } })
}

export const renameSession = (id: string, title: string) => {
  if (get().importingHistory || deletingSessions.has(id)) {
    return
  }
  const controller = getStreamController(id)
  if (controller) {
    titleRequests.delete(controller)
  }
  if (getSession(id)) {
    updateSession(id, (session) => ({ ...session, title }))
    persist(id)
  } else {
    set((state) => ({
      sessions: state.sessions.map((session) =>
        session.id === id ? { ...session, title } : session
      ),
    }))
    void db.renameSession(id, title).catch(db.reportStorageError('rename session'))
  }
}

/**
 * 删除会话；本地原件仅在没有其他会话引用时清理。远端文件不删：导入、编辑、重新生成都会复用同一个附件，
 * 同一服务端文件可能被多个会话引用，不维护引用计数。
 */
export const removeSession = (id: string): Promise<boolean> => {
  const task = removeSessionData(id).finally(() => deletionTasks.delete(task))
  deletionTasks.add(task)
  return task
}

/** 新建分组；同名允许，列表按创建时间升序 */
export const createGroup = (name: string): Group => {
  const group: Group = { id: createId(), name, createdAt: Date.now() }
  set((state) => ({ groups: [...state.groups, group] }))
  void db.saveGroup(group).catch(db.reportStorageError('save group'))
  return group
}

export const renameGroup = (id: string, name: string) => {
  const group = get().groups.find((item) => item.id === id)
  if (!group || group.name === name) {
    return
  }
  const next = { ...group, name }
  set((state) => ({
    groups: state.groups.map((item) => (item.id === id ? next : item)),
  }))
  void db.saveGroup(next).catch(db.reportStorageError('save group'))
}

/** 把会话归到分组；null 表示未分类 */
export const moveSessionToGroup = (id: string, groupId: string | null) => {
  set((state) => {
    // 已打开的会话也同步改缓存：保存时用的是缓存里的对象，不同步会把 groupId 冲回未分类
    const cached = state.sessionCache[id]
    return {
      sessions: state.sessions.map((session) =>
        session.id === id ? { ...session, groupId } : session
      ),
      sessionCache: cached
        ? { ...state.sessionCache, [id]: { ...cached, groupId } }
        : state.sessionCache,
    }
  })
  void db.moveSessionGroup(id, groupId).catch(db.reportStorageError('move session'))
}

/**
 * 改会话级的模型 / 档位覆盖；sessionId 为 null 时先记在草稿上，
 * 等首条消息真正建出会话时并进去。
 */
export const setSessionPrefs = (sessionId: string | null, patch: SessionPrefs) => {
  if (get().importingHistory) {
    return
  }
  if (sessionId === null) {
    set((state) => ({ draftPrefs: { ...state.draftPrefs, ...patch } }))
    return
  }
  if (deletingSessions.has(sessionId) || !getSession(sessionId)) {
    return
  }
  let next: SessionPrefs | undefined
  updateSession(sessionId, (session) => {
    next = { ...session.prefs, ...patch }
    return { ...session, prefs: next }
  })
  if (next) {
    void db.saveSessionPrefs(sessionId, next).catch(db.reportStorageError('save preferences'))
  }
}

/** 恢复默认：清掉会话级覆盖。不碰 updatedAt，列表顺序不动。 */
export const resetSessionPrefs = (sessionId: string | null) => {
  if (get().importingHistory) {
    return
  }
  if (sessionId === null) {
    set({ draftPrefs: {} })
    return
  }
  if (deletingSessions.has(sessionId) || !getSession(sessionId)) {
    return
  }
  updateSession(sessionId, (session) => ({ ...session, prefs: undefined }))
  void db.saveSessionPrefs(sessionId, undefined).catch(db.reportStorageError('save preferences'))
}

/** 删除分组；withSessions 为 true 时连里面的会话一起删 */
export const deleteGroup = async (id: string, withSessions: boolean): Promise<void> => {
  if (withSessions) {
    // 走 removeSession：它会先停流、等收尾、清缓存，避免删完又被收尾保存写回来
    const ids = get()
      .sessions.filter((session) => session.groupId === id)
      .map((session) => session.id)
    for (const sessionId of ids) {
      await removeSession(sessionId)
    }
    await db.deleteGroupRecord(id)
    set((state) => ({ groups: state.groups.filter((item) => item.id !== id) }))
    return
  }

  const affected = get().sessions.filter((session) => session.groupId === id)
  set((state) => {
    // 已打开的会话也要同步缓存，否则之后保存会把失效的 groupId 写回去
    const sessionCache = { ...state.sessionCache }
    for (const [key, session] of Object.entries(sessionCache)) {
      if (session.groupId === id) {
        sessionCache[key] = { ...session, groupId: null }
      }
    }
    return {
      groups: state.groups.filter((item) => item.id !== id),
      sessions: state.sessions.map((session) =>
        session.groupId === id ? { ...session, groupId: null } : session
      ),
      sessionCache,
    }
  })
  for (const session of affected) {
    await db.moveSessionGroup(session.id, null)
  }
  await db.deleteGroupRecord(id)
}

const removeSessionData = async (id: string): Promise<boolean> => {
  if (get().importingHistory || deletingSessions.has(id)) {
    return false
  }
  const epoch = historyEpoch
  deletingSessions.add(id)
  try {
    getStreamController(id)?.abort()
    // 等本会话的流收尾，避免删除之后又被收尾保存写回来。
    await waitForIdle(id)
    if (epoch !== historyEpoch) {
      return false
    }
    await db.deleteSession(id)
    if (epoch !== historyEpoch) {
      return true
    }
    sessionLoads.delete(id)
    sessionAccess.delete(id)
    unsavedSessions.delete(id)
    pendingFiles.delete(id)
    clearDraft(id)
    set((state) => ({
      sessions: state.sessions.filter((session) => session.id !== id),
      sessionCache: Object.fromEntries(
        Object.entries(state.sessionCache).filter(([key]) => key !== id)
      ),
      sessionLoadErrors: Object.fromEntries(
        Object.entries(state.sessionLoadErrors).filter(([key]) => key !== id)
      ),
      sessionSaveErrors: Object.fromEntries(
        Object.entries(state.sessionSaveErrors).filter(([key]) => key !== id)
      ),
      activeId: state.activeId === id ? null : state.activeId,
    }))
    return true
  } catch (error) {
    db.reportStorageError('delete session')(error)
    return false
  } finally {
    deletingSessions.delete(id)
    // 删除失败时保留会话，并保存停止生成后的最新状态。
    if (getSession(id)) {
      if (get().importingHistory) {
        unsavedSessions.add(id)
      } else {
        persist(id)
      }
    }
  }
}

export const stopReply = (sessionId: string) => getStreamController(sessionId)?.abort()

/**
 * 提交指定会话的最新草稿；null 表示新建会话。
 * 同步接收成功才清空草稿，附件原件由会话接管；保存失败仍通过保存入口重试。
 */
export const sendMessage = (targetSessionId: string | null) => {
  if (get().importingHistory || !get().ready) {
    return false
  }
  if (targetSessionId !== null && get().compacting[targetSessionId]) {
    return false
  }
  const prepared = prepareDraftMessage(getDraft(targetSessionId), useUploads.getState().tasks)
  if (!prepared) {
    return false
  }
  const { text, files } = prepared
  const now = Date.now()
  let sessionId = targetSessionId
  if (
    sessionId !== null &&
    (deletingSessions.has(sessionId) || getStreamController(sessionId) || !getSession(sessionId))
  ) {
    return false
  }
  if (sessionId === null) {
    // 欢迎页上先选的模型与档位，要在这一刻并进新会话；清空草稿避免串到下一条新对话
    const draftPrefs = get().draftPrefs
    const prefs = Object.keys(draftPrefs).length > 0 ? draftPrefs : undefined
    const session: Session = {
      id: createId(),
      title: '',
      createdAt: now,
      updatedAt: now,
      messages: [],
      rootMessageId: null,
      groupId: pendingGroupId,
      ...(prefs ? { prefs } : {}),
    }
    pendingGroupId = null
    sessionId = session.id
    touchSession(session.id)
    set((state) => ({
      sessions: [toSessionSummary(session), ...state.sessions],
      sessionCache: { ...state.sessionCache, [session.id]: session },
      activeId: session.id,
      draftPrefs: {},
    }))
  }
  const current = getSession(sessionId)
  if (!current) {
    return false
  }
  const history = getVisibleMessages(current)
  const question: UserMessage = {
    id: createId(),
    role: 'user',
    content: text,
    files: files.map(({ id, serverId, name, size, isImage, mimeType }) => ({
      id,
      serverId,
      name,
      size,
      isImage,
      mimeType,
    })),
    createdAt: now,
  }
  const reply = createReply(sessionPrefsFor(sessionId))
  updateSession(sessionId, (session) => ({
    ...appendBranch(session, history.at(-1)?.id ?? null, [question, reply]),
    updatedAt: now,
  }))
  if (files.length > 0) {
    pendingFiles.set(sessionId, [
      ...(pendingFiles.get(sessionId) ?? []),
      ...files.map(({ id, blob }) => ({ id, blob })),
    ])
  }
  persist(sessionId)
  clearSentDraft(targetSessionId)
  void streamReply(sessionId, reply, { history, question })
  return true
}

/** 重新生成当前路径上的回答：在原问题下新增版本，不覆盖旧回答和后续对话。 */
export const regenerateReply = (sessionId: string, messageId?: string) => {
  if (get().importingHistory || deletingSessions.has(sessionId) || get().compacting[sessionId]) {
    return
  }
  const session = getSession(sessionId)
  if (!session || getStreamController(sessionId)) {
    return
  }
  const path = getVisibleMessages(session)
  const index =
    messageId === undefined ? path.length - 1 : path.findIndex((m) => m.id === messageId)
  const question = path[index - 1]
  if (question?.role !== 'user' || path[index]?.role !== 'assistant') {
    return
  }
  const history = path.slice(0, index - 1)
  const reply = createReply(sessionPrefsFor(sessionId))
  updateSession(sessionId, (s) => ({
    ...appendBranch(s, question.id, [reply]),
    updatedAt: Date.now(),
  }))
  persist(sessionId)
  void streamReply(sessionId, reply, { history, question })
}

/** 编辑提问后新增同父版本，保留原文件；旧问题的所有回答与后续对话仍可切回。 */
export const editMessage = (sessionId: string, messageId: string, content: string): boolean => {
  if (get().importingHistory || deletingSessions.has(sessionId) || get().compacting[sessionId]) {
    return false
  }
  const session = getSession(sessionId)
  if (!session || getStreamController(sessionId)) {
    return false
  }
  const path = getVisibleMessages(session)
  const index = path.findIndex((message) => message.id === messageId)
  const previous = path[index]
  const text = content.trim()
  if (previous?.role !== 'user' || (!text && previous.files.length === 0)) {
    return false
  }
  const question: UserMessage = {
    id: createId(),
    role: 'user',
    content: text,
    files: previous.files,
    createdAt: Date.now(),
  }
  const reply = createReply(sessionPrefsFor(sessionId))
  updateSession(sessionId, (s) => ({
    ...appendBranch(s, path[index - 1]?.id ?? null, [question, reply]),
    updatedAt: Date.now(),
  }))
  persist(sessionId)
  void streamReply(sessionId, reply, { history: path.slice(0, index), question })
  return true
}

export const selectMessageVersion = (sessionId: string, messageId: string) => {
  if (get().importingHistory || deletingSessions.has(sessionId)) {
    return
  }
  if (getStreamController(sessionId)) {
    return
  }
  updateSession(sessionId, (session) => selectVersion(session, messageId))
  persist(sessionId)
}

/** 继续最后一条未完成的回答：保留原消息与开关，仅将新流的内容追加到原块之后。 */
export const continueReply = (sessionId: string, messageId: string) => {
  if (get().importingHistory || deletingSessions.has(sessionId) || get().compacting[sessionId]) {
    return
  }
  const session = getSession(sessionId)
  if (!session || getStreamController(sessionId)) {
    return
  }
  const path = getVisibleMessages(session)
  const question = path.at(-2)
  const previous = path.at(-1)
  if (
    question?.role !== 'user' ||
    previous?.role !== 'assistant' ||
    previous.id !== messageId ||
    !canContinueReply(previous)
  ) {
    return
  }
  const { search } = useSettings.getState()
  const prefs = sessionPrefsFor(sessionId)
  // 旧消息只有 thinking 布尔值时，按「开→高」还原，不能拿会话当前选择覆盖
  const effort = continuationEffort(previous, prefs.effort)
  const reply: AssistantMessage = {
    ...previous,
    model: previous.model ?? prefs.model,
    thinking: effort !== 'off',
    effort: effort === 'off' ? undefined : effort,
    search: previous.search ?? search,
    status: 'pending',
    stopReason: undefined,
    stopDetails: undefined,
    error: undefined,
  }
  updateReply(sessionId, reply)
  updateSession(sessionId, (s) => ({ ...s, updatedAt: Date.now() }))
  persist(sessionId)
  void streamReply(sessionId, reply, { history: path.slice(0, -2), question, prefix: previous })
}

/** 摘要请求的系统提示；只做压缩，不参与普通对话 */
const SUMMARY_SYSTEM =
  '你是一个对话摘要器。把下面这段对话压缩成要点：保留关键事实、决定、数字、待办与未解决问题；不要编造，不要评论，不要保留客套话。只输出摘要正文。'

/** 摘要请求的消息：附件只留占位，assistant 用文本块，避免把 blob 带进去 */
const summaryParams = (pairs: Parameters<typeof toSummaryMessages>[0]): MessageParam[] =>
  pairs.flatMap(([user, reply]) => [
    { role: 'user' as const, content: user.content.trim() || '[附件消息]' },
    { role: 'assistant' as const, content: [{ type: 'text' as const, text: getReplyText(reply) }] },
  ])

const summarizeSegment = async (
  apiKey: string,
  model: string,
  pairs: Parameters<typeof toSummaryMessages>[0],
  signal: AbortSignal
): Promise<string> => {
  let text = ''
  for await (const event of streamMessage(
    apiKey,
    {
      model,
      system: SUMMARY_SYSTEM,
      messages: summaryParams(pairs),
      thinking: { type: 'disabled' },
    },
    signal
  )) {
    if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
      text += event.delta.text
    }
  }
  return text.trim()
}

/** 正在跑的摘要请求；取消或会话删除时中止 */
const compactionControllers = new Map<string, AbortController>()

/**
 * 生成摘要草稿：只处理当前可见路径的旧轮次，保留最近两轮；超长时按字符预算分段摘要。
 * 成功只落草稿，等用户确认后才应用；失败或取消不写会话。
 */
export const compactSession = async (sessionId: string): Promise<void> => {
  if (get().compacting[sessionId] || get().importingHistory) {
    return
  }
  const session = getSession(sessionId)
  if (!session || getStreamController(sessionId)) {
    return
  }
  const apiKey = useSettings.getState().apiKey
  if (!apiKey) {
    set((state) => ({ compactionError: { ...state.compactionError, [sessionId]: 'noKey' } }))
    return
  }
  const plan = planCompaction(getVisibleMessages(session), 2)
  if (!plan) {
    set((state) => ({ compactionError: { ...state.compactionError, [sessionId]: 'notEnough' } }))
    return
  }
  const model = session.prefs?.model ?? useSettings.getState().model
  const info = findModel(model)
  const limit = info?.contextWindow ?? 1_048_576
  const reserved = info?.maxOutputTokens ?? 64_000
  const budget = Math.max(2000, Math.floor((limit - reserved) * 0.5))
  const controller = new AbortController()
  compactionControllers.set(sessionId, controller)
  set((state) => ({
    compacting: { ...state.compacting, [sessionId]: true },
    compactionError: { ...state.compactionError, [sessionId]: null },
  }))
  try {
    const summaries: string[] = []
    for (const segment of splitByBudget(plan.pairs, budget)) {
      const text = await summarizeSegment(apiKey, model, segment, controller.signal)
      if (text) {
        summaries.push(text)
      }
    }
    const summary = summaries.join('\n\n')
    if (!summary) {
      throw new Error('摘要为空')
    }
    set((state) => ({
      compactionDrafts: { ...state.compactionDrafts, [sessionId]: { summary, plan, model } },
    }))
  } catch (error) {
    if (!controller.signal.aborted) {
      set((state) => ({
        compactionError: {
          ...state.compactionError,
          [sessionId]: error instanceof Error ? error.message : String(error),
        },
      }))
    }
  } finally {
    compactionControllers.delete(sessionId)
    set((state) => ({
      compacting: Object.fromEntries(
        Object.entries(state.compacting).filter(([id]) => id !== sessionId)
      ),
    }))
  }
}

export const cancelCompaction = (sessionId: string) => {
  compactionControllers.get(sessionId)?.abort()
}

/** 用户确认后应用摘要：只写检查点，原始消息不动 */
export const applyCompactionDraft = (sessionId: string) => {
  const draft = get().compactionDrafts[sessionId]
  if (!draft) {
    return
  }
  updateSession(sessionId, (session) =>
    applyCompaction(session, {
      id: createId(),
      anchorMessageId: draft.plan.anchorMessageId,
      summary: draft.summary,
      createdAt: Date.now(),
      rounds: draft.plan.rounds,
      model: draft.model,
    })
  )
  persist(sessionId)
  discardCompactionDraft(sessionId)
}

export const discardCompactionDraft = (sessionId: string) => {
  set((state) => ({
    compactionDrafts: Object.fromEntries(
      Object.entries(state.compactionDrafts).filter(([id]) => id !== sessionId)
    ),
  }))
}

/** 撤销压缩：原始消息一直都在，删掉检查点即恢复完整请求历史 */
export const undoCompaction = (sessionId: string) => {
  updateSession(sessionId, removeCompaction)
  persist(sessionId)
}

/** 附件补传失败后重试：保留原回答位置，重新补传并请求 */
export const retryUpload = (sessionId: string, messageId: string) => {
  if (get().importingHistory || deletingSessions.has(sessionId) || get().compacting[sessionId]) {
    return
  }
  const session = getSession(sessionId)
  if (!session || getStreamController(sessionId)) {
    return
  }
  const path = getVisibleMessages(session)
  const index = path.findIndex((message) => message.id === messageId)
  const question = path[index - 1]
  const previous = path[index]
  if (
    question?.role !== 'user' ||
    previous?.role !== 'assistant' ||
    previous.error?.kind !== 'upload'
  ) {
    return
  }
  const reply: AssistantMessage = { ...previous, status: 'pending', error: undefined }
  updateReply(sessionId, reply)
  persist(sessionId)
  void streamReply(sessionId, reply, { history: path.slice(0, index - 1), question })
}

type Request = { history: Message[]; question: UserMessage; prefix?: AssistantMessage }

/** 把补传得到的 serverId 写回会话里所有引用同一附件的消息（编辑、重新生成会共用附件） */
const saveServerIds = (sessionId: string, serverIds: Map<string, string>) => {
  if (serverIds.size === 0) {
    return
  }
  updateSession(sessionId, (session) => ({
    ...session,
    messages: session.messages.map((message) =>
      message.role === 'user' && message.files.some((file) => serverIds.has(file.id))
        ? {
            ...message,
            files: message.files.map((file) =>
              serverIds.has(file.id) ? { ...file, serverId: serverIds.get(file.id) ?? null } : file
            ),
          }
        : message
    ),
  }))
  persist(sessionId)
}

/**
 * 附件的服务端 id：已有直接用；正在上传的等待同一任务；否则读取本地原件补传。
 * 本地也没有原件（导入的文档附件只有元数据）时返回 null，该附件只展示、不进入请求。
 */
const ensureServerId = async (apiKey: string, file: FileAttachment): Promise<string | null> => {
  if (file.serverId) {
    return file.serverId
  }
  const task = useUploads.getState().tasks[file.id]
  if (task?.status === 'done') {
    return task.serverId
  }
  const blob = await db.loadFile(file.id)
  if (!blob) {
    return null
  }
  return uploadAttachment(apiKey, file.id, blob, file.name, file.isImage)
}

/** 用会话里的最新消息替换请求快照：重传前会重置附件的 serverId，快照必须跟着更新 */
const refreshRequest = (sessionId: string, request: Request): Request => {
  const session = getSession(sessionId)
  if (!session) {
    return request
  }
  const byId = new Map(session.messages.map((message) => [message.id, message]))
  const pick = <T extends Message>(message: T): T =>
    (byId.get(message.id) as T | undefined) ?? message
  return {
    history: request.history.map(pick),
    question: pick(request.question),
    prefix: request.prefix,
  }
}

/**
 * 发送前补齐附件的 serverId。
 * - 本轮提问的附件并行补齐，任一失败则整体失败，已成功的照常写回，重试时复用成功结果；
 * - 历史轮次（仅进入上下文的）中没有 serverId 的附件，多为导入的图片：从最新的消息往前逐张补传，
 *   失败静默跳过，该附件不进入本次请求，下次发送时再试。
 */
const prepareFiles = async (sessionId: string, request: Request, signal: AbortSignal) => {
  const epoch = historyEpoch
  // 服务端判定 file_id 失效时会清掉会话里的 serverId，先用最新消息替换请求快照，
  // 否则快照里仍是旧 id，补传会直接复用它。
  request = refreshRequest(sessionId, request)
  const apiKey = useSettings.getState().apiKey ?? ''
  const serverIds = new Map<string, string>()
  // 停止生成立即生效；上传本身不取消（输入框与其他消息可能共用同一任务），完成后照常写回 serverId
  const aborted = new Promise<never>((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })
  })
  const uploads = Promise.allSettled(
    request.question.files.map(async (file) => {
      const serverId = await ensureServerId(apiKey, file)
      if (serverId) {
        serverIds.set(file.id, serverId)
      }
    })
  )
  void uploads.then(() => {
    if (epoch === historyEpoch) {
      saveServerIds(sessionId, serverIds)
    }
  })
  const results = await Promise.race([uploads, aborted])
  const failed = results.find((result) => result.status === 'rejected')
  if (failed) {
    throw failed.reason
  }

  const pending = new Map<string, FileAttachment>()
  // toReversed() 要 Chrome 110+，旧安卓 WebView 上会抛 TypeError，改用复制后反转
  for (const [user] of [...getContextRounds(request.history)].reverse()) {
    for (const file of user.files) {
      if (!file.serverId && !serverIds.has(file.id) && !pending.has(file.id)) {
        pending.set(file.id, file)
      }
    }
  }
  for (const file of pending.values()) {
    signal.throwIfAborted()
    try {
      const serverId = await Promise.race([ensureServerId(apiKey, file), aborted])
      if (serverId) {
        serverIds.set(file.id, serverId)
        saveServerIds(sessionId, new Map([[file.id, serverId]]))
      }
    } catch {
      signal.throwIfAborted()
    }
  }

  // 用补齐后的会话重新取历史与提问，保证请求里都是 serverId
  const session = getSession(sessionId)
  const resolve = <T extends Message>(message: T): T =>
    (session?.messages.find((m) => m.id === message.id) as T | undefined) ?? message
  return {
    history: request.history.map(resolve),
    question: resolve(request.question),
    prefix: request.prefix,
  }
}

/** 本次请求实际会用到的服务端 file_id */
const collectServerFileIds = (request: Request): Set<string> => {
  const ids = new Set<string>()
  const add = (files: FileAttachment[]) => {
    for (const file of files) {
      if (file.serverId) {
        ids.add(file.serverId)
      }
    }
  }
  add(request.question.files)
  for (const [user] of getContextRounds(request.history)) {
    add(user.files)
  }
  return ids
}

/**
 * 服务端判定 file_id 失效时，清掉对应附件的 serverId 并丢弃旧的上传任务，
 * 下一次补齐会重新读取本地原件上传。报错里点名了 file_id 就只重置这些，
 * 没点名（如 invalid file_id）则重置本次请求用到的全部附件。
 */
const reuploadInvalidatedFiles = (sessionId: string, request: Request, error: unknown): boolean => {
  if (!(error instanceof ApiError) || !getFileErrorCode(error)) {
    return false
  }
  const mentioned = extractFileIds(error.message)
  // 重试时原始快照里还是上一轮已被清掉的 serverId，先换成会话里的最新消息
  const targets =
    mentioned.length > 0
      ? new Set(mentioned)
      : collectServerFileIds(refreshRequest(sessionId, request))
  const session = getSession(sessionId)
  if (targets.size === 0 || !session) {
    return false
  }
  const localIds: string[] = []
  const messages = session.messages.map((message) => {
    if (message.role !== 'user') {
      return message
    }
    let changed = false
    const files = message.files.map((file) => {
      if (!file.serverId || !targets.has(file.serverId)) {
        return file
      }
      localIds.push(file.id)
      changed = true
      return { ...file, serverId: null }
    })
    return changed ? { ...message, files } : message
  })
  if (localIds.length === 0) {
    return false
  }
  updateSession(sessionId, (current) => ({ ...current, messages }))
  // 上传任务里可能还留着同一个失效的 serverId，清掉后 ensureServerId 才会重新上传
  localIds.forEach(cancelUpload)
  persist(sessionId)
  return true
}

/** 重传前的退避等待；停止生成时立即返回，由调用方按已停止收尾 */
const waitForRetry = (attempt: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    function onAbort() {
      clearTimeout(timer)
      resolve()
    }
    const timer = setTimeout(
      () => {
        signal.removeEventListener('abort', onAbort)
        resolve()
      },
      FILE_RETRY_BASE_DELAY * 2 ** attempt
    )
    signal.addEventListener('abort', onAbort, { once: true })
  })

/**
 * 这个事件是否带来本轮新的输入计数：message_start / message_delta 的 0 值占位
 * 不能给上一轮的旧用量换来源，只有确实带输入的事件才算这轮写回。
 */
const bringsNewUsage = (event: MessageStreamEvent): boolean => {
  const usage =
    event.type === 'message_start'
      ? event.message.usage
      : event.type === 'message_delta'
        ? event.usage
        : undefined
  return Boolean(
    usage &&
      (usage.input_tokens > 0 ||
        usage.cache_creation_input_tokens > 0 ||
        usage.cache_read_input_tokens > 0)
  )
}

/**
 * 请求并消费流：先补齐附件的 serverId，再发请求；流式增量按动画帧刷新内存，完成、失败或停止后落盘。
 * 补传失败时回复记为 upload 错误，可重试。
 * 服务端判定 file_id 失效时重新补传后重发，退避重试且次数有上限，超过则按原始报错收尾。
 * 实际组装请求时的模型与检查点在本轮拿到用量/报错后写进回复自身，
 * 作为读数归属的可选元数据随会话保存；请求发出前不改旧读数。
 */
const streamReply = async (sessionId: string, initial: AssistantMessage, request: Request) => {
  const controller = new AbortController()
  const model = initial.model ?? sessionPrefsFor(sessionId).model
  if (!getSession(sessionId)?.title && supportsExtendedMode(model)) {
    titleRequests.add(controller)
  }
  set((state) => ({ streaming: { ...state.streaming, [sessionId]: controller } }))
  let reply = initial
  /** 本轮开始前的可靠读数；本轮没收到有效新输入时保留原配对或按未知处理 */
  const priorUsage = { usage: initial.usage, usageSource: initial.usageSource }
  let frame = 0
  const flush = () => {
    cancelAnimationFrame(frame)
    frame = 0
    updateReply(sessionId, reply)
  }
  streamFlushes.set(sessionId, flush)

  try {
    /** 本轮事件里有没有写回新的用量；每次自动重试重新判断 */
    let usageUpdated = false
    /** 本轮实际组装请求时用的模型与检查点；请求发出前保持 undefined */
    let requestSource: RequestSource | undefined
    for (let attempt = 0; ; attempt += 1) {
      /** 附件补齐前出错属于上传失败，请求还没有发出 */
      let preparing = true
      let receivedContent = false
      usageUpdated = false
      requestSource = undefined
      try {
        const prepared = await prepareFiles(sessionId, request, controller.signal)
        preparing = false
        // 附件就绪后获取本轮信息；续写沿用原回答快照，重新生成的快照独立保存。
        const latestReminder = prepared.prefix
          ? prepared.prefix.latestReminder
          : createLatestReminder(useSettings.getState())
        // 二次兜底：历史残留的档位绝不原样发给不支持的模型
        const effort = requestEffort(initial.effort, model)
        // 采样在创建回复时已固定；续写沿用旧快照，空快照也保留。
        const sampling = initial.sampling ?? {}
        reply = { ...initial, latestReminder, effort: effort === 'off' ? undefined : effort, sampling }
        updateReply(sessionId, reply)
        persist(sessionId)
        const session = getSession(sessionId)
        const checkpoint =
          session?.compaction && compactionOnPath(prepared.history, session.compaction)
            ? session.compaction
            : undefined
        const compactThrough = checkpoint?.anchorMessageId
        requestSource = { model, compactionId: checkpoint?.id ?? null }
        const system = checkpoint ? `${SYSTEM_PROMPT}\n\n${compactionBlock(checkpoint)}` : SYSTEM_PROMPT
        const messages = toRequestMessages(
          prepared.history,
          prepared.question,
          prepared.prefix,
          effort !== 'off',
          latestReminder,
          supportsReminderRole(model),
          compactThrough
        )
        const events = streamMessage(
          useSettings.getState().apiKey ?? '',
          {
            model,
            system,
            messages,
            thinking: { type: effort === 'off' ? 'disabled' : 'enabled' },
            ...(effort === 'off' ? {} : { output_config: { effort } }),
            ...sampling,
            ...extendedRequestFields(model, initial.search ?? false, titleRequests.has(controller)),
          },
          controller.signal
        )
        const blockIndexes = new Map<number, number>()
        for await (const event of events) {
          receivedContent ||= event.type === 'content_block_start'
          if (
            event.type === 'message_delta' &&
            (event.delta.stop_reason === 'end_turn' || event.delta.stop_reason === 'max_tokens') &&
            event.delta.title?.trim() &&
            titleRequests.has(controller) &&
            !controller.signal.aborted &&
            !get().importingHistory
          ) {
            const title = event.delta.title.trim()
            updateSession(sessionId, (session) => (session.title ? session : { ...session, title }))
            titleRequests.delete(controller)
          }
          reply = applyEvent(reply, event, Date.now(), blockIndexes)
          usageUpdated ||= bringsNewUsage(event)
          if (document.visibilityState === 'hidden') {
            flush()
          } else {
            frame ||= requestAnimationFrame(flush)
          }
        }
        reply = settleReply(reply, 'done', Date.now())
        break
      } catch (error) {
        if (controller.signal.aborted) {
          reply = settleReply(reply, 'stopped', Date.now())
          break
        }
        if (preparing) {
          reply = settleReply(reply, 'error', Date.now(), {
            kind: 'upload',
            message: '',
            localMessage: describeUploadError(error),
            retryable: isRetryableApiError(error),
          })
          break
        }
        // 附件失效：重新补传后重发。收到过内容块（含丢弃的客户端工具）后不自动重发。
        if (
          attempt < FILE_RETRY_LIMIT &&
          !receivedContent &&
          reuploadInvalidatedFiles(sessionId, request, error)
        ) {
          await waitForRetry(attempt, controller.signal)
          if (controller.signal.aborted) {
            reply = settleReply(reply, 'stopped', Date.now())
            break
          }
          continue
        }
        if (error instanceof ApiError && error.kind === 'interrupted' && reply.stopReason) {
          // 已收到 message_delta 的结束原因，只是缺了结尾的 message_stop
          reply = settleReply(reply, 'done', Date.now())
          break
        }
        if (error instanceof ApiError) {
          // 附件被服务端拒绝解析时换成中文提示，不展示 messages.560.content.47: ... 这类原文；
          // 其余错误仍沿用 localMessage 或原文，行为不变
          const attachmentFailure =
            getUploadErrorInfo(error)?.code === 'parseFailed'
              ? describeParseFailed(error.message)
              : null
          reply = settleReply(reply, 'error', Date.now(), {
            kind: error.kind,
            message: error.message,
            status: error.status,
            localMessage: attachmentFailure ?? error.localMessage,
          })
        } else {
          reply = settleReply(reply, 'error', Date.now(), {
            kind: 'protocol',
            message: error instanceof Error ? error.message : String(error),
          })
        }
        // 请求确实发出后才记录报错来源；上传失败没有发出请求，不认领上下文读数。
        if (requestSource) {
          reply = { ...reply, errorSource: requestSource }
        }
        break
      }
    }
    reply = settleStreamUsage(reply, priorUsage, usageUpdated, requestSource)
  } finally {
    titleRequests.delete(controller)
    streamFlushes.delete(sessionId)
    cancelAnimationFrame(frame)
    updateReply(sessionId, reply)
    set((state) => ({
      streaming: Object.fromEntries(
        Object.entries(state.streaming).filter(([id]) => id !== sessionId)
      ),
    }))
    persist(sessionId)
    // 这轮回答结束，余额可能已经变了：通知状态栏立刻刷新
    requestBalanceRefresh()
  }
}
