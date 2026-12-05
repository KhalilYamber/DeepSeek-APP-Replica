import { useState } from 'react'

import { useTranslate } from '../../i18n/index.js'
import { getVisibleMessages } from '../../services/chat/branches.js'
import {
  applyCompactionDraft,
  cancelCompaction,
  compactSession,
  discardCompactionDraft,
  undoCompaction,
  useChatStore,
} from '../../services/chat/store.js'
import {
  budgetModelId,
  formatTokens,
  latestUsageReply,
  percentOf,
  usedTokens,
  usageStaleAfterCompaction,
} from '../../services/contextUsage.js'
import { useModels } from '../../services/models/store.js'
import { useSettings } from '../../services/settings.js'
import { Button } from '../base/Button.js'
import { Modal } from '../base/Modal.js'
import { useContextPanel } from './contextPanelState.js'
import styles from './ContextPanel.module.css'

const Row = ({ label, value }: { label: string; value: string }) => (
  <div className={styles.row}>
    <span>{label}</span>
    <span>{value}</span>
  </div>
)

/** 圆环详情：用量、压缩入口、摘要预览、应用与撤销 */
export const ContextPanel = () => {
  const t = useTranslate()
  const sessionId = useContextPanel((state) => state.sessionId)
  const close = useContextPanel((state) => state.close)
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
  const models = useModels((state) => state.models)
  const apiKey = useSettings((state) => state.apiKey)
  const defaultModel = useSettings((state) => state.model)
  const [confirming, setConfirming] = useState(false)

  if (!sessionId || !session) {
    return null
  }

  const visible = getVisibleMessages(session)
  const usageReply = latestUsageReply(visible)
  const usage = usageReply?.usage
  const last = visible.at(-1)
  const selectedModel = session.prefs?.model ?? defaultModel
  const modelId = budgetModelId(selectedModel, last?.role === 'assistant' ? last : undefined)
  const model = models.find((item) => item.id === modelId)
  const limit = model?.contextWindow ?? null
  const reserved = model?.maxOutputTokens ?? null
  const used = usage ? usedTokens(usage) : 0
  const percent = usage && limit && reserved ? percentOf(used, limit, reserved) : null
  const stale = session.compaction
    ? usageStaleAfterCompaction(usageReply, session.compaction)
    : false

  const errorText =
    error === 'noKey'
      ? t('contextPanelErrorNoKey')
      : error === 'notEnough'
        ? t('contextPanelErrorNotEnough')
        : error

  const onClose = () => {
    if (compacting) {
      cancelCompaction(sessionId)
    }
    setConfirming(false)
    close()
  }

  return (
    <Modal title={t('contextPanelTitle')} closable onClose={onClose}>
      <div className={styles.body}>
        <div className={styles.rows}>
          <Row
            label={t('contextPanelPercent')}
            value={
              stale
                ? t('usagePendingCompaction')
                : percent === null
                  ? '--'
                  : `${percent}%`
            }
          />
          <Row label={t('contextPanelUsed')} value={formatTokens(used)} />
          <Row label={t('contextPanelLimit')} value={limit ? formatTokens(limit) : '--'} />
          <Row
            label={t('contextPanelReserved')}
            value={reserved ? formatTokens(reserved) : '--'}
          />
          <Row
            label={t('contextPanelBudget')}
            value={limit && reserved ? formatTokens(limit - reserved) : '--'}
          />
        </div>

        {session.compaction ? (
          <p className={styles.note}>
            {t('contextPanelApplied', { rounds: session.compaction.rounds })}
          </p>
        ) : null}

        {draft ? (
          <>
            <h3 className={styles.subtitle}>{t('contextPanelPreview')}</h3>
            <pre className={styles.summary}>{draft.summary}</pre>
            <div className={styles.actions}>
              <Button onClick={() => applyCompactionDraft(sessionId)}>
                {t('contextPanelApply')}
              </Button>
              <Button variant="outlined" onClick={() => discardCompactionDraft(sessionId)}>
                {t('contextPanelDiscard')}
              </Button>
            </div>
          </>
        ) : compacting ? (
          <>
            <p className={styles.note}>{t('contextPanelGenerating')}</p>
            <div className={styles.actions}>
              <Button variant="outlined" onClick={() => cancelCompaction(sessionId)}>
                {t('contextPanelCancel')}
              </Button>
            </div>
          </>
        ) : confirming ? (
          <>
            <p className={styles.note}>{t('contextPanelConfirmBody')}</p>
            <div className={styles.actions}>
              <Button
                onClick={() => {
                  setConfirming(false)
                  void compactSession(sessionId)
                }}
              >
                {t('contextPanelConfirm')}
              </Button>
              <Button variant="outlined" onClick={() => setConfirming(false)}>
                {t('contextPanelCancel')}
              </Button>
            </div>
          </>
        ) : (
          <>
            <p className={styles.note}>{t('contextPanelCompactDesc')}</p>
            {streaming ? <p className={styles.note}>{t('contextPanelBusy')}</p> : null}
            <div className={styles.actions}>
              <Button
                disabled={!apiKey || streaming}
                onClick={() => setConfirming(true)}
              >
                {t('contextPanelCompact')}
              </Button>
              {session.compaction ? (
                <Button variant="outlined" onClick={() => undoCompaction(sessionId)}>
                  {t('contextPanelUndo')}
                </Button>
              ) : null}
            </div>
          </>
        )}

        {!apiKey ? <p className={styles.note}>{t('contextPanelNoKey')}</p> : null}
        {!usage ? <p className={styles.note}>{t('contextPanelNoUsage')}</p> : null}
        {session.compaction && !usage ? (
          <p className={styles.note}>{t('contextPanelPendingUsage')}</p>
        ) : null}
        {stale ? <p className={styles.note}>{t('contextPanelPendingUsage')}</p> : null}
        {errorText ? <p className={styles.error}>{errorText}</p> : null}
      </div>
    </Modal>
  )
}
