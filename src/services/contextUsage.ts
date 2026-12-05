import type { MessageUsage } from './api/types.js'
import type { AssistantMessage, Compaction, Message } from './chat/types.js'

/**
 * 两段用量合并：`input_tokens` 在 message_start 里给，`output_tokens` 在 message_delta 里给。
 * 后到的那段用 0 占位时不能把先到的值冲掉，否则长对话的上下文会算成 0。
 */
export const mergeUsage = (
  prev: MessageUsage | undefined,
  next: MessageUsage | undefined
): MessageUsage | undefined => {
  if (!next) {
    return prev
  }
  if (!prev) {
    return next
  }
  return {
    input_tokens: next.input_tokens || prev.input_tokens,
    cache_creation_input_tokens: next.cache_creation_input_tokens || prev.cache_creation_input_tokens,
    cache_read_input_tokens: next.cache_read_input_tokens || prev.cache_read_input_tokens,
    output_tokens: next.output_tokens || prev.output_tokens,
    server_tool_use: next.server_tool_use ?? prev.server_tool_use,
  }
}

/** 这一轮实际送进模型的上下文 = 输入（含缓存读写）+ 本轮输出 */
export const usedTokens = (usage: MessageUsage): number =>
  usage.input_tokens +
  usage.cache_creation_input_tokens +
  usage.cache_read_input_tokens +
  usage.output_tokens

/** 下一请求的输入预算 = 窗口减去预留输出；缺任何一项就不能给出百分比。 */
export const percentOf = (
  used: number,
  limit: number | null | undefined,
  reserved: number | null | undefined
): number | null => {
  if (!limit || !reserved || limit <= reserved || used < 0) {
    return null
  }
  return Math.min(100, Math.round((used / (limit - reserved)) * 100))
}

export const formatTokens = (tokens: number): string => {
  if (tokens >= 1000000) {
    return `${(tokens / 1000000).toFixed(1)}M`
  }
  if (tokens >= 1000) {
    return `${(tokens / 1000).toFixed(1)}K`
  }
  return String(tokens)
}

/** 调用方传当前可见路径；隐藏分支的 usage 不参与读数。 */
export const latestUsageReply = (messages: readonly Message[]): AssistantMessage | undefined => {
  for (let index = messages.length - 1; index >= 0; index--) {
    const message = messages[index]
    if (message.role === 'assistant' && message.usage) {
      return message
    }
  }
  return undefined
}

/** 续写沿用旧回复模型；普通新消息按当前选择。 */
export const budgetModelId = (
  selected: string,
  reply: Pick<AssistantMessage, 'status' | 'prefix' | 'model'> | undefined
): string =>
  reply?.status === 'stopped' && reply.prefix && reply.model ? reply.model : selected

/**
 * 压缩后还没有新的回答用量时，圆环上的百分比属于压缩前的历史。
 * 用最后一条带用量的回复与检查点的创建时间比较，判定读数是否已过期。
 */
export const usageStaleAfterCompaction = (
  reply: Pick<AssistantMessage, 'createdAt'> | undefined,
  compaction: Pick<Compaction, 'createdAt'> | undefined
): boolean => Boolean(reply && compaction && reply.createdAt < compaction.createdAt)
