/**
 * 采样参数（温度与 Top P）的合法性、旧键迁移、逐项合并与请求字段。
 *
 * 两项独立：`null` 表示服务端默认（请求里不发该字段），数字表示自定义。
 * 本文件刻意零运行时依赖：测试直跑 TS 源码，剥离类型后残留的 `import` 会解析失败。
 */

export type SamplingSettings = {
  temperature: number | null
  topP: number | null
}

/** 实际写进请求体的字段；两项都自定义时同时出现 */
export type SamplingSnapshot = {
  temperature?: number
  top_p?: number
}

export const DEFAULT_SAMPLING: SamplingSettings = {
  temperature: null,
  topP: null,
}

const TEMPERATURE_MIN = 0
const TEMPERATURE_MAX = 2

const TOP_P_MIN = 0
const TOP_P_MAX = 1

export const isValidTemperature = (value: unknown): value is number =>
  typeof value === 'number' &&
  Number.isFinite(value) &&
  value >= TEMPERATURE_MIN &&
  value <= TEMPERATURE_MAX

export const isValidTopP = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > TOP_P_MIN && value <= TOP_P_MAX

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** null / undefined / 坏值统一回服务端默认；合法数字原样保留 */
const readValue = (value: unknown, valid: (input: unknown) => input is number): number | null =>
  valid(value) ? value : null

/**
 * 新键的归一化：两项独立，坏掉一项不清掉另一项。
 */
export const normalizeSampling = (value: unknown): SamplingSettings => {
  if (!isRecord(value)) {
    return { ...DEFAULT_SAMPLING }
  }
  return {
    temperature: readValue(value.temperature, isValidTemperature),
    topP: readValue(value.topP, isValidTopP),
  }
}

/**
 * 旧键 `chat-demo:sampling` 迁移：旧版只有一个 mode，只能启用它当时指向的那一项。
 * 另一个数字即便合法也不启用；旧键原值不删。
 */
export const migrateLegacySampling = (value: unknown): SamplingSettings => {
  if (!isRecord(value)) {
    return { ...DEFAULT_SAMPLING }
  }
  if (value.mode === 'temperature') {
    return { temperature: readValue(value.temperature, isValidTemperature), topP: null }
  }
  if (value.mode === 'topP') {
    return { temperature: null, topP: readValue(value.topP, isValidTopP) }
  }
  return { ...DEFAULT_SAMPLING }
}

/**
 * 会话覆盖与全局默认逐项合并：
 * 字段为 undefined 表示跟随默认；null 表示显式覆盖成服务端默认。
 */
export const resolveSampling = (
  session: Partial<SamplingSettings> | undefined,
  defaults: SamplingSettings
): SamplingSettings => ({
  temperature:
    session?.temperature !== undefined ? session.temperature : defaults.temperature,
  topP: session?.topP !== undefined ? session.topP : defaults.topP,
})

/** 请求字段：只有自定义项才发；两项都自定义就同时发 */
export const samplingRequestFields = (settings: SamplingSettings): SamplingSnapshot => ({
  ...(settings.temperature !== null ? { temperature: settings.temperature } : {}),
  ...(settings.topP !== null ? { top_p: settings.topP } : {}),
})

/** 两项都自定义时给一行非阻断提示用 */
export const samplingBothCustom = (settings: SamplingSettings): boolean =>
  settings.temperature !== null && settings.topP !== null

/** 目前只有 pro 走普通对话路径，采样参数在它这里才有落点 */
const SAMPLING_MODEL = 'deepseek-v4-pro'

/**
 * 采样参数能不能落进这次请求。三道闸任一不过就不带：
 * 思考开启时采样由服务端自己掌握；扩展模式走另一条服务端路由，采样参数没有落点；
 * 其余模型没有这个字段。
 */
export const samplingApplies = (
  model: string,
  thinking: boolean,
  extendedMode: boolean
): boolean => !thinking && !extendedMode && model === SAMPLING_MODEL
