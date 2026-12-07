import type { MessageUsage } from './api/types.js'
import type {
  AssistantMessage,
  CompactionRef,
  Message,
  RequestSource,
} from './chat/types.js'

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

/**
 * 当前模型的真实上下文窗口。接口没给、缓存里坏掉或不是正数时都按未知处理，
 * 不拿输出预留、内置清单或四舍五入后的近似值顶替。
 */
export const contextWindowLimit = (value: number | null | undefined): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null

/**
 * 占整个上下文窗口的原始百分比，不扣输出预留也不夹到 100：
 * 只有恰好用满才是 100%；超额要保留原始值，近满则交给 formatPercent 防止提前显示 100%。
 */
export const percentOf = (
  used: number | null | undefined,
  limit: number | null | undefined
): number | null => {
  if (
    typeof used !== 'number' ||
    !Number.isFinite(used) ||
    used < 0 ||
    typeof limit !== 'number' ||
    !Number.isFinite(limit) ||
    limit <= 0
  ) {
    return null
  }
  return (used / limit) * 100
}

/**
 * 百分比文案：默认取整；四舍五入会跨过 100 时多给一位小数，
 * 让 99.6% 不显示成 100%，让 100.07% 不显示成 100%。
 */
export const formatPercent = (percent: number): string => {
  if (!Number.isFinite(percent)) {
    return '--'
  }
  if (percent > 0 && percent < 100 && Math.round(percent) >= 100) {
    return `${(Math.floor(percent * 10) / 10).toFixed(1)}%`
  }
  if (percent > 100 && Math.round(percent) <= 100) {
    return `${(Math.ceil(percent * 10) / 10).toFixed(1)}%`
  }
  return `${Math.round(percent)}%`
}

const trimFraction = (value: number, digits: number): string => {
  const fixed = value.toFixed(digits)
  return fixed.includes('.') ? fixed.replace(/0+$/, '').replace(/\.$/, '') : fixed
}

/**
 * token 文案：K 保留一位、M 保留两位并去掉末尾的 0。
 * 1,048,576 显示 1.05M 而不是 1.0M，整 1,000,000 显示 1M，避免和百分比读起来对不上。
 */
export const formatTokens = (tokens: number): string => {
  if (!Number.isFinite(tokens)) {
    return '--'
  }
  if (tokens >= 1_000_000) {
    return `${trimFraction(tokens / 1_000_000, 2)}M`
  }
  if (tokens >= 1000) {
    const thousands = tokens / 1000
    const rounded = trimFraction(thousands, 1)
    // 999,999 不能显示成 1000K：保留 999.9K，才和 99.9% 对得上
    const text =
      Number(rounded) >= 1000 ? trimFraction(Math.floor(thousands * 10) / 10, 1) : rounded
    return `${text}K`
  }
  return String(tokens)
}

/**
 * 当前分支上最后一条可用的用量：报错回复没有产生用量时向前退回到上一轮有效回复。
 * 正在等待或接收的回复可能沿用上一轮来源，而 usage 已被新事件改写，
 * 这时不能拿旧来源给新增用量背书，直接按未知处理。
 */
export const latestUsageReply = (messages: readonly Message[]): AssistantMessage | undefined => {
  for (let index = messages.length - 1; index >= 0; index--) {
    const message = messages[index]
    if (message.role !== 'assistant') {
      continue
    }
    if (message.status === 'pending' || message.status === 'streaming') {
      return undefined
    }
    if (message.usage) {
      return message
    }
  }
  return undefined
}

/**
 * 用量属于发送时记录的模型：切到别的模型后，旧回复的用量不能除以新模型的窗口；
 * 没有记录模型的导入历史也无法核实归属，按未知处理。空 id 不参与匹配。
 */
export const usageReplyForModel = (
  reply: AssistantMessage | undefined,
  modelId: string | null | undefined,
  source?: RequestSource
): AssistantMessage | undefined => {
  if (!reply || !modelId) {
    return undefined
  }
  const replyModel = source ? source.model : reply.model
  return replyModel && replyModel === modelId ? reply : undefined
}

/**
 * 读数相对当前可见上下文的状态。
 * current：来源记录（或旧数据的时间关系）能证明同口径；
 * stale：能证明来自已撤掉/已更换的压缩上下文；
 * unknown：旧存档没有来源字段，无法证明它是不是在已撤销的压缩下测得的。
 */
export type ReadingContext = 'current' | 'stale' | 'unknown'

/**
 * 读数是否属于当前可见上下文：有请求来源时看那次请求实际用的检查点，
 * 比创建时间可靠（续写和上传重试会沿用旧回复的 createdAt）。
 * 旧数据没有来源记录时，有检查点才退回创建时间；没有检查点时不能假定未压缩。
 */
export const usageContextState = (
  reply: Pick<AssistantMessage, 'createdAt'> | undefined,
  source: RequestSource | undefined,
  compaction: CompactionRef | undefined
): ReadingContext => {
  if (!reply) {
    return 'current'
  }
  if (source) {
    return source.compactionId === (compaction?.id ?? null) ? 'current' : 'stale'
  }
  if (!compaction) {
    return 'unknown'
  }
  return reply.createdAt >= compaction.createdAt ? 'current' : 'stale'
}

/**
 * 上一轮可用回复折算成当前上下文占用。模型、检查点或来源对不上都返回 null，
 * 让界面显示待更新，不拿更早的用量或拒绝请求里的 400 历史顶替。
 */
export const usageTokensForContext = (
  reply: AssistantMessage | undefined,
  modelId: string | null | undefined,
  source: RequestSource | undefined,
  compaction: CompactionRef | undefined
): number | null => {
  const claimed = usageReplyForModel(reply, modelId, source)
  if (!claimed?.usage || usageContextState(claimed, source, compaction) !== 'current') {
    return null
  }
  const used = usedTokens(claimed.usage)
  return Number.isFinite(used) && used >= 0 ? used : null
}
