import clsx from 'clsx'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslate, type TranslationKey } from '../../i18n/index.js'
import { resetSessionPrefs, setSessionPrefs, useChatStore } from '../../services/chat/store.js'
import {
  clampEffort,
  effortChipActive,
  effectivePrefs,
  modelLabel,
  pickEffortLevels,
  resolveEffortOnModelSwitch,
} from '../../services/models/parse.js'
import { useModels } from '../../services/models/store.js'
import { EFFORT_MODES, type EffortMode, type ModelInfo } from '../../services/models/types.js'
import { resolveSampling } from '../../services/sampling.js'
import { setModelEffort, useSettings } from '../../services/settings.js'
import { useAnchoredPosition, useDismiss } from '../base/anchored.js'
import { IconCheckOutline16 } from '../base/icons.js'
import styles from './ModelPicker.module.css'

/** 四档的文案；顺序与 EFFORT_MODES 一致 */
const EFFORT_LABELS: Record<EffortMode, TranslationKey> = {
  off: 'effortOff',
  low: 'effortLow',
  high: 'effortHigh',
  max: 'effortMax',
}

/** 采样参数的一档：undefined 跟随默认、null 服务端默认、数字自定义 */
type SamplingState = 'follow' | 'default' | 'custom'

/** 三档的文案；数组顺序即按钮排列顺序 */
const SAMPLING_STATES: readonly { state: SamplingState; label: TranslationKey }[] = [
  { state: 'follow', label: 'samplingFollowDefault' },
  { state: 'default', label: 'samplingServerDefault' },
  { state: 'custom', label: 'samplingCustom' },
]

/** 没设过值直接点「自定义」时的落点，取中性值：只换档位，不换行为 */
const SAMPLING_NEUTRAL = 1

/** 模型短名：接口没给 name 时退回 id，窄屏由 CSS 截断 */
const modelName = (model: ModelInfo | undefined) => model?.name ?? model?.id ?? ''

/**
 * 输入框左下角的「模型 · 档位」按钮，点开是这一轮的模型与思考深度选择。
 * 选择存在会话上（prefs），新对话先落在 draftPrefs 上，首条消息建会话时并进去。
 */
export const ModelPicker = ({ sessionId }: { sessionId: string | null }) => {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const models = useModels((state) => state.models)
  const defaultModel = useSettings((state) => state.model)
  const defaultEffort = useSettings((state) => state.effort)
  const defaultSampling = useSettings((state) => state.sampling)
  const effortByModel = useSettings((state) => state.effortByModel)
  // prefs 对象在流式更新里保持同一引用，不会因为消息刷新而重渲染
  const prefs = useChatStore((state) =>
    sessionId === null ? state.draftPrefs : state.sessionCache[sessionId]?.prefs
  )
  const wantedModel = prefs?.model ?? defaultModel
  const current = models.find((model) => model.id === wantedModel)
  const effective = effectivePrefs(
    prefs,
    { model: defaultModel, effort: defaultEffort, effortByModel, sampling: defaultSampling },
    current
  )
  // 「跟随默认」实际会落到哪一档：默认模型自己记住的档位优先于全局默认
  const followModel = models.find((model) => model.id === defaultModel)
  const followEffort = clampEffort(
    effortByModel[defaultModel] ?? defaultEffort,
    followModel
  )
  const levels = pickEffortLevels(current)
  const overridden = Boolean(prefs?.model || prefs?.effort)
  const sessionSampling = prefs?.sampling
  const resolvedSampling = resolveSampling(sessionSampling, defaultSampling)
  const samplingState = (value: number | null | undefined) =>
    value === undefined ? 'follow' : value === null ? 'default' : 'custom'
  const setSamplingField = (key: 'temperature' | 'topP', value: number | null | undefined) => {
    setSessionPrefs(sessionId, { sampling: { ...sessionSampling, [key]: value } })
  }
  // 只动点名的那一项：「跟随默认」清掉会话覆盖，「服务端默认」写 null，「自定义」落到当前解析值
  const chooseSampling = (key: 'temperature' | 'topP', state: SamplingState) => {
    if (state === 'custom') {
      setSamplingField(key, resolvedSampling[key] ?? SAMPLING_NEUTRAL)
      return
    }
    setSamplingField(key, state === 'follow' ? undefined : null)
  }
  const active = effortChipActive(effective.effort)
  const close = () => setOpen(false)
  // 输入区在屏幕底部，优先向上展开。高度上限交给 CSS，定位走按实际尺寸摆放 + 水平收口的分支
  const { anchorRef, floatingRef, position } = useAnchoredPosition<HTMLButtonElement, HTMLDivElement>(
    open,
    { side: 'top', align: 'start', offset: 6 }
  )
  useDismiss(open, [anchorRef, floatingRef], close)

  const chooseModel = (next: ModelInfo) => {
    const effort = resolveEffortOnModelSwitch(next, effortByModel, defaultEffort)
    setSessionPrefs(sessionId, { model: next.id, effort })
    setModelEffort(next.id, effort)
  }

  const chooseEffort = (mode: EffortMode) => {
    setSessionPrefs(sessionId, { effort: mode })
    setModelEffort(effective.model, mode)
  }

  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        className={clsx(styles.chip, active && styles.selected)}
        aria-label={t('modelChipLabel')}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-role="model-chip"
        data-model={effective.model}
        data-effort={effective.effort}
        onClick={() => setOpen((value) => !value)}
      >
        <span className={styles.name}>{modelLabel(current, wantedModel)}</span>
        <span className={styles.effort}>· {t(EFFORT_LABELS[effective.effort])}</span>
      </button>
      {open
        ? createPortal(
            <div
              ref={floatingRef}
              className={styles.card}
              style={position ?? undefined}
              role="dialog"
              aria-label={t('modelPickerTitle')}
            >
              <p className={styles.hint}>
                {overridden
                  ? t('modelPickerOverridden')
                  : t('modelPickerFollowDefault', {
                      model: modelName(followModel) || defaultModel,
                      effort: t(EFFORT_LABELS[followEffort]),
                    })}
              </p>
              <p className={styles.title}>{t('modelPickerTitle')}</p>
              {models.length === 0 ? (
                <p className={styles.empty}>{t('modelPickerLoading')}</p>
              ) : (
                <div className={styles.list} role="radiogroup" aria-label={t('modelPickerTitle')}>
                  {models.map((model) => (
                    <button
                      key={model.id}
                      type="button"
                      role="radio"
                      aria-checked={model.id === effective.model}
                      className={styles.item}
                      onClick={() => chooseModel(model)}
                    >
                      <span className={styles.itemText}>{modelName(model)}</span>
                      {model.id === effective.model ? <IconCheckOutline16 /> : null}
                    </button>
                  ))}
                </div>
              )}
              <p className={styles.title}>{t('modelPickerEffortTitle')}</p>
              {levels.length === 0 ? <p className={styles.hint}>{t('modelPickerEffortHint')}</p> : null}
              <div className={styles.effortList} role="radiogroup" aria-label={t('modelPickerEffortTitle')}>
                {EFFORT_MODES.map((mode) => {
                  const supported = mode === 'off' || levels.includes(mode)
                  return (
                    <button
                      key={mode}
                      type="button"
                      role="radio"
                      aria-checked={effective.effort === mode}
                      className={clsx(styles.effortItem, effective.effort === mode && styles.selected)}
                      disabled={!supported}
                      onClick={() => chooseEffort(mode)}
                    >
                      {t(EFFORT_LABELS[mode])}
                    </button>
                  )
                })}
              </div>
              <p className={styles.title}>{t('samplingTitle')}</p>
              {(
                [
                  ['temperature', 'samplingTemperature', 0, 2],
                  ['topP', 'samplingTopP', 0.05, 1],
                ] as const
              ).map(([key, label, min, max]) => {
                const state = samplingState(sessionSampling?.[key])
                const resolved = resolvedSampling[key]
                return (
                  <div key={key} className={styles.samplingRow}>
                    <div className={styles.samplingHead}>
                      <span className={styles.samplingLabel}>{t(label)}</span>
                      <div
                        className={styles.samplingModes}
                        role="radiogroup"
                        aria-label={t(label)}
                      >
                        {SAMPLING_STATES.map((option) => (
                          <button
                            key={option.state}
                            type="button"
                            role="radio"
                            aria-checked={state === option.state}
                            className={clsx(
                              styles.effortItem,
                              styles.samplingMode,
                              state === option.state && styles.selected
                            )}
                            onClick={() => chooseSampling(key, option.state)}
                          >
                            {t(option.label)}
                          </button>
                        ))}
                      </div>
                    </div>
                    {state === 'custom' ? (
                      <div className={styles.samplingSlider}>
                        <input
                          className={styles.samplingRange}
                          type="range"
                          min={min}
                          max={max}
                          step={0.05}
                          aria-label={t(label)}
                          value={resolved ?? min}
                          onChange={(event) =>
                            setSamplingField(key, Number(event.target.value))
                          }
                        />
                        <span className={styles.samplingValue}>
                          {(resolved ?? min).toFixed(2)}
                        </span>
                      </div>
                    ) : null}
                  </div>
                )
              })}
              <button
                type="button"
                className={styles.reset}
                disabled={!overridden}
                onClick={() => resetSessionPrefs(sessionId)}
              >
                {t('modelPickerReset')}
              </button>
            </div>,
            document.body
          )
        : null}
    </>
  )
}
