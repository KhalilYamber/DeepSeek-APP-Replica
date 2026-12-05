import { useEffect, useRef } from 'react'
import { useTranslate, type TranslationKey } from '../../i18n/index.js'
import { useSettings } from '../../services/settings.js'
import { Button } from '../base/Button.js'
import { Modal } from '../base/Modal.js'
import { en as enHelp, zh as zhHelp } from './helpContent.js'
import {
  closeSettingsHelp,
  openSettingsHelp,
  useSettingsHelp,
  type SettingsHelpTopic,
} from './settingsHelpState.js'
import styles from './Settings.module.css'

/** 弹窗标题与问号的无障碍名称：采样那个用「采样参数说明」，其余用主题标题 */
const TITLES: Record<SettingsHelpTopic, TranslationKey> = {
  thinking: 'helpThinkingTitle',
  sampling: 'helpSamplingTitle',
  temperature: 'helpTemperatureTitle',
  topP: 'helpTopPTitle',
}

const LABELS: Record<SettingsHelpTopic, TranslationKey> = {
  thinking: 'helpThinkingTitle',
  sampling: 'samplingHelp',
  temperature: 'helpTemperatureTitle',
  topP: 'helpTopPTitle',
}

/**
 * 最近一次打开帮助的入口按钮。
 *
 * 按钮分散在三个组件里，弹窗在设置页末尾；关掉之后要把焦点还回去，
 * 跨组件只能借这个模块级引用传一手。设置页本身不卸载，滚动位置自然保留。
 */
let lastTrigger: HTMLButtonElement | null = null

/** 圆圈问号：与标签同一行，点击区域 32×32 起 */
export const SettingsHelpButton = ({ topic }: { topic: SettingsHelpTopic }) => {
  const t = useTranslate()
  const button = useRef<HTMLButtonElement>(null)
  return (
    <button
      ref={button}
      type="button"
      className={styles.helpButton}
      aria-label={t(LABELS[topic])}
      title={t(LABELS[topic])}
      onClick={() => {
        lastTrigger = button.current
        openSettingsHelp(topic)
      }}
    >
      <span aria-hidden="true">?</span>
    </button>
  )
}

/**
 * 帮助弹窗：叠在设置之上，Esc 与返回键都先关这一层。
 * 正文按段落与列表排，超长时正文区自己滚动，标题与关闭按钮留在原处。
 */
export const HelpDialog = () => {
  const t = useTranslate()
  const locale = useSettings((state) => state.locale)
  const topic = useSettingsHelp((state) => state.topic)

  useEffect(() => {
    if (topic === null && lastTrigger?.isConnected) {
      lastTrigger.focus()
    }
  }, [topic])

  // 帮助状态在全局 store 里，不随组件卸载一起消失：设置页整个关掉时顺手清掉，
  // 免得下次打开设置又弹出上一次的帮助
  useEffect(
    () => () => {
      if (useSettingsHelp.getState().topic !== null) {
        closeSettingsHelp()
      }
    },
    []
  )

  if (topic === null) {
    return null
  }

  const blocks = (locale === 'en-US' ? enHelp : zhHelp)[topic]

  return (
    <Modal
      title={t(TITLES[topic])}
      closable
      className={styles.helpDialog}
      mainClassName={styles.helpDialogMain}
      onClose={closeSettingsHelp}
      footer={
        <Button variant="outlined" onClick={closeSettingsHelp}>
          {t('helpClose')}
        </Button>
      }
    >
      <div className={styles.helpBody}>
        {blocks.map((block, index) => (
          <section key={index} className={styles.helpSection}>
            {block.heading ? <h3 className={styles.helpHeading}>{block.heading}</h3> : null}
            {block.paragraphs?.map((text) => (
              <p key={text} className={styles.helpParagraph}>
                {text}
              </p>
            ))}
            {block.bullets ? (
              <ul className={styles.helpList}>
                {block.bullets.map((text) => (
                  <li key={text}>{text}</li>
                ))}
              </ul>
            ) : null}
          </section>
        ))}
      </div>
    </Modal>
  )
}
