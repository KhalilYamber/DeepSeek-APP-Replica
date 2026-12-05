/**
 * 属性测试：把这轮修过的每个 bug 都变成一条「对任意输入都成立」的约束。
 *
 * 为什么不写成一条条具体用例：具体用例只能守住「我想到的那几种输入」；属性测试用
 * 有界随机输入去撞不变量，撞到就说明有一条规则被破坏了。种子写死，复现靠同一串数字。
 *
 * 仓库约束（AGENTS.md）：测试直接 import `.ts` 源码，被 import 的模块不能有运行时 import。
 * 所以这里只测纯函数与静态产物；纯 DOM 行为（焦点、键盘事件）仍由 `_probe/` 里的探针守。
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

import {
  decideCalibration,
  frameHeightStyle,
  isKeyboardUp,
  keyboardInset,
  markerOffsetInFrame,
  resolveViewport,
  resizesLayoutForKeyboard,
  shouldDropFocus,
} from '../src/app/viewport/geom.ts'
import { enterSendsFor, isAppleTouchDevice } from '../src/app/viewport/inputMode.ts'
import { createCompositionTracker, isImeSettling } from '../src/utils/imeEnter.ts'

test('属性：请求扩展字段由模型能力函数统一生成，标题注册也经过能力判定', () => {
  const store = readFileSync('src/services/chat/store.ts', 'utf8')
  assert.match(
    store,
    /\.\.\.extendedRequestFields\(model, initial\.search \?\? false, titleRequests\.has\(controller\)\)/
  )
  assert.match(store, /!getSession\(sessionId\)\?\.title && supportsExtendedMode\(model\)/)
  assert.doesNotMatch(store, /tools:\s*serverTools\(initial\.search/)
})

test('属性：latest_reminder 角色由模型能力判定统一省略', () => {
  const store = readFileSync('src/services/chat/store.ts', 'utf8')
  const reply = readFileSync('src/services/chat/reply.ts', 'utf8')
  const parse = readFileSync('src/services/models/parse.ts', 'utf8')
  assert.match(store, /supportsReminderRole\(model\)/)
  assert.match(reply, /if \(!includeReminder\)/)
  assert.match(parse, /EXTENDED_MODE_MODELS = new Set\(\['deepseek-flash'\]\)/)
  assert.match(parse, /export const supportsReminderRole/)
})

/** 固定种子的伪随机：同一条属性每次都撞同一批输入，失败可复现 */
const makeRandom = (seed: number) => () => {
  seed |= 0
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const rng = makeRandom(20261201)
const int = (min: number, max: number) => min + Math.floor(rng() * (max - min + 1))
const pick = <T>(items: readonly T[]) => items[int(0, items.length - 1)]
const maybeNa = (value: number) => (rng() < 0.12 ? NaN : value)

const CASES = 300

test('属性：视口判定永远给出有限数、且模式只在四选一里', () => {
  for (let i = 0; i < CASES; i++) {
    const reading = {
      innerHeight: maybeNa(int(-50, 2000)),
      visualHeight: maybeNa(int(-50, 2000)),
      offsetTop: maybeNa(int(-500, 500)),
      scale: pick([1, 1, 1, 1.5, 0.8, NaN]),
      screenHeight: maybeNa(int(0, 3000)),
    }
    const decision = resolveViewport(reading, pick(['trusted', 'untrusted', 'unknown'] as const))
    assert.ok(
      ['keep', 'idle', 'shrink', 'lift'].includes(decision.mode),
      `模式越界: ${decision.mode}`
    )
    for (const value of [decision.height, decision.top, decision.lift]) {
      if (value !== undefined) {
        assert.ok(Number.isFinite(value), `出现非有限数: ${value}`)
        assert.equal(Number.isInteger(value), true, `出现小数: ${value}`)
      }
    }
  }
})

test('属性：缩放到 1 倍以外时一律 keep，一个值都不给', () => {
  for (let i = 0; i < CASES; i++) {
    const scale = pick([0.5, 0.9, 1.01, 1.5, 2, 3])
    const decision = resolveViewport({
      innerHeight: int(200, 1200),
      visualHeight: int(100, 900),
      offsetTop: int(0, 200),
      scale,
    })
    assert.deepEqual(decision, { mode: 'keep' }, `scale=${scale}`)
  }
})

test('属性：shrink 的高度等于视觉视口，top 夹在 [0, 布局视口−高度]', () => {
  for (let i = 0; i < CASES; i++) {
    const innerHeight = int(400, 1200)
    const visualHeight = int(Math.ceil(innerHeight * 0.25), Math.floor(innerHeight * 0.75))
    const offsetTop = int(-100, 400)
    const decision = resolveViewport({ innerHeight, visualHeight, offsetTop }, 'trusted')
    assert.equal(decision.mode, 'shrink', `${innerHeight}/${visualHeight}/${offsetTop}`)
    assert.equal(decision.height, Math.round(visualHeight))
    assert.ok(decision.top !== undefined)
    assert.ok(decision.top >= 0)
    assert.ok(decision.top <= Math.round(innerHeight) - Math.round(visualHeight))
  }
})

test('属性：lift 的高度等于布局视口、top 为 0、抬起量等于键盘占位', () => {
  for (let i = 0; i < CASES; i++) {
    // 区间要保证存在：0.76·inner < inner − 120 只在 inner > 500 时成立
    const innerHeight = int(520, 1200)
    const visualHeight = int(Math.ceil(innerHeight * 0.76), innerHeight - 120)
    const decision = resolveViewport({ innerHeight, visualHeight, offsetTop: 0 })
    assert.equal(decision.mode, 'lift', `${innerHeight}/${visualHeight}`)
    assert.equal(decision.height, Math.round(innerHeight))
    assert.equal(decision.top, 0)
    assert.equal(decision.lift, keyboardInset({ innerHeight, visualHeight, offsetTop: 0 }))
    assert.ok((decision.lift ?? 0) >= 120)
  }
})

test('属性：idle 只带模式，不带任何数值', () => {
  for (let i = 0; i < CASES; i++) {
    const decision = resolveViewport({
      innerHeight: int(1, 2000),
      visualHeight: pick([undefined, 0, -1, NaN, int(1, 2000)]),
    })
    if (decision.mode !== 'idle') {
      continue
    }
    assert.deepEqual(decision, { mode: 'idle' })
  }
})

test('属性：键盘占位非负、取整，且对两个读数单调', () => {
  for (let i = 0; i < CASES; i++) {
    const innerHeight = int(200, 2000)
    const visualHeight = int(0, 2000)
    const offsetTop = int(-300, 300)
    const inset = keyboardInset({ innerHeight, visualHeight, offsetTop })

    assert.ok(inset >= 0 && Number.isInteger(inset), `占位非法: ${inset}`)
    // 视觉视口越高，占位越小或不变
    assert.ok(keyboardInset({ innerHeight, visualHeight: visualHeight + 1, offsetTop }) <= inset)
    // 平移量越大，占位越小或不变
    assert.ok(keyboardInset({ innerHeight, visualHeight, offsetTop: offsetTop + 1 }) <= inset)
  }
})

test('属性：标定不会在「键盘没弹」时给出可信或不可信', () => {
  for (let i = 0; i < CASES; i++) {
    const result = decideCalibration({
      keyboardUp: false,
      reportedOffsetTop: int(-10, 500),
      markerHit: rng() < 0.5,
    })
    assert.equal(result, 'unknown')
  }
})

test('属性：偏移可信与否只由「有没有命中」决定（键盘弹着时）', () => {
  for (let i = 0; i < CASES; i++) {
    const reportedOffsetTop = int(3, 400)
    const markerHit = rng() < 0.5
    const result = decideCalibration({ keyboardUp: true, reportedOffsetTop, markerHit })
    assert.equal(result, markerHit ? 'trusted' : 'untrusted')
  }
})

test('属性：isKeyboardUp 与键盘占位同一门槛', () => {
  for (let i = 0; i < CASES; i++) {
    const reading = { innerHeight: int(200, 1500), visualHeight: int(0, 1500) }
    assert.equal(isKeyboardUp(reading), keyboardInset(reading) >= 120)
  }
})

test('属性：只有「键盘从开到关 + 焦点在本帧可编辑元素上 + 布局视口没跟着变 + 宿主不压布局视口」才主动失焦', () => {
  for (let i = 0; i < CASES; i++) {
    const keyboardUp = rng() < 0.5
    const wasKeyboardUp = rng() < 0.5
    const activeEditableInside = rng() < 0.5
    const layoutResized = rng() < 0.5
    const hostResizesLayout = rng() < 0.5
    const drop = shouldDropFocus({
      keyboardUp,
      wasKeyboardUp,
      activeEditableInside,
      layoutResized,
      hostResizesLayout,
    })
    assert.equal(
      drop,
      wasKeyboardUp && !keyboardUp && activeEditableInside && !layoutResized && !hostResizesLayout
    )
    if (drop) {
      // 这条约束是「不许在键盘弹着时、或焦点在别处时抢走焦点」
      assert.equal(wasKeyboardUp && !keyboardUp, true)
      assert.equal(activeEditableInside, true)
      assert.equal(layoutResized, false)
      assert.equal(hostResizesLayout, false)
    }
  }
})

test('属性：只有键盘参与、且布局视口一次压矮至少 120px，才记成「会压布局视口的宿主」', () => {
  for (let i = 0; i < CASES; i++) {
    const keyboardUp = rng() < 0.5
    const wasKeyboardUp = rng() < 0.5
    const previousInnerHeight = rng() < 0.2 ? undefined : int(200, 1600)
    const innerHeight = int(200, 1600)
    const learned = resizesLayoutForKeyboard({
      keyboardUp,
      wasKeyboardUp,
      previousInnerHeight,
      innerHeight,
    })
    const expected =
      (keyboardUp || wasKeyboardUp) &&
      previousInnerHeight !== undefined &&
      previousInnerHeight - innerHeight >= 120
    assert.equal(learned, expected)
    if (learned) {
      assert.equal(keyboardUp || wasKeyboardUp, true)
      assert.equal(previousInnerHeight - innerHeight >= 120, true)
    }
  }
})

test('回归：Android 收敛那一帧不得被当成收键盘，iPad 那条失焦仍须保留', () => {
  // 2026-12-02 Android 16 真机日志：键盘弹起后 inner 787 → 504，视觉视口 222 → 505（= inner + 1）
  // 收敛帧 inner 不变（layoutResized = false），0.4.30 就是在这里误判并 blur 的
  const settle = { keyboardUp: false, wasKeyboardUp: true, activeEditableInside: true }
  assert.equal(
    resizesLayoutForKeyboard({
      keyboardUp: true,
      wasKeyboardUp: false,
      previousInnerHeight: 787,
      innerHeight: 504,
    }),
    true
  )
  assert.equal(
    shouldDropFocus({ ...settle, layoutResized: false, hostResizesLayout: true }),
    false,
    '宿主会把键盘算进布局视口时，收敛帧不是键盘收起，绝不能抢焦点'
  )
  // 同一组读数若宿主不压布局视口（iPad），这条失焦必须保留（0.4.27 的验收口径）
  assert.equal(
    resizesLayoutForKeyboard({
      keyboardUp: true,
      wasKeyboardUp: false,
      previousInnerHeight: 740,
      innerHeight: 740,
    }),
    false
  )
  assert.equal(shouldDropFocus({ ...settle, layoutResized: false, hostResizesLayout: false }), true)
})

test('属性：Apple 触屏判定（iPhone / iPad / iPad 桌面布局），其余一律不算', () => {
  // iOS / iPadOS 上所有浏览器都是 WebKit，vendor 恒为 Apple
  assert.equal(isAppleTouchDevice('Apple Computer, Inc.', 'iPhone', 5), true)
  // iPad 桌面布局：平台报 MacIntel，靠触摸点认出来
  assert.equal(isAppleTouchDevice('Apple Computer, Inc.', 'MacIntel', 5), true)
  assert.equal(isAppleTouchDevice('Apple Computer, Inc.', 'MacIntel', 0), true)
  // Android / Windows 触屏：都不该走 Safari 那条手动聚焦
  assert.equal(isAppleTouchDevice('Google Inc.', 'Linux armv8l', 5), false)
  assert.equal(isAppleTouchDevice('', 'Win32', 10), false)
  assert.equal(isAppleTouchDevice('Google Inc.', 'Win32', 10), false)
})

test('属性：帧高度样式绝不写成 0 或 NaN（0.4.25 那次塌屏）', () => {
  for (let i = 0; i < CASES; i++) {
    const height = pick([NaN, 0, -1, -100, Infinity, -Infinity, 1, 415.6, 740, 0.4, 0.5])
    const style = frameHeightStyle(height)
    assert.ok(style === '' || /^\d+px$/.test(style), `样式非法: ${style}`)
    assert.notEqual(style, '0px', '读数坏掉时绝不能把帧压成 0')
    assert.equal(style.includes('NaN'), false)
    if (style !== '') {
      assert.ok(Number.parseInt(style, 10) > 0, `写进去的高度必须大于 0: ${style}`)
      assert.equal(style, `${Math.round(height)}px`)
    } else {
      // 只有「不可用」或「取整后为 0」才允许清空
      assert.ok(!Number.isFinite(height) || Math.round(height) <= 0, String(height))
    }
  }
})

test('属性：标定标记落在视觉视口左上角（0.4.25 那次坐标翻倍）', () => {
  for (let i = 0; i < CASES; i++) {
    const offsetTop = int(-200, 800)
    const frameTop = int(-200, 800)
    const top = markerOffsetInFrame(offsetTop, frameTop)
    assert.ok(Number.isInteger(top) && top >= 0, `标记偏移非法: ${top}`)
    // 标记在视觉视口里的纵坐标 = 帧的位置 + 帧内偏移；它必须等于「两者较大的那个」，
    // 也就是说：帧已经上移时标记不该跟着再移一次
    assert.equal(frameTop + top, Math.max(offsetTop, frameTop))
  }
})

test('属性：组字期间任何按键都算输入法按键；结束并清过一轮后放行', () => {
  for (let i = 0; i < CASES; i++) {
    const keyCode = pick([13, 229, 32, 8, 0])
    const pending: Array<() => void> = []
    const tracker = createCompositionTracker((task) => pending.push(task))

    tracker.start()
    assert.equal(
      isImeSettling({ isComposing: rng() < 0.5, keyCode, composingRecently: tracker.isSettling() }),
      true,
      '组字中必须拦住'
    )

    tracker.end()
    assert.equal(
      isImeSettling({ isComposing: false, keyCode, composingRecently: tracker.isSettling() }),
      true,
      '刚结束的那一轮也要拦住'
    )

    for (const flush of pending) {
      flush()
    }
    const settled = isImeSettling({
      isComposing: false,
      keyCode,
      composingRecently: tracker.isSettling(),
    })
    // 229 是安卓输入法自己的代号，清完这一轮也仍然算输入法按键
    assert.equal(settled, keyCode === 229, `keyCode=${keyCode}`)
  }
})

test('属性：回车只可能在「发送」与「换行」里二选一，且手指输入永不发送', () => {
  for (let i = 0; i < CASES; i++) {
    const mobile = rng() < 0.5
    const touchFirst = rng() < 0.5
    const sends = enterSendsFor(mobile, touchFirst)
    assert.equal(sends, !mobile && !touchFirst)
    if (mobile || touchFirst) {
      assert.equal(sends, false, '手指输入的设备不该把回车当发送')
    }
  }
})

// ── 以下是「静态产物」上的属性：这类 bug 没法用纯函数表达，就把产物本身钉住 ──

const read = (relative: string) => readFileSync(new URL(relative, import.meta.url), 'utf8')

test('属性：键盘让位声明一直在产物里（0.4.20 修的那条）', () => {
  assert.match(read('../src/index.html'), /interactive-widget=resizes-content/)
  assert.match(
    read('../android/app/src/main/AndroidManifest.xml'),
    /android:windowSoftInputMode="adjustResize"/
  )
})

test('属性：键盘接管与 lift 模式的样式规则一直在（0.4.22 / 0.4.25 那两条）', () => {
  const css = read('../src/app/App.module.css')
  assert.match(css, /\.frame\[data-viewport-pinned\]/)
  assert.match(css, /\[data-viewport-mode='lift'\]\s*\[data-composer\]/)
  assert.match(css, /--kb-inset/)
})

test('属性：输入框与绘图层的样式约束还在（0.4.21 / 0.4.25 那两条）', () => {
  const inputCss = read('../src/components/chatInput/ChatInput.module.css')
  // 镜像层不能自己滚：否则高度会按「差一个滚动条」的宽度算偏
  assert.match(inputCss, /\.mirror\s*\{[^}]*overflow:\s*hidden/s)
  // 触屏不再自动聚焦：脚本聚焦在 iOS 上弹不出键盘，只会把输入框摆进「已聚焦」状态
  assert.match(
    read('../src/components/chatInput/ChatInput.tsx'),
    /autoFocus=\{!isMobile && !touchFirst\}/
  )
})

test('属性：模型卡片不得走 maxHeight 定位分支（它只右对齐，芯片靠左时卡片会飞出屏幕）', () => {
  const picker = read('../src/components/chatInput/ModelPicker.tsx')
  const start = picker.indexOf('useAnchoredPosition')
  assert.ok(start >= 0, '找不到卡的定位调用')
  const call = picker.slice(start, picker.indexOf('useDismiss', start))
  assert.equal(call.includes('maxHeight'), false, 'maxHeight 分支忽略左对齐，会把卡片顶到屏幕外')

  // 限高交给 CSS，且宽度要能被视口收口
  const css = read('../src/components/chatInput/ModelPicker.module.css')
  assert.match(css, /\.card\s*\{[^}]*max-width:\s*calc\(100vw - 24px\)/s)
  assert.match(css, /\.card\s*\{[^}]*max-height:\s*45vh/s)

  // 浮层顶边必须夹在视口里，防止比视口还高时顶边跑出去
  assert.match(
    read('../src/components/base/anchored.ts'),
    /window\.innerHeight - height - VIEWPORT_PADDING/
  )
})

test('属性：设置里不再有独立的「模型」页，那一组设置必须挂在「个性化」分支里', () => {
  assert.equal(
    read('../src/components/settings/settingsDialogState.ts').includes("'models'"),
    false
  )
  const dialog = read('../src/components/settings/SettingsDialog.tsx')
  assert.equal(/value:\s*'models'/.test(dialog), false, '导航里不该再有独立的模型页')
  const from = dialog.indexOf("section === 'personalize'")
  const to = dialog.indexOf("section === 'provider'")
  assert.ok(from >= 0 && to > from, '找不到个性化分支')
  assert.match(dialog.slice(from, to), /<ModelsSetting\s*\/>/, '模型设置必须在个性化里渲染')
})

test('属性：输入框的手动聚焦只在 Apple 触屏执行，Android 交回原生路径', () => {
  const input = read('../src/components/chatInput/ChatInput.tsx')
  const from = input.indexOf('onMouseDown')
  const to = input.indexOf('onKeyDown', from)
  assert.ok(from >= 0 && to > from, '找不到 mousedown 处理')
  assert.match(input.slice(from, to), /isAppleTouch\(\)/, '必须先判 Apple 触屏')
  // 判定不嗅 UA：iOS 全系浏览器 vendor 都是 Apple
  assert.match(read('../src/app/viewport.ts'), /navigator\.vendor/)
})
test('属性：引擎必须把「宿主会压布局视口」接进失焦判定（不许只写纯函数不接线）', () => {
  const engine = read('../src/app/viewport/engine.ts')
  assert.match(engine, /resizesLayoutForKeyboard\(\{/, '导入纯函数并调用')
  const call = engine.slice(engine.indexOf('shouldDropFocus({'))
  assert.match(call.slice(0, 200), /hostResizesLayout,/, '把学到的宿主性格传进判定')
  // 探针必须保留 0.4.30 日志形状的收敛场景
  assert.match(read('../_probe/keyboard-frame.mjs'), /视觉视口收敛后不丢焦点/)
})

test('属性：模型胶囊按生效档位挂选中态，且颜色复用搜索按钮那组 token', () => {
  const picker = read('../src/components/chatInput/ModelPicker.tsx')
  assert.match(picker, /effortChipActive\(effective\.effort\)/, '胶囊必须看生效档位')
  assert.match(picker, /clsx\(styles\.chip, active && styles\.selected\)/, '选中态挂在胶囊上')
  assert.match(picker, /data-effort=\{effective\.effort\}/, '探针要能读到生效档位')
  const css = read('../src/components/chatInput/ModelPicker.module.css')
  for (const token of ['button-ghost-active-fill', 'brand-text', 'button-ghost-active-border']) {
    assert.ok(css.includes(token), `缺 ${token}：胶囊会与联网搜索选中态不一致`)
  }
})
