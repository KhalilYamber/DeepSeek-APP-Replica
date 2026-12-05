import { useCallback, useEffect, useRef, useState } from 'react'
import {
  testApiConnection,
  type ConnectionTestFailureCode,
} from '../../services/api/connectionTest.js'
import { ApiError, verifyApiKey } from '../../services/api/client.js'
import { classifyApiError } from '../../services/api/errors.js'
import { setApiKey } from '../../services/settings.js'
import { useTranslate } from '../../i18n/index.js'

/** 输入 API Key 后先用 GET /models 校验，通过才保存 */
export const useApiKeyForm = (onSaved?: () => void) => {
  const t = useTranslate()
  const [value, setValue] = useState('')
  const [verifying, setVerifying] = useState(false)
  const [failure, setFailure] = useState<{ cause: unknown } | null>(null)
  const cause = failure?.cause
  const error =
    failure === null
      ? null
      : classifyApiError(cause) === 'unauthorized'
        ? t('apiKeyInvalid')
        : classifyApiError(cause) === 'network'
          ? t('commonNetworkErrorToast')
          : t('apiKeyVerificationFailed', {
              message:
                cause instanceof ApiError && cause.localMessage
                  ? t(cause.localMessage.key, cause.localMessage.params)
                  : cause instanceof Error
                    ? cause.message
                    : String(cause),
            })

  const submit = async () => {
    const apiKey = value.trim()
    if (!apiKey || verifying) {
      return
    }
    setVerifying(true)
    setFailure(null)
    try {
      await verifyApiKey(apiKey)
      setApiKey(apiKey)
      setValue('')
      onSaved?.()
    } catch (e) {
      setFailure({ cause: e })
    } finally {
      setVerifying(false)
    }
  }

  return { value, setValue, verifying, error, submit }
}

/** 「测试连接」的四态；错误只带分类码，文案在组件里按码映射 */
export type ApiKeyTestState =
  | { status: 'idle' }
  | { status: 'testing' }
  | { status: 'success' }
  | { status: 'error'; code: ConnectionTestFailureCode }

/**
 * 「测试连接」的状态机：idle → testing → success / error，失败可再点一次。
 *
 * 它与保存流程互不相干：不发消息、不写 Key、不碰模型清单。
 * 待测 Key 变了就作废在途请求并清掉结果；组件卸载（离开供应商页或关掉设置）同样中止。
 * 每次请求带一个序号，迟到的响应对不上号就丢弃，不会盖掉新状态。
 */
export const useApiKeyConnectionTest = (targetKey: string) => {
  const [state, setState] = useState<ApiKeyTestState>({ status: 'idle' })
  const token = useRef(0)
  const active = useRef<{ token: number; controller: AbortController } | null>(null)

  /** 作废在途请求：换序号 + abort，此后任何回调都落不到状态上 */
  const cancel = useCallback(() => {
    token.current += 1
    active.current?.controller.abort()
    active.current = null
  }, [])

  // 待测的 Key 变了（换 Key、编辑内容改动、保存后转为已保存 Key）：旧结果一律作废
  useEffect(() => {
    cancel()
    setState((prev) => (prev.status === 'idle' ? prev : { status: 'idle' }))
  }, [targetKey, cancel])

  // 卸载：离开供应商页、关掉设置弹窗都会走到这里
  useEffect(() => () => cancel(), [cancel])

  const start = useCallback(async () => {
    // 连点不并发：上一次还在飞就直接丢掉这一次
    if (active.current) {
      return
    }
    const apiKey = targetKey
    if (!apiKey) {
      setState({ status: 'error', code: 'noKey' })
      return
    }
    token.current += 1
    const run = { token: token.current, controller: new AbortController() }
    active.current = run
    setState({ status: 'testing' })
    const result = await testApiConnection(apiKey, run.controller.signal)
    // 序号对不上 = 期间换过 Key、取消过或已经卸载，这次结果作废
    if (run.token !== token.current) {
      return
    }
    active.current = null
    if (result.outcome === 'ok') {
      setState({ status: 'success' })
      return
    }
    if (result.outcome === 'failed') {
      setState({ status: 'error', code: result.code })
      return
    }
    setState({ status: 'idle' })
  }, [targetKey])

  return { state, canTest: targetKey.length > 0, start }
}
