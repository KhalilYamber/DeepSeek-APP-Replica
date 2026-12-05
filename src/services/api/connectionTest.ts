import { API_ORIGIN } from './client.js'
import { linkAbort } from './timeout.js'

/**
 * 设置里「测试连接」用的独立请求：点一次发一次 GET /models，只回答「这把 Key 现在通不通」。
 *
 * 不复用 client.ts 的 request()。两个原因：那条路的超时只覆盖到响应头，正文读多久不算在内；
 * 它失败还会自动重发一次并弹 toast，而测试要的是「一次点击就是一个结论」。
 */

/** 从发起请求到响应正文读取完成的总预算 */
export const CONNECTION_TEST_TIMEOUT_MS = 10_000

/**
 * 测试失败的原因。文案由调用方按表映射，这里不拼句子：
 * 同一个 HTTP 状态在不同界面上的措辞不一样，服务层只负责归类。
 */
export type ConnectionTestFailureCode =
  /** 没有可测的 Key：输入框为空，且没有可用的已保存 Key */
  | 'noKey'
  /** 401：Key 无效、写错或已撤销 */
  | 'authFailed'
  /** 403：Key 有效，但账号无权访问该接口 */
  | 'forbidden'
  /** 429：请求过于频繁 */
  | 'rateLimited'
  /** 5xx：服务端自己出了问题 */
  | 'serverError'
  /** 请求没到服务端：断网、代理不通、跨域被拦 */
  | 'network'
  /** 10 秒内没把响应正文读完 */
  | 'timeout'
  /** 非 2xx 的其他状态，或正文不是「JSON 对象且 data 是数组」 */
  | 'invalidResponse'

export type ConnectionTestResult =
  | { outcome: 'ok' }
  | { outcome: 'failed'; code: ConnectionTestFailureCode }
  /** 调用方主动取消：既不算成功也不算失败，界面按「没测过」处理 */
  | { outcome: 'cancelled' }

/**
 * 成功判据只看结构：JSON 对象 + data 是数组。
 * 空数组也通过——它只证明「连得上、鉴权过」，不证明有可调用的模型。
 */
export const isModelsPayload = (value: unknown): boolean => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false
  }
  return Array.isArray((value as { data?: unknown }).data)
}

/** 状态码归类：401/403/429/5xx 各自成类，其余非 2xx 一律算响应异常 */
export const classifyConnectionStatus = (status: number): ConnectionTestFailureCode => {
  if (status === 401) {
    return 'authFailed'
  }
  if (status === 403) {
    return 'forbidden'
  }
  if (status === 429) {
    return 'rateLimited'
  }
  if (status >= 500) {
    return 'serverError'
  }
  return 'invalidResponse'
}

/**
 * 用给定 Key 请求一次 /models。不保存 Key、不碰模型清单缓存、不产生消息。
 * 计时器覆盖整段（含正文读取），超时与调用方取消都走 abort。
 * 返回前不读、也不回传服务端正文——错误只以分类码的形式离开这一层。
 */
export const testApiConnection = async (
  apiKey: string,
  signal?: AbortSignal
): Promise<ConnectionTestResult> => {
  const key = apiKey.trim()
  if (!key) {
    return { outcome: 'failed', code: 'noKey' }
  }
  const controller = new AbortController()
  const unlink = linkAbort(signal, controller)
  let timedOut = false
  const timer = window.setTimeout(() => {
    timedOut = true
    controller.abort()
  }, CONNECTION_TEST_TIMEOUT_MS)
  try {
    const response = await fetch(`${API_ORIGIN}/models`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${key}` },
      // 不让浏览器缓存把上一次的 2xx 顶上来冒充这一次的结果
      cache: 'no-store',
      signal: controller.signal,
    })
    if (!response.ok) {
      return { outcome: 'failed', code: classifyConnectionStatus(response.status) }
    }
    // 正文读取也在计时器覆盖范围内：读到一半超时同样算超时
    const text = await response.text()
    let payload: unknown
    try {
      payload = JSON.parse(text)
    } catch {
      return { outcome: 'failed', code: 'invalidResponse' }
    }
    return isModelsPayload(payload)
      ? { outcome: 'ok' }
      : { outcome: 'failed', code: 'invalidResponse' }
  } catch {
    // 取消先判：用户主动停止不该被报成超时
    if (signal?.aborted) {
      return { outcome: 'cancelled' }
    }
    if (timedOut) {
      return { outcome: 'failed', code: 'timeout' }
    }
    return { outcome: 'failed', code: 'network' }
  } finally {
    window.clearTimeout(timer)
    unlink()
  }
}
