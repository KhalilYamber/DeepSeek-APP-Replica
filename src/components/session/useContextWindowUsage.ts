import { getVisibleMessages } from '../../services/chat/branches.js'
import { compactionOnPath } from '../../services/chat/compaction.js'
import { replyRequestSource } from '../../services/chat/requestSource.js'
import type { Session } from '../../services/chat/types.js'
import {
  contextWindowLimit,
  latestUsageReply,
  percentOf,
  usageTokensForContext,
} from '../../services/contextUsage.js'
import { useModels } from '../../services/models/store.js'
import { useSettings } from '../../services/settings.js'

/**
 * 状态栏圆环与详情共用这一份上下文占用：已用取当前模型、当前分支与当前检查点下
 * 上一轮可用回复的实际用量；上限只取当前模型的真实窗口，不扣输出预留。
 * 用量缺失、模型不符、来源过期或回复仍在生成时都给 null，由界面显示待更新。
 */
export const useContextWindowUsage = (session?: Session) => {
  const settingModel = useSettings((state) => state.model)
  const apiKey = useSettings((state) => state.apiKey)
  const models = useModels((state) => state.models)
  const modelsStatus = useModels((state) => state.status)
  const modelsLoaded = useModels((state) => state.loaded)
  const visible = session ? getVisibleMessages(session) : []
  const compaction = compactionOnPath(visible, session?.compaction)
    ? session?.compaction
    : undefined
  // 与 sessionPrefsFor 同一口径：空的会话模型回落到设置里的选择。
  const modelId = session?.prefs?.model?.trim() || settingModel
  const model = models.find((item) => item.id === modelId)
  const limit = contextWindowLimit(model?.contextWindow)
  const latestUsage = latestUsageReply(visible)
  const usageSource = replyRequestSource(latestUsage, 'usageSource')
  const used = usageTokensForContext(latestUsage, modelId, usageSource, compaction)
  const percent = used === null ? null : percentOf(used, limit)
  // 有 Key 但清单还没到手时算「未定」；已经拿到清单却查不到窗口，就是未知而不是加载中
  const modelsLoading =
    modelsStatus === 'loading' || (!modelsLoaded && modelsStatus === 'idle')
  const limitLoading = limit === null && apiKey !== null && modelsLoading
  return { used, limit, percent, limitLoading, compaction }
}
