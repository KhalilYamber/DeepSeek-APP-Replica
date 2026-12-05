import type { EffortLevel, EffortMode, ModelInfo, SessionPrefs } from './types.js'
import type { CreateMessageRequest } from '../api/types.js'

/** 存的档位是不是四档之一；localStorage 里的旧值用它把关 */
export const isEffortMode = (value: unknown): value is EffortMode =>
  value === 'off' || value === 'low' || value === 'high' || value === 'max'

/** 档位的规范顺序：解析与展示都按它排，接口给什么顺序都不影响 */
const LEVEL_ORDER: EffortLevel[] = ['low', 'high', 'max']

/**
 * 把接口给的档位名归一化成四档之一；认不出的返回 null。
 * 名称可能随接口版本变化，这里只做保守映射，不猜新档位。
 */
export const normalizeLevel = (raw: unknown): EffortMode | null => {
  if (typeof raw !== 'string') {
    return null
  }
  switch (raw.trim().toLowerCase()) {
    case 'none':
    case 'no_think':
    case 'no-think':
    case 'off':
    case 'disabled':
      return 'off'
    case 'minimal':
    case 'low':
      return 'low'
    case 'medium':
    case 'high':
    case 'xhigh':
      return 'high'
    case 'ultra':
    case 'max':
      return 'max'
    default:
      return null
  }
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const positive = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined

const modalities = (value: unknown): string[] | undefined => {
  if (!Array.isArray(value)) {
    return undefined
  }
  const list = value.flatMap((item) => {
    const name = text(item)
    return name ? [name.toLowerCase()] : []
  })
  return list.length > 0 ? [...new Set(list)] : undefined
}

const effortOf = (
  value: unknown
): Pick<ModelInfo, 'effortLevels' | 'effortDefault' | 'rawEffortLevels'> => {
  if (!isObject(value)) {
    return {}
  }
  const raw = Array.isArray(value.supported_levels)
    ? value.supported_levels.flatMap((item) => {
        const name = text(item)
        return name ? [name] : []
      })
    : []
  const levels = [
    ...new Set(
      raw
        .map((name) => normalizeLevel(name))
        .filter((level): level is EffortLevel => level !== null && level !== 'off')
    ),
  ].sort((a, b) => LEVEL_ORDER.indexOf(a) - LEVEL_ORDER.indexOf(b))
  const normalized = normalizeLevel(value.default_level)
  const fallback = normalized && normalized !== 'off' ? normalized : undefined
  return {
    ...(raw.length > 0 ? { rawEffortLevels: raw } : {}),
    ...(levels.length > 0
      ? {
          effortLevels: levels,
          ...(fallback && levels.includes(fallback) ? { effortDefault: fallback } : {}),
        }
      : {}),
  }
}

const parseModel = (value: unknown): ModelInfo | null => {
  if (!isObject(value)) {
    return null
  }
  const id = text(value.id)
  if (!id) {
    return null
  }
  const name = text(value.name)
  const contextWindow = positive(value.context_window)
  const maxOutputTokens = positive(value.max_output_tokens)
  const inputModalities = modalities(value.input_modalities)
  return {
    id,
    ...(name ? { name } : {}),
    ...(contextWindow === undefined ? {} : { contextWindow }),
    ...(maxOutputTokens === undefined ? {} : { maxOutputTokens }),
    ...(inputModalities ? { inputModalities } : {}),
    ...effortOf(value.effort),
  }
}

/** 容错解析 GET /models：结构不对、缺 id、重复 id 的一律跳过，不猜缺失字段 */
export const parseModelsResponse = (json: unknown): ModelInfo[] => {
  if (!isObject(json) || !Array.isArray(json.data)) {
    return []
  }
  const seen = new Set<string>()
  const models: ModelInfo[] = []
  for (const item of json.data) {
    const model = parseModel(item)
    if (!model || seen.has(model.id)) {
      continue
    }
    seen.add(model.id)
    models.push(model)
  }
  return models
}

/** 当前 Messages API 中已确认使用应用扩展字段的模型。未知模型保守地只发普通对话。 */
const EXTENDED_MODE_MODELS = new Set(['deepseek-flash'])

export const supportsExtendedMode = (model: string): boolean => EXTENDED_MODE_MODELS.has(model)

/**
 * `latest_reminder` 是 Chat Engine 的扩展角色，和顶层扩展字段不是同一件事：
 * 前者进 messages，后者是请求参数。当前白名单一致，但拆成两个判据，
 * 将来某个模型只支持其中一项时不会互相牵连。
 */
export const supportsReminderRole = (model: string): boolean => EXTENDED_MODE_MODELS.has(model)

/** 扩展字段必须成组发送；普通对话不带空 tools，也不触发安全审核或自动标题模式。 */
export const extendedRequestFields = (
  model: string,
  search: boolean,
  title: boolean
): Partial<Pick<CreateMessageRequest, 'tools' | 'safety_check' | 'title'>> => {
  if (!supportsExtendedMode(model)) {
    return {}
  }
  const tools: NonNullable<CreateMessageRequest['tools']> = [
    { type: 'deepseek_read_url', name: 'deepseek_read_url' },
  ]
  if (search) {
    tools.push({ type: 'deepseek_web_search', name: 'deepseek_web_search' })
  }
  return {
    tools,
    safety_check: { level: 'high' },
    ...(title ? { title: { enabled: true } } : {}),
  }
}

/** 模型支持的档位；没有 effort 信息时为空数组（界面上只留「关闭」） */
export const pickEffortLevels = (model: ModelInfo | undefined): EffortLevel[] =>
  model?.effortLevels ?? []

/**
 * 把档位夹到模型支持的范围：模型没有 effort 时只能「关闭」；
 * 不认识的档位回落到该模型的默认档，再不行取支持档位里最靠前的一档。
 */
export const clampEffort = (mode: EffortMode, model: ModelInfo | undefined): EffortMode => {
  const levels = pickEffortLevels(model)
  if (levels.length === 0) {
    return 'off'
  }
  if (mode === 'off' || levels.includes(mode)) {
    return mode
  }
  const fallback = model?.effortDefault
  return fallback && levels.includes(fallback) ? fallback : levels[0]
}

import type { SamplingSettings } from '../sampling.js'

/** 设置里的三层次默认值；sessionPrefs 只覆盖它显式写下的字段 */
export type PrefSettings = {
  model: string
  effort: EffortMode
  effortByModel?: Record<string, EffortMode>
  sampling: SamplingSettings
}

export type EffectivePrefs = { model: string; effort: EffortMode; sampling?: SamplingSettings }

/**
 * 会话实际使用的一套选择：会话覆盖 → 该模型记住的档位 → 全局默认 → 模型默认。
 * 模型在清单里时，结果一定落在它支持的范围内；不在清单里就原样保留，交给服务端判定。
 */
export const effectivePrefs = (
  prefs: SessionPrefs | undefined,
  settings: PrefSettings,
  model: ModelInfo | undefined
): EffectivePrefs => {
  const picked = prefs?.model?.trim() || settings.model || model?.id || ''
  const remembered = settings.effortByModel?.[picked]
  const wanted = prefs?.effort ?? remembered ?? settings.effort
  // 清单里没有这个模型时不夹：拿不到能力信息不等于不支持，交给服务端判定
  return { model: picked, effort: model ? clampEffort(wanted, model) : wanted }
}

/** 旧版只有布尔开关：开 → 高，关 → 关闭 */
export const migrateEffort = (thinking: boolean | undefined): EffortMode =>
  thinking ? 'high' : 'off'

/**
 * 续写时用哪一档：原回复记了档位就照旧；只有旧的布尔开关时按迁移口径还原
 * （不能拿会话当前的选择去覆盖它——那会把一条开着思考的旧回复续成关闭）；
 * 两者都没有才是本次选择。
 */
export const continuationEffort = (
  previous: { effort?: EffortLevel; thinking?: boolean },
  current: EffortMode
): EffortMode => {
  if (previous.effort) {
    return previous.effort
  }
  return previous.thinking === undefined ? current : migrateEffort(previous.thinking)
}

/** 切模型时取该模型记住的档位，没有则用全局默认，最后按新模型夹一次 */
export const resolveEffortOnModelSwitch = (
  model: ModelInfo | undefined,
  effortByModel: Record<string, EffortMode> | undefined,
  defaultEffort: EffortMode
): EffortMode => clampEffort((model && effortByModel?.[model.id]) ?? defaultEffort, model)

/**
 * API Key 的短指纹（FNV-1a 32 位）：只用来判断缓存属于哪把 Key。
 * 不可逆，也不必再存一份 Key；换 Key 后清单缓存必须失效，否则会拿旧账号的模型去发请求。
 */
export const keyFingerprint = (key: string): string => {
  let hash = 0x811c9dc5
  for (let index = 0; index < key.length; index += 1) {
    hash ^= key.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(16).padStart(8, '0')
}

/** 胶囊是否显示选中态：只看生效档位，关闭不亮，低 / 高 / 最高都亮 */
export const effortChipActive = (effort: EffortMode): boolean => effort !== 'off'

/** 界面上显示的模型名：有 name 用 name，没有就退回 id；清单里查不到也不能显示成空 */
export const modelLabel = (model: ModelInfo | undefined, id: string): string =>
  model?.name?.trim() || model?.id || id

/** 接口没给输入模态时不拦图片：拿不到信息不等于不支持 */
export const acceptsImages = (model: ModelInfo | undefined): boolean =>
  !model?.inputModalities || model.inputModalities.includes('image')
