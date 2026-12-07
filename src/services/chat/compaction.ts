import type { AssistantMessage, Compaction, Message, Session, UserMessage } from './types.js'

/** 回复里的可见正文；与 reply.ts 的同名逻辑保持一致，但不引入运行时依赖 */
const replyText = (message: AssistantMessage): string =>
  message.blocks.map((block) => (block.type === 'text' ? block.text : '')).join('')

/** 一次压缩要处理的完整问答轮次；只取当前可见路径上的成对消息 */
export type CompactionPlan = {
  /** 被摘要覆盖的最后一个 assistant id；请求序列化以它为截止点 */
  anchorMessageId: string
  rounds: number
  pairs: Array<[UserMessage, AssistantMessage]>
}

const isUsableReply = (message: Message): message is AssistantMessage =>
  message.role === 'assistant' &&
  (message.status === 'done' || message.status === 'stopped') &&
  message.stopReason !== 'refusal' &&
  replyText(message) !== ''

/**
 * 从当前可见路径里挑出可压缩的完整轮次：保留最近 keepRounds 轮，其余旧轮次交给摘要。
 * 只压成对的 user + assistant，不截断工具调用与结果；不足 keepRounds+1 轮时返回 null。
 */
export const planCompaction = (
  path: readonly Message[],
  keepRounds = 2
): CompactionPlan | null => {
  const pairs: Array<[UserMessage, AssistantMessage]> = []
  for (let index = 0; index + 1 < path.length; index += 1) {
    const user = path[index]
    const reply = path[index + 1]
    if (user.role === 'user' && isUsableReply(reply)) {
      pairs.push([user, reply])
      index += 1
    }
  }
  if (pairs.length <= keepRounds) {
    return null
  }
  const selected = pairs.slice(0, pairs.length - keepRounds)
  return {
    anchorMessageId: selected[selected.length - 1][1].id,
    rounds: selected.length,
    pairs: selected,
  }
}

/** 检查点只在当前路径包含它的锚点时生效；切到别的分支不能串用摘要 */
export const compactionOnPath = (
  path: readonly Message[],
  compaction: Compaction | undefined
): compaction is Compaction =>
  Boolean(
    compaction?.anchorMessageId &&
      path.some((message) => message.id === compaction.anchorMessageId)
  )

/** 把轮次转成摘要请求的纯文本消息；附件只留占位，不把 blob 带进去 */
export type SummaryMessage = { role: 'user' | 'assistant'; content: string }

export const toSummaryMessages = (
  pairs: ReadonlyArray<readonly [UserMessage, AssistantMessage]>
): SummaryMessage[] =>
  pairs.flatMap(([user, reply]) => [
    { role: 'user' as const, content: user.content.trim() || '[附件消息]' },
    { role: 'assistant' as const, content: replyText(reply) },
  ])

/**
 * 按字符预算切段：每段尽量完整，不把一轮拆开。
 * 单轮本身超过预算时单独成段，交给调用方决定是否继续切或报错。
 */
export const splitByBudget = (
  pairs: ReadonlyArray<readonly [UserMessage, AssistantMessage]>,
  budgetChars: number
): Array<Array<[UserMessage, AssistantMessage]>> => {
  const budget = Math.max(1, Math.floor(budgetChars))
  const segments: Array<Array<[UserMessage, AssistantMessage]>> = []
  let current: Array<[UserMessage, AssistantMessage]> = []
  let size = 0
  for (const [user, reply] of pairs) {
    const length = user.content.length + replyText(reply).length
    if (current.length > 0 && size + length > budget) {
      segments.push(current)
      current = []
      size = 0
    }
    current.push([user, reply])
    size += length
  }
  if (current.length > 0) {
    segments.push(current)
  }
  return segments
}

/** 摘要块拼进 system；不属于 messages，避免破坏 user/assistant 交替 */
export const compactionBlock = (compaction: Compaction): string =>
  `[历史对话摘要]\n${compaction.summary}\n[摘要结束；以下是尚未压缩的对话]`

/** 应用检查点：只改会话上的指针，不改原始消息 */
export const applyCompaction = (
  session: Session,
  checkpoint: Compaction
): Session => ({ ...session, compaction: checkpoint })

/** 撤销检查点 */
export const removeCompaction = (session: Session): Session => {
  if (!session.compaction) {
    return session
  }
  const rest: Session = { ...session }
  delete rest.compaction
  return rest
}
