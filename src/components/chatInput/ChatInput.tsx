import clsx from 'clsx'
import { memo, useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import {
  IconGlobeLanguageOutline14,
  IconImageOutline16,
  IconPaperclipOutline16,
  IconSendOutline16,
  IconStopFill16,
} from '../base/icons.js'
import { setSearch, useSettings } from '../../services/settings.js'
import { acceptsImages } from '../../services/models/parse.js'
import { findModel } from '../../services/models/store.js'
import { isAppleTouch, useEnterSends, useIsMobile, useTouchFirst } from '../../app/viewport.js'
import { useImeEnter } from '../base/useImeEnter.js'
import { sendMessage, sessionPrefsFor, stopReply, useChatStore } from '../../services/chat/store.js'
import {
  addDraftFiles,
  EMPTY_DRAFT,
  getDraft,
  prepareDraftMessage,
  removeDraftAttachment,
  retryDraftAttachment,
  setDraftText,
  useDrafts,
} from '../../services/chat/drafts.js'
import { stopReadAloud } from '../../services/speech/readAloud.js'
import { logDiagnostic } from '../../services/diagnostics.js'
import { IconButton } from '../base/IconButton.js'
import { Tooltip } from '../base/Tooltip.js'
import { ensureApiKey } from '../settings/settingsDialogState.js'
import { Menu } from '../base/Menu.js'
import { pickFromGallery } from '../../services/native/photoPicker.js'
import { isNativeApp } from '../../services/native/platform.js'
import { DragMask, useFileDrop } from './DragMask.js'
import { ModelPicker } from './ModelPicker.js'
import { showToast } from '../base/toastState.js'
import { ACCEPT, MAX_COUNT, isImage, resolveMimeType, useUploads } from '../../services/attachments.js'
import { DraftAttachments } from './DraftAttachments.js'
import { useVoiceInput } from './useVoiceInput.js'
import { VoiceButton } from './VoiceButton.js'
import { Spectrum } from './Spectrum.js'
import { useTranslate } from '../../i18n/index.js'
import styles from './ChatInput.module.css'

/** 输入框：自适应高度的文本框 + 文件 + 深度思考与智能搜索开关 + 语音输入 + 发送 / 停止 */
export const ChatInput = memo(function ChatInput({ sessionId }: { sessionId: string | null }) {
  // 切换目标时释放录音、转写和 DOM 状态；文字与附件由草稿服务保留。
  return <Input key={sessionId === null ? 'new' : `session:${sessionId}`} sessionId={sessionId} />
})

const Input = ({ sessionId }: { sessionId: string | null }) => {
  const t = useTranslate()
  const draft = useDrafts((state) => state.drafts.get(sessionId) ?? EMPTY_DRAFT)
  const { text, attachments } = draft
  const setText = (value: string) => setDraftText(sessionId, value)
  const draftReady = useUploads((state) => prepareDraftMessage(draft, state.tasks) !== null)
  const streaming = useChatStore(
    (state) => sessionId !== null && Object.hasOwn(state.streaming, sessionId)
  )
  const importingHistory = useChatStore((state) => state.importingHistory)
  const isMobile = useIsMobile()
  const touchFirst = useTouchFirst()
  const entersToSend = useEnterSends()
  const ime = useImeEnter()
  const search = useSettings((state) => state.search)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const togglesRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const toggles = togglesRef.current
    if (!toggles) {
      return
    }

    const updateLabels = () => {
      toggles.classList.remove(styles.collapsedToggles)
      toggles.classList.toggle(styles.collapsedToggles, toggles.scrollWidth > toggles.clientWidth)
    }

    updateLabels()
    const observer = new ResizeObserver(updateLabels)
    observer.observe(toggles)
    return () => observer.disconnect()
  }, [t])

  /**
   * 当前模型不接受图片时立刻说清楚，别等发送后由服务端拒绝；同一批里的非图片文件照常放行。
   * 选文件、拖拽、粘贴、相册四条入口最终都走这里。
   */
  const rejectsImages = (files: File[]): boolean => {
    const model = findModel(sessionPrefsFor(sessionId).model)
    if (acceptsImages(model) || !files.some((file) => isImage(resolveMimeType(file)))) {
      return false
    }
    showToast({
      key: 'modelImageUnsupported',
      params: { model: model?.name ?? model?.id ?? '' },
      type: 'error',
    })
    return true
  }
  const acceptFiles = (files: File[]) => {
    if (files.length === 0 || useChatStore.getState().importingHistory || !ensureApiKey()) {
      return
    }
    if (rejectsImages(files)) {
      return
    }
    // 校验要读图片的文件头，整条入口是异步的；提示仍在拿到结果后弹
    void addDraftFiles(sessionId, files, useSettings.getState().apiKey ?? '').then((error) => {
      if (error) {
        showToast(error)
      }
    })
  }
  /** 相册取图：拿到 File 后与「选择文件」走同一条校验与上传链；失败要说出来 */
  const openGallery = () => {
    if (importingHistory || !ensureApiKey()) {
      return
    }
    void pickFromGallery(MAX_COUNT - attachments.length)
      .then(acceptFiles)
      .catch((error: unknown) => {
        logDiagnostic(
          'upload',
          `相册取图失败：${error instanceof Error ? error.message : String(error)}`
        )
        showToast({ key: 'photoPickFailed', type: 'error' })
      })
  }
  const retryFile = useCallback(
    (id: string) => {
      if (!useChatStore.getState().importingHistory && ensureApiKey()) {
        retryDraftAttachment(sessionId, id, useSettings.getState().apiKey ?? '')
      }
    },
    [sessionId]
  )
  const removeFile = useCallback(
    (id: string) => {
      if (!useChatStore.getState().importingHistory) {
        removeDraftAttachment(sessionId, id)
      }
    },
    [sessionId]
  )
  const dragging = useFileDrop(acceptFiles)

  /** 转写结果插入到光标处，并把光标移到插入内容之后 */
  const voice = useVoiceInput((transcript) => {
    const textarea = textareaRef.current
    const current = getDraft(sessionId).text
    const start = textarea?.selectionStart ?? current.length
    const end = textarea?.selectionEnd ?? current.length
    setText(current.slice(0, start) + transcript + current.slice(end))
    requestAnimationFrame(() => {
      textarea?.focus({ preventScroll: true })
      textarea?.setSelectionRange(start + transcript.length, start + transcript.length)
    })
  })

  // 欢迎页导入后会话 ID 不变，不能依赖卸载取消语音；订阅开始事件也覆盖快速完成的导入。
  const cancelVoice = voice.cancel
  useEffect(
    () =>
      useChatStore.subscribe((state, previous) => {
        if (state.importingHistory && !previous.importingHistory) {
          cancelVoice()
        }
      }),
    [cancelVoice]
  )

  // 移动端录音时用频谱替代输入框内容
  const recording = voice.status === 'recording'

  // 排队、上传中或上传失败的附件都留在输入框，全部上传成功后才能发送
  const canSend = !importingHistory && !streaming && voice.status === 'idle' && draftReady

  const send = () => {
    const draft = getDraft(sessionId)
    if (useChatStore.getState().importingHistory || voice.status !== 'idle') {
      return
    }
    if (!prepareDraftMessage(draft, useUploads.getState().tasks)) {
      // 最容易被当成「点了没反应」的一条：附件还在传、或草稿其实没有内容。
      // 以前这里是静默 return，用户只能一遍遍点。
      logDiagnostic('send', '草稿未就绪（可能附件仍在上传）')
      showToast({ key: 'chatInputNotReady', type: 'error' })
      return
    }
    // 文本与上传完成态由提交动作读取最新快照，不使用上一次渲染的草稿。
    if (!ensureApiKey()) {
      logDiagnostic('send', '未填写 API Key，已打开设置')
      return
    }
    if (!sendMessage(sessionId)) {
      logDiagnostic('send', 'sendMessage 拒绝：当前会话正在生成或状态不允许')
      showToast({ key: 'chatInputBlocked', type: 'error' })
      return
    }
    stopReadAloud()
    if (isMobile) {
      textareaRef.current?.blur()
    } else {
      textareaRef.current?.focus()
    }
  }

  return (
    <div
      className={clsx(styles.wrapper, sessionId === null ? styles.home : styles.session)}
      data-composer=""
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          textareaRef.current?.focus({ preventScroll: true })
        }
      }}
    >
      <DraftAttachments items={attachments} onRetry={retryFile} onRemove={removeFile} />
      <div className={styles.textareaWrapper}>
        <textarea
          ref={textareaRef}
          className={clsx(styles.textarea, recording && isMobile && styles.textareaHidden)}
          placeholder={t('chatInputPlaceholderChat')}
          rows={2}
          // 移动端与触屏设备不自动聚焦：脚本聚焦弹不出键盘，只会把输入框摆在「已聚焦」状态
          autoFocus={!isMobile && !touchFirst}
          // 键盘上那个键的图标与真实行为对齐：桌面显示「发送」，手指输入显示「换行」
          enterKeyHint={entersToSend ? 'send' : 'enter'}
          disabled={importingHistory}
          value={text}
          onChange={(event) => setText(event.target.value)}
          // 键盘相关的诊断留痕：真机上键盘被关掉时，能分清是浏览器失焦还是引擎主动失焦
          onFocus={() => logDiagnostic('focus', '输入框获得焦点')}
          onBlur={() => logDiagnostic('focus', '输入框失焦')}
          onCompositionStart={ime.onCompositionStart}
          onCompositionEnd={ime.onCompositionEnd}
          onMouseDown={(event) => {
            // 只有 Apple 触屏需要这段：手动聚焦是为了避免 Safari 把整页滚到输入框位置。
            // Android 交回浏览器原生聚焦——手动 focus + preventDefault 会绕开原生路径，
            // 是软键盘「弹一下又收回去」的可疑来源之一。
            if (
              isAppleTouch() &&
              event.button === 0 &&
              document.activeElement !== event.currentTarget
            ) {
              event.preventDefault()
              event.currentTarget.focus({ preventScroll: true })
            }
          }}
          onKeyDown={(event) => {
            if (ime.claims(event)) {
              return
            }
            if (event.key !== 'Enter' || event.shiftKey) {
              return
            }
            if (!entersToSend) {
              // 手指输入的设备：回车就是换行。空框上不插入看不见的换行，免得发送键一直是灰的
              if (text === '') {
                event.preventDefault()
              }
              return
            }
            event.preventDefault()
            send()
          }}
          onPaste={(event) => {
            const files = Array.from(event.clipboardData.files)
            if (files.length > 0) {
              event.preventDefault()
              acceptFiles(files)
            }
          }}
        />
        {recording && isMobile ? <Spectrum getAnalyser={voice.getAnalyser} /> : null}
        <div className={styles.mirror} aria-hidden>
          {`${text}\n`}
        </div>
      </div>
      <div className={styles.functionRow}>
        {/* 模型与思考深度、智能搜索开关，tooltip 在按钮上方 */}
        <div ref={togglesRef} className={styles.toggles}>
          <ModelPicker sessionId={sessionId} />
          <Tooltip content={t('deactivatedSearchTooltip')}>
            <button
              type="button"
              className={clsx(styles.toggle, search && styles.selected)}
              aria-label={t('search')}
              aria-pressed={search}
              onClick={() => setSearch(!search)}
            >
              <IconGlobeLanguageOutline14 />
              <span className={styles.toggleLabel}>{t('search')}</span>
            </button>
          </Tooltip>
        </div>
        <div className={styles.right}>
          <VoiceButton
            status={voice.status}
            disabled={!voice.available}
            seconds={voice.seconds}
            onClick={() => {
              if (
                voice.status !== 'idle' ||
                (!useChatStore.getState().importingHistory && ensureApiKey())
              ) {
                void voice.toggle()
              }
            }}
          />
          {isNativeApp() ? (
            // 原生壳里两个入口：系统相册只把用户挑中的那几张交给应用，不需要整库访问权
            <Menu
              options={[
                {
                  key: 'gallery',
                  label: t('pickFromGallery'),
                  icon: <IconImageOutline16 />,
                  onSelect: openGallery,
                },
                {
                  key: 'file',
                  label: t('pickFromFile'),
                  icon: <IconPaperclipOutline16 />,
                  onSelect: () => fileInputRef.current?.click(),
                },
              ]}
            >
              {({ toggle }) => (
                <IconButton
                  size="m"
                  tone="primary"
                  icon={<IconPaperclipOutline16 />}
                  tooltip={t('uploadFile')}
                  disabled={importingHistory}
                  onClick={() => ensureApiKey() && toggle()}
                />
              )}
            </Menu>
          ) : (
            <IconButton
              size="m"
              tone="primary"
              icon={<IconPaperclipOutline16 />}
              tooltip={t('uploadFile')}
              disabled={importingHistory}
              onClick={() => ensureApiKey() && fileInputRef.current?.click()}
            />
          )}
          <input
            ref={fileInputRef}
            type="file"
            multiple
            hidden
            accept={ACCEPT}
            onChange={(event) => {
              acceptFiles(Array.from(event.target.files ?? []))
              event.target.value = ''
            }}
          />
          {streaming && sessionId ? (
            <button
              type="button"
              className={styles.sendButton}
              aria-label={t('chatInputStopButtonTooltip')}
              onClick={() => {
                stopReadAloud()
                stopReply(sessionId)
              }}
            >
              <IconStopFill16 />
            </button>
          ) : (
            <button
              type="button"
              className={clsx(styles.sendButton, !canSend && styles.disabled)}
              aria-label={t('send')}
              aria-disabled={!canSend}
              onClick={send}
            >
              <IconSendOutline16 />
            </button>
          )}
        </div>
      </div>
      {dragging ? <DragMask /> : null}
    </div>
  )
}
