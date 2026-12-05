import { create } from 'zustand'
import type { TtsVoice } from './api/speech.js'
import type { ChatModel } from './api/types.js'
import { normalizeLocation, type UserLocation } from './location.js'
import { isEffortMode, migrateEffort } from './models/parse.js'
import { DEFAULT_MODEL, type EffortMode } from './models/types.js'
import {
  DEFAULT_SAMPLING,
  migrateLegacySampling,
  normalizeSampling,
  type SamplingSettings,
} from './sampling.js'

export type Locale = 'zh-CN' | 'en-US'

/** 主题偏好；默认跟随系统 */
export type ThemePreference = 'light' | 'dark' | 'system'

/** 思考结束后默认怎么显示；默认收起 */
export type ThinkingEnd = 'collapse' | 'expand'

/**
 * 本机设置，存 localStorage：API Key、默认模型、默认思考深度、各模型记住的档位、
 * 语言、主题、位置、朗读音色、智能搜索开关、侧边栏收起状态、思考结束后的默认态。
 * 会话级的覆盖存在会话上，不在这里。
 */
type Settings = {
  apiKey: string | null
  /** 新会话默认用的模型 id */
  model: ChatModel
  /** 新会话默认的思考档位；effort 是单一事实来源 */
  effort: EffortMode
  /** 每个模型各自记住的档位，切模型时恢复 */
  effortByModel: Record<string, EffortMode>
  /** 由 effort 派生的旧字段，留着给仍读布尔值的调用方 */
  thinking: boolean
  locale: Locale
  themePreference: ThemePreference
  location: UserLocation | null
  ttsVoice: TtsVoice
  search: boolean
  siderCollapsed: boolean
  thinkingEnd: ThinkingEnd
  /** 采样参数：默认 / 温度 / Top P 三选一 */
  sampling: SamplingSettings
}

const KEYS = {
  apiKey: 'chat-demo:api-key',
  model: 'chat-demo:model',
  effort: 'chat-demo:effort',
  effortByModel: 'chat-demo:effort-by-model',
  /** 旧版的布尔开关，只用于迁移 */
  thinking: 'chat-demo:thinking',
  locale: 'chat-demo:locale',
  location: 'chat-demo:location',
  themePreference: 'chat-demo:theme-preference',
  ttsVoice: 'chat-demo:tts-voice',
  search: 'chat-demo:search',
  siderCollapsed: 'chat-demo:sider-collapsed',
  thinkingEnd: 'chat-demo:thinking-end',
  sampling: 'chat-demo:sampling',
  samplingV2: 'chat-demo:sampling-v2',
} as const

const read = (key: string) => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

const write = (key: string, value: string | null) => {
  try {
    if (value === null) {
      localStorage.removeItem(key)
    } else {
      localStorage.setItem(key, value)
    }
  } catch {
    // 存储不可用时只在内存中生效
  }
}

/** 位置选择模式跟随浏览器语言，与应用内选择的界面语言无关。 */
export const isChineseBrowser = (): boolean =>
  (typeof navigator === 'undefined' ? 'zh' : navigator.language).toLowerCase().startsWith('zh')

const initialLocale = (): Locale => {
  const saved = read(KEYS.locale)
  if (saved === 'zh-CN' || saved === 'en-US') {
    return saved
  }
  return isChineseBrowser() ? 'zh-CN' : 'en-US'
}

const initialLocation = (): UserLocation | null => {
  try {
    const location = normalizeLocation(JSON.parse(read(KEYS.location) ?? 'null'))
    if (!location) {
      return null
    }
    return isChineseBrowser()
      ? location.region === 'CN' && location.province
        ? location
        : null
      : { region: location.region }
  } catch {
    return null
  }
}

/** 未保存过时跟随系统 */
const initialThemePreference = (): ThemePreference => {
  const saved = read(KEYS.themePreference)
  return saved === 'light' || saved === 'dark' ? saved : 'system'
}

/** 未保存过时使用服务端默认音色 stella（海星） */
const initialTtsVoice = (): TtsVoice => (read(KEYS.ttsVoice) === 'tide' ? 'tide' : 'stella')

/** 模型清单现在来自接口，存下的 id 原样沿用；空值才回到内置默认 */
const initialModel = (): ChatModel => read(KEYS.model)?.trim() || DEFAULT_MODEL

/** 新键优先；没有新键时把旧的布尔开关迁过来（开 → 高，关 → 关闭） */
const initialEffort = (): EffortMode => {
  const saved = read(KEYS.effort)
  if (isEffortMode(saved)) {
    return saved
  }
  return migrateEffort(read(KEYS.thinking) === 'true')
}

const initialEffortByModel = (): Record<string, EffortMode> => {
  try {
    const raw: unknown = JSON.parse(read(KEYS.effortByModel) ?? 'null')
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      return {}
    }
    const result: Record<string, EffortMode> = {}
    for (const [model, effort] of Object.entries(raw)) {
      if (model.trim() && isEffortMode(effort)) {
        result[model] = effort
      }
    }
    return result
  } catch {
    return {}
  }
}

/**
 * 采样参数：新键优先；没有新键时从旧键迁移。
 * 旧键只有单一 mode，迁移时只启用它当时指向的那一项；旧键原值保留不删。
 */
const initialSampling = (): SamplingSettings => {
  try {
    const current = read(KEYS.samplingV2)
    if (current !== null) {
      const normalized = normalizeSampling(JSON.parse(current))
      write(KEYS.samplingV2, JSON.stringify(normalized))
      return normalized
    }
    const legacy = read(KEYS.sampling)
    const migrated =
      legacy === null ? { ...DEFAULT_SAMPLING } : migrateLegacySampling(JSON.parse(legacy))
    write(KEYS.samplingV2, JSON.stringify(migrated))
    return migrated
  } catch {
    return { ...DEFAULT_SAMPLING }
  }
}

/** 启动时先把迁移结果落盘，旧键再留一版方便回滚 */
const initialEffortValue = initialEffort()
write(KEYS.effort, initialEffortValue)

export const useSettings = create<Settings>(() => ({
  apiKey: read(KEYS.apiKey),
  model: initialModel(),
  effort: initialEffortValue,
  effortByModel: initialEffortByModel(),
  thinking: initialEffortValue !== 'off',
  locale: initialLocale(),
  location: initialLocation(),
  themePreference: initialThemePreference(),
  ttsVoice: initialTtsVoice(),
  search: read(KEYS.search) === 'true',
  siderCollapsed: read(KEYS.siderCollapsed) === 'true',
  thinkingEnd: read(KEYS.thinkingEnd) === 'expand' ? 'expand' : 'collapse',
  sampling: initialSampling(),
}))

export const setLocale = (locale: Locale) => {
  write(KEYS.locale, locale)
  useSettings.setState({ locale })
}

export const setLocation = (value: UserLocation | null) => {
  const location = normalizeLocation(value)
  write(KEYS.location, location ? JSON.stringify(location) : null)
  useSettings.setState({ location })
}

export const setThemePreference = (themePreference: ThemePreference) => {
  write(KEYS.themePreference, themePreference)
  useSettings.setState({ themePreference })
}

export const setTtsVoice = (ttsVoice: TtsVoice) => {
  write(KEYS.ttsVoice, ttsVoice)
  useSettings.setState({ ttsVoice })
}

export const setApiKey = (apiKey: string | null) => {
  write(KEYS.apiKey, apiKey)
  useSettings.setState({ apiKey })
}

/** 默认模型：只影响新会话与没写模型的历史会话 */
export const setModel = (model: ChatModel) => {
  write(KEYS.model, model)
  useSettings.setState({ model })
}

/** 默认思考深度：同样只影响新会话 */
export const setEffort = (effort: EffortMode) => {
  write(KEYS.effort, effort)
  useSettings.setState({ effort, thinking: effort !== 'off' })
}

/** 记住某个模型上次用的档位，切回该模型时恢复 */
export const setModelEffort = (model: string, effort: EffortMode) => {
  const effortByModel = { ...useSettings.getState().effortByModel, [model]: effort }
  write(KEYS.effortByModel, JSON.stringify(effortByModel))
  useSettings.setState({ effortByModel })
}

export const setThinkingEnd = (thinkingEnd: ThinkingEnd) => {
  write(KEYS.thinkingEnd, thinkingEnd)
  useSettings.setState({ thinkingEnd })
}

export const setSearch = (search: boolean) => {
  write(KEYS.search, String(search))
  useSettings.setState({ search })
}

export const setSiderCollapsed = (siderCollapsed: boolean) => {
  write(KEYS.siderCollapsed, String(siderCollapsed))
  useSettings.setState({ siderCollapsed })
}

export const setSampling = (sampling: SamplingSettings) => {
  write(KEYS.samplingV2, JSON.stringify(sampling))
  useSettings.setState({ sampling })
}
