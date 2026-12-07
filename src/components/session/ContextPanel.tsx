import { useTranslate } from '../../i18n/index.js'
import {
  applyCompactionDraft,
  cancelCompaction,
  compactSession,
  discardCompactionDraft,
  undoCompaction,
  useChatStore,
} from '../../services/chat/store.js'
import { formatPercent, formatTokens } from '../../services/contextUsage.js'
import { useSettings } from '../../services/settings.js'
import { Button } from '../base/Button.js'
import { Modal } from '../base/Modal.js'
import { closeContextPanel, useContextPanel } from './contextPanelState.js'
import { useContextWindowUsage } from './useContextWindowUsage.js'
import styles from './ContextPanel.module.css'

/** 圆环详情：一份占用读数、压缩入口、摘要预览与应用/撤销 */
export const ContextPanel = () => {
  const t = useTranslate()
  const sessionId = useContextPanel((state) => state.sessionId)
  const session = useChatStore((state) =>
    sessionId ? state.sessionCache[sessionId] : undefined
  )
  const compacting = useChatStore((state) =>
    sessionId ? state.compacting[sessionId] === true : false
  )
  const draft = useChatStore((state) =>
    sessionId ? state.compactionDrafts[sessionId] : undefined
  )
  const error = useChatStore((state) =>
    sessionId ? state.compactionError[sessionId] : null
  )
  const streaming = useChatStore((state) =>
    sessionId ? Boolean(state.streaming[sessionId]) : false
  )
  const apiKey = useSettings((state) => state.apiKey)
  const { used, limit, percent, limitLoading, compaction } = useContextWindowUsage(session)

  if (!sessionId || !session) {
    return null
  }

  const limitText = limit === null ? null : formatTokens(limit)
  const usedText = used === null ? null : formatTokens(used)
  const percentText = percent === null ? null : formatPercent(percent)
  const capacityText = limitText ?? (limitLoading ? '…' : t('contextPanelUnknown'))
  const hidden = Boolean(session.compaction && !compaction)
  const errorText =
    error === 'notEnough'
      ? t('contextPanelErrorNotEnough')
      : error === 'noKey'
        ? t('contextPanelNoKey')
        : error
          ? t('contextPanelGenerateFailed', { message: error })
          : null

  return (
    <Modal
      title={t('contextPanelTitle')}
      closable
      onClose={closeContextPanel}
      className={styles.panel}
      mainClassName={styles.main}
    >
      <div className={styles.body}>
        <div className={styles.hero} data-role="context-hero">
          {percentText !== null && usedText !== null && limitText !== null ? (
            <>
              <span className={styles.percent} data-role="context-percent">
                {t('contextPanelOccupied', { percent: percentText })}
              </span>
              <span className={styles.used} data-role="context-used">
                {t('contextPanelUsed', { used: usedText, limit: limitText })}
              </span>
            </>
          ) : usedText !== null ? (
            <span className={styles.used} data-role="context-used">
              {t('contextPanelUsed', { used: usedText, limit: capacityText })}
            </span>
          ) : limitText !== null ? (
            <span className={styles.used} data-role="context-capacity">
              {t('contextPanelCapacityPending', { limit: limitText })}
            </span>
          ) : limitLoading ? (
            <span className={styles.used} data-role="context-capacity">
              {t('contextPanelCapacityLoading')}
            </span>
          ) : (
            <span className={styles.used} data-role="context-usage">
              {t('contextPanelUsageAndCapacityPending')}
            </span>
          )}
        </div>

        <section className={styles.compact}>
          <Button
            className={styles.compactButton}
            disabled={!apiKey || streaming || compacting || Boolean(draft)}
            onClick={() => void compactSession(sessionId)}
          >
            {t('compactOldMessages')}
          </Button>
          <p className={styles.desc}>{t('compactOldMessagesDesc')}</p>
          <p className={styles.cost}>{t('compactOldMessagesCost')}</p>
          {streaming ? <p className={styles.status}>{t('contextPanelBusy')}</p> : null}
          {!apiKey ? <p className={styles.status}>{t('contextPanelNoKey')}</p> : null}

          {compaction && !hidden ? (
            <div className={styles.result} data-role="context-applied">
              <span>{t('contextPanelApplied', { rounds: compaction.rounds })}</span>
              <button
                type="button"
                className={styles.link}
                onClick={() => undoCompaction(sessionId)}
              >
                {t('contextPanelUndo')}
              </button>
            </div>
          ) : null}
          {hidden ? (
            <div className={styles.result} data-role="context-hidden">
              <span>{t('contextPanelCompactionHidden')}</span>
              <button
                type="button"
                className={styles.link}
                onClick={() => undoCompaction(sessionId)}
              >
                {t('contextPanelUndo')}
              </button>
            </div>
          ) : null}

          {draft ? (
            <div className={styles.preview} data-role="context-preview">
              <h3 className={styles.previewTitle}>{t('contextPanelPreview')}</h3>
              <pre className={styles.summary}>{draft.summary}</pre>
              <div className={styles.actions}>
                <Button onClick={() => applyCompactionDraft(sessionId)}>
                  {t('contextPanelApply')}
                </Button>
                <Button variant="outlined" onClick={() => discardCompactionDraft(sessionId)}>
                  {t('contextPanelDiscard')}
                </Button>
              </div>
            </div>
          ) : compacting ? (
            <div className={styles.actions}>
              <span className={styles.status} data-role="context-generating">
                {t('contextPanelGenerating')}
              </span>
              <Button variant="outlined" onClick={() => cancelCompaction(sessionId)}>
                {t('contextPanelCancel')}
              </Button>
            </div>
          ) : errorText ? (
            <p className={styles.error} data-role="context-error">
              {errorText}
            </p>
          ) : null}
        </section>
      </div>
    </Modal>
  )
}
