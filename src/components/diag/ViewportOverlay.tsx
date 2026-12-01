import { useEffect, useRef, useState } from 'react'
import { getViewportSnapshot } from '../../app/viewport/engine.js'
import { useTranslate } from '../../i18n/index.js'

/** 「键盘弹着，但焦点那个输入框没落在可见区域里」——就是作者说的「输入框被往上顶」那一刻 */
const isInputOutOfView = () => {
  const field = document.activeElement as HTMLElement | null
  const vv = window.visualViewport
  if (!field || !vv) {
    return false
  }
  if (field.tagName !== 'TEXTAREA' && field.tagName !== 'INPUT') {
    return false
  }
  if (window.innerHeight - vv.height <= 120) {
    return false
  }
  const rect = field.getBoundingClientRect()
  const visibleTop = vv.offsetTop
  const visibleBottom = visibleTop + vv.height
  return rect.bottom > visibleBottom + 8 || rect.top < visibleTop - 8
}

const readLines = () => {
  const vv = window.visualViewport
  const frame = document.querySelector('[data-app-frame]') as HTMLElement | null
  const field = document.activeElement as HTMLElement | null
  const rect =
    field && (field.tagName === 'TEXTAREA' || field.tagName === 'INPUT')
      ? field.getBoundingClientRect()
      : null
  const snapshot = getViewportSnapshot()
  const style = frame ? getComputedStyle(frame) : null
  const decision = snapshot?.decision
  return [
    `inner=${window.innerHeight} vv=${vv ? Math.round(vv.height) : '无'} offTop=${vv ? Math.round(vv.offsetTop) : '无'} scale=${vv ? vv.scale.toFixed(2) : '无'}`,
    `frame height=${frame ? frame.style.height || '（无内联）' : '未找到'} top=${style?.top ?? '?'} pos=${style?.position ?? '?'}`,
    `mode=${decision?.mode ?? '还没跑过'}${decision?.lift ? ` lift=${decision.lift}` : ''} 标定=${snapshot?.calibration ?? 'unknown'}`,
    `focus=${field?.tagName ?? 'none'}${rect ? ` 输入框 top=${Math.round(rect.top)} bottom=${Math.round(rect.bottom)}` : ''}`,
  ]
}

/**
 * 视口自诊浮层。三个入口：
 * 1. 地址里带 `#kbdiag`；
 * 2. **自动**——检测到「键盘弹着、但焦点输入框不在可见区域内」时自己弹出并冻结读数；
 * 3. **长按页脚那行「内容由 AI 生成」**（900ms）——微信里改地址等于重新打开页面，
 *    必须有一个不刷新的入口，出事时才能把当场数字留下来。
 */
export const ViewportOverlay = () => {
  const t = useTranslate()
  const [open, setOpen] = useState(() => window.location.hash === '#kbdiag')
  const [lines, setLines] = useState<string[]>([])
  const [snapshots, setSnapshots] = useState<string[]>([])
  const frozen = useRef(false)
  const strikes = useRef(0)

  useEffect(() => {
    const onHash = () => setOpen(window.location.hash === '#kbdiag')
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  // 长按页脚提示文字 900ms 打开：手机上没有别的免刷新入口
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null
      if (!target || target.textContent !== t('contentCaveat')) {
        return
      }
      const timer = window.setTimeout(() => {
        setOpen(true)
        setLines(readLines())
      }, 900)
      const cancel = () => {
        window.clearTimeout(timer)
        window.removeEventListener('pointerup', cancel)
        window.removeEventListener('pointercancel', cancel)
      }
      window.addEventListener('pointerup', cancel)
      window.addEventListener('pointercancel', cancel)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [t])

  useEffect(() => {
    const tick = () => {
      // lift 是「按键盘占位抬输入区」的退路：一旦用上它，就说明宿主上报的平移不可信，
      // 这种状态本身就值得记一笔，所以它也触发自动弹出
      const snapshot = getViewportSnapshot()
      if (snapshot?.decision.mode === 'lift') {
        strikes.current += 1
        if (strikes.current >= 2 && !frozen.current) {
          frozen.current = true
          setSnapshots((prev) => [...prev.slice(-4), readLines().join('\n')])
          setOpen(true)
        }
        return
      }
      if (isInputOutOfView()) {
        strikes.current += 1
        if (strikes.current >= 2 && !frozen.current) {
          frozen.current = true
          setSnapshots((prev) => [...prev.slice(-4), readLines().join('\n')])
          setOpen(true)
        }
        return
      }
      strikes.current = 0
      frozen.current = false
      if (open) {
        setLines(readLines())
      }
    }
    const timer = window.setInterval(tick, 500)
    return () => window.clearInterval(timer)
  }, [open])

  if (!open) {
    return null
  }

  const copy = (text: string) => {
    try {
      const temp = document.createElement('textarea')
      temp.value = text
      temp.style.cssText = 'position:fixed;top:-1000px;left:0;opacity:0'
      document.body.appendChild(temp)
      temp.select()
      document.execCommand('copy')
      document.body.removeChild(temp)
    } catch {
      // 复制失败不影响读数，用户还能截图
    }
  }

  const buttonStyle = {
    font: 'inherit',
    padding: '4px 9px',
    borderRadius: 6,
    border: '1px solid #666',
    background: '#333',
    color: '#fff',
  } as const

  return (
    <div
      style={{
        position: 'fixed',
        right: 8,
        bottom: 8,
        zIndex: 2147483000,
        width: 'min(340px, calc(100vw - 16px))',
        padding: '8px 10px',
        borderRadius: 10,
        background: 'rgba(20, 22, 26, 0.9)',
        color: '#fff',
        font: '11px/1.5 ui-monospace, Menlo, Consolas, monospace',
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-all',
      }}
    >
      <div style={{ fontWeight: 700, marginBottom: 4 }}>视口读数</div>
      <div>{lines.join('\n')}</div>
      <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
        <button
          type="button"
          onClick={() => setSnapshots((prev) => [...prev.slice(-4), readLines().join('\n')])}
          style={buttonStyle}
        >
          记一笔
        </button>
        <button
          type="button"
          onClick={() => copy([lines.join('\n'), ...snapshots].join('\n---\n'))}
          style={buttonStyle}
        >
          复制
        </button>
        <button
          type="button"
          onClick={() => {
            window.location.hash = ''
            frozen.current = false
            setOpen(false)
          }}
          style={buttonStyle}
        >
          关掉
        </button>
      </div>
      {snapshots.length > 0 ? (
        <div style={{ marginTop: 6, borderTop: '1px solid #444', paddingTop: 4 }}>
          出问题那一刻的读数：
          {'\n'}
          {snapshots.join('\n---\n')}
        </div>
      ) : null}
    </div>
  )
}
