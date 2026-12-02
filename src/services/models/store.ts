import { create } from 'zustand'
import { listModels } from '../api/client.js'
import { keyFingerprint } from './parse.js'
import { FALLBACK_MODELS, type ModelInfo } from './types.js'

/** 清单的取用状态：loading 只表示这一次请求在飞，不代表手上没有清单 */
export type ModelsStatus = 'idle' | 'loading' | 'ready' | 'error'

type ModelsState = {
  models: ModelInfo[]
  status: ModelsStatus
  /** 失败时给人看的一句话；成功或还没拉过时为 null */
  error: string | null
  /** 清单的成功拉取时间，判断过期用 */
  fetchedAt: number | null
  /** 手上这份清单是否来自接口（含缓存）；false 表示还是内置的兜底清单 */
  loaded: boolean
  /** 这份清单属于哪把 Key 的指纹；换 Key 后必须重拉，不能拿旧账号的模型去发请求 */
  keyId: string | null
}

const CACHE_KEY = 'chat-demo:model-list'
/** 缓存一天：模型清单与上下文上限不常变，过期后由 ensureModels 去拉一次 */
const CACHE_TTL = 24 * 60 * 60 * 1000

type CachedList = { models: ModelInfo[]; at: number; keyId: string | null }

const isModelInfo = (value: unknown): boolean => {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const id = (value as { id?: unknown }).id
  return typeof id === 'string' && id.trim() !== ''
}

/**
 * 缓存里存的已经是 ModelInfo[]，只做形状校验，不再走接口那一套字段归一化。
 * 任何一项不合形状就把整份当没有：宁可回退内置清单，也不要拿坏数据算出假上限。
 */
const readCache = (): CachedList | null => {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null')
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      return null
    }
    const { at, models, keyId } = raw as { at?: unknown; models?: unknown; keyId?: unknown }
    if (typeof at !== 'number' || !Number.isFinite(at)) {
      return null
    }
    if (!Array.isArray(models) || !models.every(isModelInfo)) {
      return null
    }
    // 早期缓存没有 keyId：当作不属于任何 Key，确保换手时一定会重拉
    return { models: models as ModelInfo[], at, keyId: typeof keyId === 'string' ? keyId : null }
  } catch {
    return null
  }
}

const writeCache = (models: ModelInfo[], at: number, keyId: string): void => {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ at, models, keyId }))
  } catch {
    // 存储不可用时只在内存里用，不影响本次会话
  }
}

const cached = readCache()

export const useModels = create<ModelsState>(() => ({
  // 过期缓存也先拿来用：界面立刻有清单，等刷新回来再换，中途不闪回兜底清单
  models: cached?.models ?? FALLBACK_MODELS,
  status: 'idle',
  error: null,
  fetchedAt: cached?.at ?? null,
  loaded: cached !== null,
  keyId: cached?.keyId ?? null,
}))

/**
 * 拉一次清单。失败只记状态与一句话，不抛：调用方（状态栏）不该因为清单拿不到而断掉。
 * 失败时保留手上已有的清单，让上下文上限继续按旧数据算。
 */
export const refreshModels = async (apiKey: string): Promise<void> => {
  if (useModels.getState().status === 'loading') {
    return
  }
  useModels.setState({ status: 'loading', error: null })
  try {
    const models = await listModels(apiKey)
    if (models.length === 0) {
      throw new Error('接口没有返回可用的模型清单')
    }
    const fetchedAt = Date.now()
    const keyId = keyFingerprint(apiKey)
    writeCache(models, fetchedAt, keyId)
    useModels.setState({ models, status: 'ready', error: null, fetchedAt, loaded: true, keyId })
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause)
    useModels.setState({ status: 'error', error: message || '模型清单拉取失败' })
  }
}

/**
 * 挂载与换 Key 时的入口：同一把 Key 手上有新鲜清单就不打扰接口。
 * 没 Key 时什么都不做，继续用缓存或内置清单。
 */
export const ensureModels = (apiKey: string | null): void => {
  if (!apiKey || useModels.getState().status === 'loading') {
    return
  }
  const { loaded, fetchedAt, keyId } = useModels.getState()
  const fresh = fetchedAt !== null && Date.now() - fetchedAt < CACHE_TTL
  // 缓存只对同一把 Key 有效：换 Key 后即便没过期也要重拉，否则会拿旧账号的模型发请求
  if (loaded && fresh && keyId === keyFingerprint(apiKey)) {
    return
  }
  void refreshModels(apiKey)
}

/**
 * 按 id 找模型；清单里没有这个 id 时返回 undefined，由调用方决定怎么兜底。
 * 给渲染外的一次性查找用：组件里要跟着刷新重算的，请订阅 models 再自己找。
 */
export const findModel = (id: string): ModelInfo | undefined =>
  useModels.getState().models.find((model) => model.id === id)
