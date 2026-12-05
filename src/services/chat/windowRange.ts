/** Fixed-size DOM window; off-window messages are represented by height-only spacers. */
export const ESTIMATED_ROW_HEIGHT = 320
export const windowForIndex = (count: number, index: number, size = 80) => {
  if (count <= size) {
    return { start: 0, end: count }
  }
  const start = Math.max(0, Math.min(count - size, Math.floor(index) - Math.floor(size / 2)))
  return { start, end: start + size }
}

export const rowHeight = (id: string, heights: ReadonlyMap<string, number>) =>
  heights.get(id) ?? ESTIMATED_ROW_HEIGHT

export const indexAtOffset = (
  messages: ReadonlyArray<{ id: string }>,
  heights: ReadonlyMap<string, number>,
  offset: number
) => {
  let position = 0
  for (let index = 0; index < messages.length; index += 1) {
    position += rowHeight(messages[index].id, heights)
    if (position > offset) {
      return index
    }
  }
  return Math.max(0, messages.length - 1)
}
