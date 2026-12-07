import type { AssistantMessage, RequestSource } from './types.js'

/** 用量与报错分别绑定：一次报错回写不能把更早的用量也标成当前上下文的读数。 */
export type ReplySourceField = 'usageSource' | 'errorSource'

/**
 * 读取旧存档里的可选来源。字段缺失或形状不对都按来源未知处理，
 * 不能让坏字段冒充「确认未压缩」。
 */
export const readRequestSource = (value: unknown): RequestSource | undefined => {
  if (!value || typeof value !== 'object') {
    return undefined
  }
  const { model, compactionId } = value as { model?: unknown; compactionId?: unknown }
  if (typeof model !== 'string' || model.trim() === '') {
    return undefined
  }
  if (compactionId !== null && typeof compactionId !== 'string') {
    return undefined
  }
  return { model, compactionId }
}

/** 读取指定回复上的来源字段；显示元数据只用于读数归属，不进入模型请求。 */
export const replyRequestSource = (
  reply: Pick<AssistantMessage, ReplySourceField> | undefined,
  field: ReplySourceField
): RequestSource | undefined => readRequestSource(reply?.[field])
