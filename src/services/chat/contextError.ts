import type { AssistantMessage, CompactionRef, RequestSource } from './types.js'

/** 只识别服务端给出完整数字的上下文超限错误；其它 400 不据此推断。 */
export const parseContextLimitError = (
  message: string
): { history: number; reserved: number; limit: number; excess: number } | null => {
  const limit = /maximum context length (?:is|of)\s*([\d,]+)/i.exec(message)
  const history = /([\d,]+)\s+in (?:the )?messages\b/i.exec(message)
  const reserved = /([\d,]+)\s+in (?:the )?(?:completion|output)\b/i.exec(message)
  if (!limit || !history || !reserved) {
    return null
  }
  const numbers = [history[1], reserved[1], limit[1]].map((value) =>
    Number(value.replace(/,/g, ''))
  )
  const [used, output, maximum] = numbers
  if (!numbers.every((value) => Number.isSafeInteger(value) && value >= 0) || maximum <= 0) {
    return null
  }
  const excess = used + output - maximum
  return excess > 0 ? { history: used, reserved: output, limit: maximum, excess } : null
}

type ContextErrorReply = Pick<
  AssistantMessage,
  'role' | 'status' | 'model' | 'createdAt' | 'error'
>

/** 服务端给出完整数字、且模型与当前选择一致的超限 400；来源只用于确认模型。 */
const contextLimitReading = (
  reply: ContextErrorReply | undefined,
  modelId: string | null | undefined,
  source: RequestSource | undefined
): ReturnType<typeof parseContextLimitError> => {
  if (
    !reply ||
    reply.role !== 'assistant' ||
    reply.status !== 'error' ||
    reply.error?.status !== 400 ||
    !modelId
  ) {
    return null
  }
  const replyModel = source ? source.model : reply.model
  if (!replyModel || replyModel !== modelId) {
    return null
  }
  return parseContextLimitError(reply.error.message)
}

/**
 * 这次 400 是否来自当前可见上下文。有请求来源时看那次请求实际用的检查点
 * （续写/重试会沿用旧 createdAt）；旧数据没有来源记录时，有检查点才退回创建时间，
 * 没有检查点则来源未知，不能假定它是在完整上下文下发出的。
 */
const contextLimitMatchesContext = (
  reply: ContextErrorReply,
  compaction: CompactionRef | undefined,
  source: RequestSource | undefined
): boolean | null =>
  source
    ? source.compactionId === (compaction?.id ?? null)
    : compaction
      ? reply.createdAt >= compaction.createdAt
      : null

/** 只认领发送时模型与当前模型相同、且来自当前可见上下文的超限错误。 */
export const contextLimitForReply = (
  reply: ContextErrorReply | undefined,
  modelId: string | null | undefined,
  compaction?: CompactionRef,
  source?: RequestSource
): ReturnType<typeof parseContextLimitError> => {
  const reading = contextLimitReading(reply, modelId, source)
  return reading && reply && contextLimitMatchesContext(reply, compaction, source) === true
    ? reading
    : null
}

/**
 * 超限 400 本身有效，但不属于当前上下文（撤销/重做压缩、压缩前发出），
 * 或旧存档来源未知：这时不能拿更早的用量顶替，面板应显示待更新。
 */
export const contextLimitStaleForReply = (
  reply: ContextErrorReply | undefined,
  modelId: string | null | undefined,
  compaction?: CompactionRef,
  source?: RequestSource
): boolean => {
  const reading = contextLimitReading(reply, modelId, source)
  return Boolean(
    reading && reply && contextLimitMatchesContext(reply, compaction, source) !== true
  )
}

export const isContextLimitError = (message: string): boolean =>
  /maximum context length/i.test(message)

/** 只映射请求体在 JSON 起始处被截断的服务端 400。 */
export const isTruncatedRequestBody = (message: string): boolean =>
  /Failed to parse the request body as JSON:\s*EOF while parsing a value at line 1 column 0/i.test(
    message
  )
