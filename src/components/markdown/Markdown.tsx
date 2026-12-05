import { memo, useLayoutEffect, useMemo, useRef } from 'react'
import type { Source } from '../../services/chat/view.js'
import { toMdAst } from '../../services/markdown/parse.js'
import { streamMarkdownChunks } from '../../services/markdown/streamChunks.js'
import { useScrollToBottom } from '../messages/scrollContext.js'
import { MarkdownAstRenderer } from './MarkdownAstRenderer.js'
import './markdown.css'
import './highlight.css'

const parseWithProbe = (content: string, sources: Source[] | undefined, disableLink: boolean) => {
  const probe = (window as Window & { __dsEchoParseProbe?: { chars: number; ms: number }[] })
    .__dsEchoParseProbe
  const started = probe ? performance.now() : 0
  const ast = toMdAst(content, { sources, disableLink })
  probe?.push({ chars: content.length, ms: performance.now() - started })
  return ast
}

const StreamChunk = memo(function StreamChunk({
  content,
  cacheKey,
  className,
  sources,
  disableLink,
  scrollToBottom,
}: {
  content: string
  cacheKey: string
  className?: string
  sources?: Source[]
  disableLink: boolean
  scrollToBottom: () => void
}) {
  const ast = useMemo(
    () => parseWithProbe(content, sources, disableLink),
    [content, sources, disableLink]
  )
  return (
    <MarkdownAstRenderer
      key={cacheKey}
      className={className}
      ast={ast}
      loading={false}
      onUpdate={scrollToBottom}
    />
  )
})

/**
 * 流式正文按已完成的段落逐段解析，末尾未完成的段落显示原文。
 * 已解析的段落保持稳定，后续 token 不再触发整篇解析。
 * 传入 sources 时把正文里的 [citation:N] 渲染为角标。
 */
export const Markdown = memo(function Markdown({
  content,
  loading,
  cacheKey,
  className,
  disableLink,
  sources,
}: {
  content: string
  loading: boolean
  cacheKey: string
  className?: string
  disableLink: boolean
  sources?: Source[]
}) {
  const { scrollToBottom } = useScrollToBottom()
  const lastKey = useRef(cacheKey)
  const streamed = useRef(loading)
  if (lastKey.current !== cacheKey) {
    lastKey.current = cacheKey
    streamed.current = loading
  }
  if (loading) {
    streamed.current = true
  }
  const streamMode = streamed.current
  const chunks = useMemo(
    () => (streamMode ? streamMarkdownChunks(content) : null),
    [content, streamMode]
  )
  const tail = chunks?.tail ?? ''
  useLayoutEffect(() => {
    if (loading && tail) {
      scrollToBottom()
    }
  }, [loading, tail, scrollToBottom])
  const ast = useMemo(
    () => (!streamMode && content ? parseWithProbe(content, sources, disableLink) : null),
    [content, streamMode, sources, disableLink]
  )
  if (chunks) {
    const parts = !loading && tail ? [...chunks.complete, tail] : chunks.complete
    return (
      <>
        {parts.map((part, index) => (
          <StreamChunk
            key={index}
            content={part}
            cacheKey={`${cacheKey}-${index}`}
            className={className}
            sources={sources}
            disableLink={disableLink}
            scrollToBottom={scrollToBottom}
          />
        ))}
        {loading && tail ? (
          <div
            className={`ds-markdown ${className ?? ''}`}
            style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
          >
            {tail}
          </div>
        ) : null}
      </>
    )
  }
  return ast ? (
    <MarkdownAstRenderer
      key={cacheKey}
      className={className}
      ast={ast}
      loading={loading}
      onUpdate={scrollToBottom}
    />
  ) : null
})
