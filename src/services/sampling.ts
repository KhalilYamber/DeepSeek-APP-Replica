/**
 * 采样参数（温度与 Top P）的合法性、回落与发送判定。
 *
 * 本文件刻意零运行时依赖：测试直跑 TS 源码，剥离类型后残留的 `import` 会解析失败。
 */

export type SamplingMode = 'default' | 'temperature' | 'topP'

/** 两个参数共用一个模式槽：同一时刻只让一个生效，两个同时给的优先级不直观 */
export type SamplingSettings = {
  mode: SamplingMode
  temperature: number
  topP: number
}

/** 中性值：温度 1 与 Top P 1 都等价于不调，坏数据回落到这里 */
export const DEFAULT_SAMPLING: SamplingSettings = {
  mode: 'default',
  temperature: 1,
  topP: 1,
}

/** 温度是闭区间：0 尽量确定，2 最大发散 */
const TEMPERATURE_MIN = 0
const TEMPERATURE_MAX = 2

/** Top P 是开区间：0 截出的是空集，1 等于不截断 */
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

const isSamplingMode = (value: unknown): value is SamplingMode =>
  value === 'default' || value === 'temperature' || value === 'topP'

/**
 * 存档里的设置逐字段回默认。坏字段彼此独立：温度坏了不动 Top P，
 * 模式坏了不动数值，宁可只丢一半也不要整份设置清零。
 * 入参来自 localStorage 与旧版本存档，类型不可信。
 *
 * 若模式指向的那一项本身是坏值，模式回落成 default：坏存储不能因为
 * 「回默认 1」反而变成一次会发送的合法请求。
 */
export const normalizeSampling = (value: unknown): SamplingSettings => {
  if (!isRecord(value)) {
    return { ...DEFAULT_SAMPLING }
  }
  const temperature = isValidTemperature(value.temperature)
    ? value.temperature
    : DEFAULT_SAMPLING.temperature
  const topP = isValidTopP(value.topP) ? value.topP : DEFAULT_SAMPLING.topP
  const mode = isSamplingMode(value.mode) ? value.mode : DEFAULT_SAMPLING.mode
  const safeMode =
    (mode === 'temperature' && !isValidTemperature(value.temperature)) ||
    (mode === 'topP' && !isValidTopP(value.topP))
      ? 'default'
      : mode
  return { mode: safeMode, temperature, topP }
}

/** 目前只有 pro 走普通对话路径，采样参数在它这里才有落点 */
const SAMPLING_MODEL = 'deepseek-v4-pro'

/**
 * 采样参数能不能落进这次请求。三道闸任一不过就不带：
 * 思考开启时采样由服务端自己掌握；扩展模式（tools / safety_check / title 同来的请求）
 * 走另一条服务端路由，采样参数在那条路上没有落点；其余模型没有这个字段。
 */
export const samplingApplies = (
  model: string,
  thinking: boolean,
  extendedMode: boolean
): boolean => !thinking && !extendedMode && model === SAMPLING_MODEL

/**
 * 真正写进请求体的字段。宁可一个都不发，也不发一个服务端会拒的值：
 * 非法值回空对象，由调用方照常发请求，而不是让整轮对话失败。
 */
export const samplingRequestFields = (
  mode: SamplingMode,
  temperature: number,
  topP: number
): { temperature?: number; top_p?: number } => {
  if (mode === 'temperature') {
    return isValidTemperature(temperature) ? { temperature } : {}
  }
  if (mode === 'topP') {
    return isValidTopP(topP) ? { top_p: topP } : {}
  }
  return {}
}
