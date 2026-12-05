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

export const isContextLimitError = (message: string): boolean =>
  /maximum context length/i.test(message)

/** 只映射请求体在 JSON 起始处被截断的服务端 400。 */
export const isTruncatedRequestBody = (message: string): boolean =>
  /Failed to parse the request body as JSON:\s*EOF while parsing a value at line 1 column 0/i.test(
    message
  )
