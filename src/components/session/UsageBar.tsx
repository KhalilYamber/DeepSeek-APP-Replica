import { memo, useCallback, useEffect, useRef, useState } from 'react'
import clsx from 'clsx'
import { useTranslate } from '../../i18n/index.js'
import { useSettings } from '../../services/settings.js'
import type { Session } from '../../services/chat/types.js'
import { getVisibleMessages } from '../../services/chat/branches.js'
import { parseContextLimitError } from '../../services/chat/contextError.js'
import { ensureModels, useModels } from '../../services/models/store.js'
import {
  fetchBalance,
  formatMoney,
  pickBalance,
  type UserBalance,
} from '../../services/balance.js'
import {
  budgetModelId,
  formatTokens,
  latestUsageReply,
  percentOf,
  usedTokens,
} from '../../services/contextUsage.js'
import { showToast } from '../base/toastState.js'
import { onBalanceRefresh } from '../../services/balanceRefresh.js'
import styles from './UsageBar.module.css'

/** 余额 60 秒内不重复请求；点一下可以强制刷新 */
const BALANCE_INTERVAL = 60 * 1000
/** 没人操作时的兜底轮询 */
const BALANCE_REFRESH_INTERVAL = 5 * 60 * 1000
const RADIUS = 7
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

/** 标题栏下面那条状态栏：左余额、右上下文占用圆环 */
export const UsageBar = memo(function UsageBar({ session }: { session?: Session }) {
  const t = useTranslate()
  const apiKey = useSettings((state) => state.apiKey)
  const settingModel = useSettings((state) => state.model)
  // 会话级覆盖优先：同一份设置在多个会话里共用，模型却可以各自不同
  const visible = session ? getVisibleMessages(session) : []
  const usageReply = latestUsageReply(visible)
  const last = visible[visible.length - 1]
  const contextError =
    last?.role === 'assistant' && last.status === 'error' && last.error?.status === 400
      ? parseContextLimitError(last.error.message)
      : null
  const selectedModel = session?.prefs?.model ?? settingModel
  // 续写旧回答会沿用该回答的模型；状态栏按同一个模型算预算。
  const modelId = budgetModelId(selectedModel, last?.role === 'assistant' ? last : undefined)
  // 直接按订阅到的清单算：刷新回来后这里跟着重算，不走 getState 读旧值
  const models = useModels((state) => state.models)
  const modelsStatus = useModels((state) => state.status)
  const model = models.find((item) => item.id === modelId)
  const limit = contextError?.limit ?? model?.contextWindow ?? null
  const reserved = contextError?.reserved ?? model?.maxOutputTokens ?? null
  // 有 Key 但上限还没到手时算「未定」，避免先闪一下 `--`；
  // idle 是首次渲染还没触发拉取的那一帧，也算在路上
  const limitLoading =
    (limit === null || reserved === null) &&
    apiKey !== null &&
    (modelsStatus === 'idle' || modelsStatus === 'loading')
  const [balance, setBalance] = useState<UserBalance | null>(null)
  const [loading, setLoading] = useState(false)
  const lastFetch = useRef(0)

  const refreshBalance = useCallback(
    // silent：后台自动刷新不显示「…」，避免每次定时器都把数字闪一下
    async (force = false, silent = false) => {
      if (!apiKey) {
        setBalance(null)
        return
      }
      if (!force && Date.now() - lastFetch.current < BALANCE_INTERVAL) {
        return
      }
      if (!silent) {
        setLoading(true)
      }
      try {
        const next = await fetchBalance(apiKey)
        setBalance(next)
        lastFetch.current = Date.now()
      } catch {
        // 失败保留上一次的值；从没成功过就显示 --
      } finally {
        if (!silent) {
          setLoading(false)
        }
      }
    },
    [apiKey]
  )

  useEffect(() => {
    void refreshBalance()
  }, [refreshBalance])

  // 余额只在扣费后才变：答完一条立刻刷、切回前台刷（走 60 秒防抖）、其余每 5 分钟兜底
  useEffect(() => {
    const off = onBalanceRefresh(() => void refreshBalance(true, true))
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void refreshBalance()
      }
    }
    const timer = window.setInterval(() => void refreshBalance(true, true), BALANCE_REFRESH_INTERVAL)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      off()
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.clearInterval(timer)
    }
  }, [refreshBalance])

  // 上限来自共享的模型清单：一天一次，换 Key 后才会重新去拉
  useEffect(() => {
    ensureModels(apiKey)
  }, [apiKey])

  const usage = usageReply?.usage
  const used = contextError?.history ?? (usage ? usedTokens(usage) : 0)
  const percent = contextError ? 100 : usage ? percentOf(used, limit, reserved) : null
  const info = pickBalance(balance)
  const low = balance !== null && !balance.is_available

  const balanceText = !apiKey ? '--' : loading ? '…' : info ? formatMoney(info) : '--'
  // 没有用量时不谈百分比；有用量但上限还在路上，显示 …；拿不到才 --
  const percentText = contextError
    ? '100%'
    : !usage
      ? '--'
      : limitLoading
        ? '…'
        : percent === null
          ? t('usageBudgetUnknown')
          : `${percent}%`
  const tone = percent !== null && percent >= 90 ? styles.danger : percent !== null && percent >= 80 ? styles.warn : undefined

  const onBalanceClick = () => {
    if (!apiKey) {
      showToast({ key: 'usageSetKeyFirst' })
      return
    }
    void refreshBalance(true)
  }

  const onRingClick = () => {
    if (!apiKey) {
      showToast({ key: 'usageSetKeyFirst' })
      return
    }
    if (percent === null || !limit || !reserved) {
      showToast({ key: usage ? 'usageBudgetUnknown' : 'usageContextEmpty' })
      return
    }
    showToast({
      key: 'usageContextTip',
      params: {
        percent,
        used: formatTokens(used),
        reserved: formatTokens(reserved),
        limit: formatTokens(limit),
        budget: formatTokens(limit - reserved),
      },
    })
  }

  return (
    <div className={styles.bar}>
      <button type="button" className={styles.item} onClick={onBalanceClick}>
        <span
          className={clsx(styles.balance, low && styles.danger)}
          data-role="usage-balance"
          title={low ? t('usageBalanceLow') : undefined}
        >
          {balanceText}
        </span>
      </button>
      <button type="button" className={styles.item} onClick={onRingClick}>
        <svg className={styles.ring} viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
          <circle
            cx="10"
            cy="10"
            r={RADIUS}
            fill="none"
            stroke="var(--dsw-alias-bg-skeleton)"
            strokeWidth="2.5"
          />
          {percent === null ? null : (
            <circle
              cx="10"
              cy="10"
              r={RADIUS}
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeDasharray={`${(percent / 100) * CIRCUMFERENCE} ${CIRCUMFERENCE}`}
              transform="rotate(-90 10 10)"
            />
          )}
        </svg>
        <span className={clsx(styles.percent, tone)} data-role="usage-percent">
          {percentText}
        </span>
      </button>
    </div>
  )
})
