import { useState } from 'react'
import { Button } from '../base/Button.js'
import { IconEditOutline16 } from '../base/icons.js'
import { useSettings } from '../../services/settings.js'
import { useIsMobile } from '../../app/viewport.js'
import { IconButton } from '../base/IconButton.js'
import { useImeEnter } from '../base/useImeEnter.js'
import type { ConnectionTestFailureCode } from '../../services/api/connectionTest.js'
import { useApiKeyConnectionTest, useApiKeyForm, type ApiKeyTestState } from './useApiKeyForm.js'
import { useTranslate, type TranslationKey } from '../../i18n/index.js'
import styles from './Settings.module.css'

/** API Key 的编辑状态：输入框与移动端底部的「确定」按钮共用 */
export const useApiKeyEditor = () => {
  const apiKey = useSettings((state) => state.apiKey)
  const [editing, setEditing] = useState(false)
  const form = useApiKeyForm(() => setEditing(false))
  return { apiKey, editing, setEditing, form, showInput: !apiKey || editing }
}

type ApiKeyEditor = ReturnType<typeof useApiKeyEditor>

/** 测试失败的原因 → 文案。进行中与成功各自只有一句，不在表里 */
const CONNECTION_ERROR_TEXT: Record<ConnectionTestFailureCode, TranslationKey> = {
  noKey: 'connectionNoKey',
  authFailed: 'connectionAuthFailed',
  forbidden: 'connectionForbidden',
  rateLimited: 'connectionRateLimited',
  serverError: 'connectionServerError',
  network: 'connectionNetworkError',
  invalidResponse: 'connectionInvalidResponse',
  timeout: 'connectionTimeout',
}

/** 按钮上的字随状态走：测试中告知在等，失败后变成可再点一次的「重试」 */
const connectionButtonText = (state: ApiKeyTestState): TranslationKey => {
  if (state.status === 'testing') {
    return 'connectionTesting'
  }
  return state.status === 'error' ? 'connectionRetry' : 'connectionTest'
}

/** 结果行：失败红字，成功与「还没有 Key」灰字；测试中不重复，按钮上已经写着 */
const ConnectionTestStatus = ({ state, canTest }: { state: ApiKeyTestState; canTest: boolean }) => {
  const t = useTranslate()
  if (state.status === 'testing') {
    return null
  }
  if (state.status === 'success') {
    return <div className={styles.description}>{t('connectionSuccess')}</div>
  }
  if (state.status === 'error') {
    return <div className={styles.error}>{t(CONNECTION_ERROR_TEXT[state.code])}</div>
  }
  return canTest ? null : <div className={styles.description}>{t('connectionNoKey')}</div>
}

/** API Key：保存后只显示掩码，点编辑按钮才能重新输入 */
export const ApiKeyField = ({ editor }: { editor: ApiKeyEditor }) => {
  const t = useTranslate()
  const isMobile = useIsMobile()
  const ime = useImeEnter()
  const { apiKey, editing, setEditing, form, showInput } = editor
  // 编辑中测输入框里的值，否则测已保存的 Key；编辑内容为空时没有可测对象，按钮禁用
  const targetKey = apiKey && !editing ? apiKey : form.value.trim()
  const test = useApiKeyConnectionTest(targetKey)

  return (
    <div className={styles.cell}>
      <div className={styles.apiKey}>
        <div className={styles.label}>{t('apiKeyStart')}</div>
        {apiKey && !editing ? (
          <div className={styles.apiKeySaved}>
            <span className={styles.apiKeyMask}>{'*'.repeat(apiKey.length)}</span>
            <IconButton
              tone="primary"
              icon={<IconEditOutline16 />}
              tooltip={t('apiKeyEdit')}
              onClick={() => setEditing(true)}
            />
          </div>
        ) : (
          <div className={styles.apiKeyInput}>
            <input
              type="password"
              placeholder={t('apiKeyPlaceholder')}
              autoComplete="off"
              spellCheck={false}
              // 移动端打开设置时不弹键盘，点编辑后才聚焦
              autoFocus={!isMobile || editing}
              value={form.value}
              onChange={(event) => form.setValue(event.target.value)}
              onCompositionStart={ime.onCompositionStart}
              onCompositionEnd={ime.onCompositionEnd}
              onKeyDown={(event) => {
                if (ime.claims(event)) {
                  return
                }
                if (event.key === 'Enter') {
                  void form.submit()
                }
              }}
              onBlur={() => {
                // 修改时没输入就离开，回到已保存的状态
                if (apiKey && !form.value.trim()) {
                  setEditing(false)
                }
              }}
            />
            {!isMobile && form.value.trim() ? (
              <>
                <span className={styles.divider} />
                <button
                  type="button"
                  className={styles.confirm}
                  disabled={form.verifying}
                  // 保持输入框焦点
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => void form.submit()}
                >
                  {form.verifying ? t('apiKeyVerifying') : t('confirm')}
                </button>
              </>
            ) : null}
          </div>
        )}
        <div className={styles.row}>
          <Button
            variant="outlined"
            size="s"
            // 没有可测的 Key 时禁用；测试中禁用，避免连点并发
            disabled={!test.canTest || test.state.status === 'testing'}
            onClick={() => void test.start()}
          >
            {t(connectionButtonText(test.state))}
          </Button>
        </div>
        <ConnectionTestStatus state={test.state} canTest={test.canTest} />
        {showInput && form.error ? <div className={styles.error}>{form.error}</div> : null}
      </div>
    </div>
  )
}

/** 移动端：输入 API Key 时在选项下方显示整行「确定」 */
export const ApiKeyConfirm = ({ editor: { showInput, form } }: { editor: ApiKeyEditor }) => {
  const t = useTranslate()
  return showInput && form.value.trim() ? (
    <button
      type="button"
      className={styles.mobileConfirm}
      disabled={form.verifying}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => void form.submit()}
    >
      {form.verifying ? t('apiKeyVerifying') : t('confirm')}
    </button>
  ) : null
}
