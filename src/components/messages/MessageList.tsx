import clsx from 'clsx'
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useIsMobile } from '../../app/viewport.js'
import {
  buildMessageVersions,
  getVisibleMessages,
  type MessageVersions,
} from '../../services/chat/branches.js'
import { selectMessageVersion, useChatStore } from '../../services/chat/store.js'
import type {
  AssistantMessage as AssistantMessageType,
  Session,
  UserMessage as UserMessageType,
} from '../../services/chat/types.js'
import {
  ESTIMATED_ROW_HEIGHT,
  indexAtOffset,
  rowHeight,
  windowForIndex,
} from '../../services/chat/windowRange.js'
import { closeSearchPanel } from '../search/searchPanelState.js'
import { ErrorBoundary } from '../base/ErrorBoundary.js'
import { AssistantMessage } from './AssistantMessage.js'
import type { SelectMessageVersion } from './BranchSwitcher.js'
import { ScrollToBottomContext } from './scrollContext.js'
import { UserMessage } from './UserMessage.js'
import type { Message } from '../../services/chat/types.js'

/**
 * 会话共用可重试的附件上传失败入口，覆盖当前提问与历史消息中的附件。
 * 点击后按失败的回答重新补传附件并请求。
 */
const getUploadRetryId = (messages: Message[], streaming: boolean) => {
  const last = messages.at(-1)
  return !streaming &&
    last?.role === 'assistant' &&
    last.status === 'error' &&
    last.error?.kind === 'upload' &&
    last.error.retryable
    ? last.id
    : null
}
import styles from './MessageList.module.css'

/** 距底部小于该值时视为在底部，流式内容增长时跟随 */
const STICKY_THRESHOLD = 40
/** 超过这么多条消息才启用 content-visibility：短会话收益小、风险不划算 */
const LONG_LIST_COUNT = 200
const WINDOW_ROWS = 32
const WINDOW_BUFFER = 8
/** 离底超过一屏的这么多倍，才显示「回到底部」浮标——小幅度往上翻不打扰 */
const JUMP_BUTTON_RATIO = 0.25
const EMPTY_VERSIONS: MessageVersions = { ids: [], index: -1 }

type Visibility = {
  observe: (node: HTMLElement, update: (visible: boolean) => void) => void
  unobserve: (node: HTMLElement) => void
  isScrolling: () => boolean
}

/** Keep old messages cheap until they approach the viewport. The measured height avoids scroll jumps. */
const MessageRow = memo(function MessageRow({
  message,
  sessionId,
  index,
  lastIndex,
  streaming,
  uploadRetryId,
  versions,
  onSelectVersion,
  highlighted,
  defer,
  visibility,
  heights,
}: {
  message: Message
  sessionId: string
  index: number
  lastIndex: number
  streaming: boolean
  uploadRetryId: string | null
  versions: MessageVersions
  onSelectVersion: SelectMessageVersion
  highlighted: boolean
  defer: boolean
  visibility: Visibility | null
  heights: Map<string, number>
}) {
  const nodeRef = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(!defer || index >= lastIndex - 2)
  const [height, setHeight] = useState(() => heights.get(message.id) ?? ESTIMATED_ROW_HEIGHT)
  useEffect(() => {
    const node = nodeRef.current
    if (!node || !visibility) {
      return
    }
    let timer = 0
    const reveal = () => {
      if (visibility.isScrolling()) {
        timer = window.setTimeout(reveal, 120)
      } else {
        timer = 0
        setVisible(true)
      }
    }
    visibility.observe(node, (intersects) => {
      if (intersects) {
        if (!timer) {
          timer = window.setTimeout(reveal, 120)
        }
      } else {
        window.clearTimeout(timer)
        timer = 0
        setVisible(false)
      }
    })
    return () => {
      window.clearTimeout(timer)
      visibility.unobserve(node)
    }
  }, [visibility])
  useLayoutEffect(() => {
    if (!visible || !defer || !nodeRef.current) {
      return
    }
    const node = nodeRef.current
    const observer = new ResizeObserver(() => {
      const next = Math.ceil(node.getBoundingClientRect().height)
      if (next > 0) {
        heights.set(message.id, next)
        setHeight(next)
      }
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [visible, defer, message.id, heights])
  const placeholder =
    message.role === 'user'
      ? message.content.slice(0, 120)
      : (message.blocks.find((block) => block.type === 'text')?.text.slice(0, 120) ?? '')
  return (
    <div
      ref={nodeRef}
      data-search-message-id={message.id}
      className={clsx(
        highlighted && styles.searchHighlight,
        !visible && defer && styles.messagePlaceholder
      )}
      style={!visible && defer ? { height } : undefined}
    >
      {visible || !defer ? (
        <ErrorBoundary scope="message" compact>
          {message.role === 'user' ? (
            <UserMessage
              sessionId={sessionId}
              message={message as UserMessageType}
              retryUploadId={uploadRetryId}
              isFirst={index === 0}
              isLast={index === lastIndex || index === lastIndex - 1}
              busy={streaming}
              versions={versions}
              onSelectVersion={onSelectVersion}
            />
          ) : (
            <AssistantMessage
              sessionId={sessionId}
              message={message as AssistantMessageType}
              isLast={index === lastIndex}
              streaming={streaming && index === lastIndex}
              busy={streaming}
              versions={versions}
              onSelectVersion={onSelectVersion}
            />
          )}
        </ErrorBoundary>
      ) : (
        <span>{placeholder}</span>
      )}
    </div>
  )
})

export const MessageList = ({
  session,
  streaming,
  footer,
}: {
  session: Session
  streaming: boolean
  footer: React.ReactNode
}) => {
  const isMobile = useIsMobile()
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const stickyRef = useRef(true)
  const scrollTopRef = useRef(0)
  const scrollingRef = useRef(false)
  const scrollIdleTimerRef = useRef(0)
  /** 滚动时只读缓存：在 scroll 回调里读 scrollHeight/clientHeight 会强制布局，手机上每帧都付一次。 */
  const metricsRef = useRef({ scrollHeight: 0, clientHeight: 0 })
  /** 是否已经贴在底部；只在真假切换时更新，避免滚动时每帧重渲染整列消息 */
  const [atBottom, setAtBottom] = useState(true)
  const atBottomRef = useRef(true)
  const restoreScrollRef = useRef<{ messageId: string; top: number } | null>(null)
  const searchTarget = useChatStore((state) => state.searchTarget)
  const heights = useRef(new Map<string, number>()).current
  const [scrollElement, setScrollElement] = useState<HTMLDivElement | null>(null)
  const setScrollRef = useCallback((node: HTMLDivElement | null) => {
    scrollRef.current = node
    setScrollElement(node)
  }, [])
  const messages = useMemo(() => getVisibleMessages(session), [session])
  const defer = messages.length > LONG_LIST_COUNT && typeof IntersectionObserver !== 'undefined'
  const [rowWindow, setRowWindow] = useState(() => ({
    sessionId: session.id,
    total: messages.length,
    ...(defer
      ? windowForIndex(messages.length, messages.length - 1, WINDOW_ROWS)
      : { start: 0, end: messages.length }),
  }))
  const currentWindow =
    rowWindow.sessionId === session.id && rowWindow.total > LONG_LIST_COUNT
      ? rowWindow
      : {
          sessionId: session.id,
          total: messages.length,
          ...(defer
            ? windowForIndex(messages.length, messages.length - 1, WINDOW_ROWS)
            : { start: 0, end: messages.length }),
        }
  const rowStart = defer ? Math.min(currentWindow.start, Math.max(0, messages.length - 1)) : 0
  const rowEnd = defer
    ? Math.min(
        messages.length,
        currentWindow.end === currentWindow.total ? messages.length : currentWindow.end
      )
    : messages.length
  useEffect(() => {
    if (rowWindow.sessionId !== session.id) {
      heights.clear()
    }
    if (rowWindow.sessionId !== session.id || rowWindow.total !== messages.length) {
      setRowWindow({ sessionId: session.id, total: messages.length, start: rowStart, end: rowEnd })
    }
  }, [rowWindow.sessionId, rowWindow.total, rowStart, rowEnd, session.id, messages.length, heights])
  let topSpacerHeight = 0
  let renderedEstimate = 0
  let bottomSpacerHeight = 0
  if (defer) {
    messages.forEach((message, index) => {
      const height = rowHeight(message.id, heights)
      if (index < rowStart) {
        topSpacerHeight += height
      } else if (index < rowEnd) {
        renderedEstimate += height
      } else {
        bottomSpacerHeight += height
      }
    })
  }
  const visibility = useMemo<Visibility | null>(() => {
    if (!defer || !scrollElement) {
      return null
    }
    const callbacks = new Map<HTMLElement, (visible: boolean) => void>()
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          callbacks.get(entry.target as HTMLElement)?.(entry.isIntersecting)
        }
      },
      { root: scrollElement, rootMargin: '600px 0px' }
    )
    return {
      observe(node, update) {
        callbacks.set(node, update)
        observer.observe(node)
      },
      unobserve(node) {
        callbacks.delete(node)
        observer.unobserve(node)
        if (callbacks.size === 0) {
          observer.disconnect()
        }
      },
      isScrolling: () => scrollingRef.current,
    }
  }, [defer, scrollElement])
  const [previousVersions, setPreviousVersions] = useState(() =>
    buildMessageVersions(session, new Map())
  )
  const versions = useMemo(
    () => buildMessageVersions(session, previousVersions),
    [session, previousVersions]
  )
  if (versions !== previousVersions) {
    setPreviousVersions(versions)
  }
  const lastMessageId = messages.at(-1)?.id
  const scrollToBottom = useCallback(() => {
    const el = scrollRef.current
    if (el && stickyRef.current) {
      el.scrollTop = el.scrollHeight
      scrollTopRef.current = el.scrollTop
    }
  }, [])

  /** 用户点浮标：强制回到底部，并把跟随重新打开（之后新回答会跟住） */
  const jumpToBottom = useCallback(() => {
    stickyRef.current = true
    atBottomRef.current = true
    setAtBottom(true)
    const el = scrollRef.current
    if (el) {
      el.scrollTop = el.scrollHeight
      scrollTopRef.current = el.scrollTop
    }
  }, [])

  const scrollApi = useMemo(
    () => ({ scrollToBottom, jumpToBottom, atBottom }),
    [scrollToBottom, jumpToBottom, atBottom]
  )

  // 内容、键盘和输入框高度变化时，继续遵循当前跟随状态。
  useLayoutEffect(() => {
    const content = contentRef.current
    const scroll = scrollRef.current
    if (!content || !scroll) {
      return
    }
    const measure = () => {
      metricsRef.current = { scrollHeight: scroll.scrollHeight, clientHeight: scroll.clientHeight }
    }
    const syncAtBottom = () => {
      const { scrollHeight, clientHeight } = metricsRef.current
      const gap = scrollHeight - scroll.scrollTop - clientHeight
      const next = gap <= clientHeight * JUMP_BUTTON_RATIO
      if (next !== atBottomRef.current) {
        atBottomRef.current = next
        setAtBottom(next)
      }
    }
    const onResize = () => {
      measure()
      scrollToBottom()
      syncAtBottom()
    }
    measure()
    const observer = new ResizeObserver(onResize)
    observer.observe(content)
    observer.observe(scroll)
    return () => observer.disconnect()
  }, [isMobile, scrollToBottom])

  // 切换版本后将选择器留在原位置，避免回答长短变化导致操作区跳出视口。
  useLayoutEffect(() => {
    const anchor = restoreScrollRef.current
    const scroll = scrollRef.current
    if (anchor && scroll) {
      const switcher = scroll.querySelector<HTMLElement>(
        `[data-message-version="${CSS.escape(anchor.messageId)}"]`
      )
      if (switcher) {
        scroll.scrollTop += switcher.getBoundingClientRect().top - anchor.top
      }
      restoreScrollRef.current = null
      return
    }
    stickyRef.current = true
    atBottomRef.current = true
    setAtBottom(true)
    scrollToBottom()
  }, [session.id, lastMessageId, scrollToBottom])

  useEffect(closeSearchPanel, [session.id, lastMessageId])

  useLayoutEffect(() => {
    if (!searchTarget || searchTarget.sessionId !== session.id) {
      return
    }
    const targetIndex = messages.findIndex((message) => message.id === searchTarget.messageId)
    if (targetIndex >= 0 && (targetIndex < rowStart || targetIndex >= rowEnd)) {
      setRowWindow({
        sessionId: session.id,
        total: messages.length,
        ...windowForIndex(messages.length, targetIndex, WINDOW_ROWS),
      })
      return
    }
    const scroll = scrollRef.current
    const node = scroll?.querySelector<HTMLElement>(
      `[data-search-message-id="${CSS.escape(searchTarget.messageId)}"]`
    )
    if (!node) {
      return
    }
    stickyRef.current = false
    node.scrollIntoView({ block: 'center' })
    const frame = requestAnimationFrame(() => node.scrollIntoView({ block: 'center' }))
    return () => cancelAnimationFrame(frame)
  }, [session.id, searchTarget, rowStart, rowEnd, messages])

  const selectVersion = useCallback(
    (messageId: string, anchorTop: number) => {
      if (streaming) {
        return
      }
      restoreScrollRef.current = { messageId, top: anchorTop }
      stickyRef.current = false
      closeSearchPanel()
      selectMessageVersion(session.id, messageId)
    },
    [session.id, streaming]
  )

  // 跨移动端断点时切换滚动层，并保持输入框及当前阅读位置。
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) {
      return
    }
    if (stickyRef.current) {
      scrollToBottom()
    } else {
      el.scrollTop = scrollTopRef.current
    }
    const onScroll = () => {
      scrollingRef.current = true
      window.clearTimeout(scrollIdleTimerRef.current)
      scrollIdleTimerRef.current = window.setTimeout(() => {
        scrollingRef.current = false
      }, 150)
      const { scrollHeight, clientHeight } = metricsRef.current
      const gap = scrollHeight - el.scrollTop - clientHeight
      const nearBottom = gap < STICKY_THRESHOLD
      // 仅在用户向上滚动时停止跟随底部，布局或内容增高时保持跟随状态。
      if (nearBottom) {
        stickyRef.current = true
      } else if (el.scrollTop < scrollTopRef.current) {
        stickyRef.current = false
      }
      scrollTopRef.current = el.scrollTop
      const next = gap <= clientHeight * JUMP_BUTTON_RATIO
      if (next !== atBottomRef.current) {
        atBottomRef.current = next
        setAtBottom(next)
      }
      if (defer) {
        const enteringTop =
          rowStart > 0 && el.scrollTop < topSpacerHeight + WINDOW_BUFFER * ESTIMATED_ROW_HEIGHT
        const enteringBottom =
          rowEnd < messages.length &&
          el.scrollTop + clientHeight >
            topSpacerHeight + renderedEstimate - WINDOW_BUFFER * ESTIMATED_ROW_HEIGHT
        if (enteringTop || enteringBottom) {
          const index = indexAtOffset(messages, heights, el.scrollTop + clientHeight / 2)
          const nextWindow = windowForIndex(messages.length, index, WINDOW_ROWS)
          if (nextWindow.start !== rowStart || nextWindow.end !== rowEnd) {
            setRowWindow({ sessionId: session.id, total: messages.length, ...nextWindow })
          }
        }
      }
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      el.removeEventListener('scroll', onScroll)
      window.clearTimeout(scrollIdleTimerRef.current)
      scrollingRef.current = false
    }
  }, [
    isMobile,
    scrollToBottom,
    defer,
    rowStart,
    rowEnd,
    topSpacerHeight,
    renderedEstimate,
    messages,
    heights,
    session.id,
  ])

  const lastIndex = messages.length - 1
  const uploadRetryId = getUploadRetryId(messages, streaming)
  return (
    <ScrollToBottomContext.Provider value={scrollApi}>
      <div ref={isMobile ? undefined : setScrollRef} className={styles.container}>
        <div ref={isMobile ? setScrollRef : undefined} className={styles.scroll}>
          <div
            ref={contentRef}
            data-total-messages={messages.length}
            className={clsx(styles.column, messages.length > LONG_LIST_COUNT && styles.longColumn)}
          >
            {rowStart > 0 ? (
              <div className={styles.topSpacer} style={{ height: topSpacerHeight }} aria-hidden />
            ) : null}
            {messages.slice(rowStart, rowEnd).map((message, offset) => (
              <MessageRow
                key={message.id}
                message={message}
                sessionId={session.id}
                index={rowStart + offset}
                lastIndex={lastIndex}
                streaming={streaming}
                uploadRetryId={uploadRetryId}
                versions={versions.get(message.id) ?? EMPTY_VERSIONS}
                onSelectVersion={selectVersion}
                highlighted={
                  searchTarget?.sessionId === session.id && searchTarget.messageId === message.id
                }
                defer={defer}
                visibility={visibility}
                heights={heights}
              />
            ))}
            {rowEnd < messages.length ? (
              <div
                className={styles.bottomSpacer}
                style={{ height: bottomSpacerHeight }}
                aria-hidden
              />
            ) : null}
          </div>
        </div>
        {footer}
      </div>
    </ScrollToBottomContext.Provider>
  )
}
