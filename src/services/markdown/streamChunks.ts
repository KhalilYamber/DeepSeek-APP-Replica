/** Split only at completed blank lines. A growing input keeps every earlier boundary stable. */
export function streamMarkdownChunks(
  input: string,
  minChars = 128
): {
  complete: string[]
  tail: string
} {
  const complete: string[] = []
  let start = 0
  let lineStart = 0
  let fence: { marker: string; length: number } | null = null
  let math = false

  while (lineStart < input.length) {
    const newline = input.indexOf('\n', lineStart)
    if (newline < 0) {
      break
    }
    const line = input.slice(lineStart, newline).replace(/\r$/, '')
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})/)
    if (marker) {
      if (!fence) {
        fence = { marker: marker[1][0], length: marker[1].length }
      } else if (
        marker[1][0] === fence.marker &&
        marker[1].length >= fence.length &&
        line.slice(marker[0].length).trim() === ''
      ) {
        fence = null
      }
    } else if (!fence && /^ {0,3}\$\$\s*$/.test(line)) {
      math = !math
    }
    const next = newline + 1
    if (!fence && !math && line.trim() === '' && next - start >= minChars) {
      complete.push(input.slice(start, next))
      start = next
    }
    lineStart = next
  }
  return { complete, tail: input.slice(start) }
}
