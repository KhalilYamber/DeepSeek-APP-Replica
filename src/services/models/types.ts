import type { SamplingSettings } from '../sampling.js'

/** 推理档位：关闭以外的三档，与 output_config.effort 的取值一致 */
export type EffortLevel = 'low' | 'high' | 'max'

/** 界面与设置里存的档位；off 表示不发思考 */
export type EffortMode = 'off' | EffortLevel

/** GET /models 一项的本地形状；接口没给的字段保持缺省，不猜 */
export type ModelInfo = {
  id: string
  name?: string
  contextWindow?: number
  maxOutputTokens?: number
  /** 归一化后的输入模态（image / text / video …）；接口没给时缺省 */
  inputModalities?: string[]
  /** 归一化去重后的支持档位，按 low → high → max 排；没有 effort 时缺省 */
  effortLevels?: EffortLevel[]
  /** 模型默认档；不在支持档位里时缺省 */
  effortDefault?: EffortLevel
  /** 接口原样给的支持档位名，用于在设置里列出「未识别档位」 */
  rawEffortLevels?: string[]
}

/** 会话级覆盖；缺省字段表示跟随设置里的默认值 */
export type SessionPrefs = {
  model?: string
  effort?: EffortMode
  /** 会话级采样覆盖；字段缺省跟随全局默认，null 表示覆盖成服务端默认 */
  sampling?: Partial<SamplingSettings>
}

/** 四档在界面上的固定顺序 */
export const EFFORT_MODES: EffortMode[] = ['off', 'low', 'high', 'max']

/** 拉不到 `/models` 时用的内置清单；档位与默认值取官方文档的形状 */
export const FALLBACK_MODELS: ModelInfo[] = [
  {
    id: 'deepseek-flash',
    name: 'DeepSeek Flash',
    effortLevels: ['low', 'high', 'max'],
    effortDefault: 'high',
  },
  {
    id: 'deepseek-v4-pro',
    name: 'DeepSeek V4 Pro',
    effortLevels: ['low', 'high', 'max'],
    effortDefault: 'high',
  },
]

/** 没有任何选择记录时的默认模型 id，与内置清单第一项一致 */
export const DEFAULT_MODEL = FALLBACK_MODELS[0].id
