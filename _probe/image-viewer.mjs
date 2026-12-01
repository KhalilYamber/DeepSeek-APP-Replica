// 探针：消息图片的应用内预览。
//
// 为什么单独测：旧实现是 <a href={blobUrl} target="_blank">。原生壳里同窗口导航到 blob:
// 会把整个 SPA 卸载（返回即重载，回到新会话，正在流式输出的回复也断了）；网页版则只剩
// 原始尺寸的图，不能缩放。新契约改成应用内预览层，且**全程不做一次导航**——判据落在
// location、#root 与当前会话三者都没变上，而不是「看起来打开了」。
//
// 会话、图片原件全靠 IndexedDB 预置，不碰网络：判据只看 DOM 与 location。
// 用法：先 pnpm build，再 node _probe/image-viewer.mjs
import { spawn } from 'node:child_process'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = resolve(fileURLToPath(new URL('.', import.meta.url)), '..')
const CHROME =
  process.env.PROBE_CHROME ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const PORT = Number(process.env.PROBE_DEVTOOLS_PORT ?? 9606)
const WEB_PORT = Number(process.env.PROBE_WEB_PORT ?? 8166)
const PROFILE = join(tmpdir(), `image-viewer-profile-${Date.now()}`)

const TITLE = '看图预览'
const MESSAGE = '这条消息带一张图片，用来验应用内看图。'
const FILE = 'photo.png'
const VIEWER_LABEL = `查看图片：${FILE}`
const CLOSE_LABEL = '关闭图片'
const WELCOME = '今天有什么可以帮到你？'
const VIEWER_SELECTOR = `[role="dialog"][aria-label="${VIEWER_LABEL}"]`
const THUMB_SELECTOR = `button[aria-label="${VIEWER_LABEL}"]`
const CLOSE_SELECTOR = `button[aria-label="${CLOSE_LABEL}"]`

/**
 * 种一条会话：消息里挂一张 900×1600 的 PNG，原件按附件 id 存进 files 表。
 *
 * 为什么不是一张小图：夹取断言要有意义，放大后的图必须**比视口宽**。
 * 64×64 的图放到 4 倍也只有 256px，撑不满 390 的视口，限值恒为 0，
 * 那条断言就退化成「拖着不动」，区分不出「夹取生效」和「拖动路径没进」。
 */
const seed = `(async function () {
  var canvas = document.createElement('canvas')
  canvas.width = 900
  canvas.height = 1600
  var ctx = canvas.getContext('2d')
  ctx.fillStyle = '#1e6feb'
  ctx.fillRect(0, 0, 900, 1600)
  ctx.fillStyle = '#f6c445'
  ctx.beginPath()
  ctx.arc(630, 320, 135, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 1056, 900, 544)
  var blob = await new Promise(function (resolve, reject) {
    canvas.toBlob(function (value) {
      if (value) { resolve(value) } else { reject(new Error('canvas.toBlob 没给出数据')) }
    }, 'image/png')
  })
  var now = Date.now()
  var attachment = {
    id: 'img1',
    serverId: 'srv1',
    name: ${JSON.stringify(FILE)},
    size: blob.size,
    isImage: true,
    mimeType: 'image/png'
  }
  await new Promise(function (resolve, reject) {
    var req = indexedDB.open('chat-demo')
    req.onerror = function () { reject(req.error) }
    req.onsuccess = function () {
      var db = req.result
      try {
        var tx = db.transaction(['sessions', 'sessionSummaries', 'files'], 'readwrite')
        tx.objectStore('sessions').put({
          id: 'image-viewer',
          title: ${JSON.stringify(TITLE)},
          createdAt: now - 10000,
          updatedAt: now,
          messages: [{
            id: 'u1',
            role: 'user',
            content: ${JSON.stringify(MESSAGE)},
            createdAt: now - 10000,
            files: [attachment]
          }]
        })
        tx.objectStore('sessionSummaries').put({
          id: 'image-viewer',
          title: ${JSON.stringify(TITLE)},
          createdAt: now - 10000,
          updatedAt: now,
          fileIds: ['img1']
        })
        tx.objectStore('files').put({ id: 'img1', blob: blob })
        tx.oncomplete = function () { db.close(); resolve(true) }
        tx.onerror = function () { reject(tx.error) }
        tx.onabort = function () { reject(tx.error || new Error('事务中止')) }
      } catch (error) {
        // 库还没建出这些表时事务会同步抛，必须显式拒绝，否则这里会一直吊着
        db.close()
        reject(error)
      }
    }
  })
  return { size: blob.size }
})()`

await rm(PROFILE, { recursive: true, force: true })
await mkdir(join(REPO, 'screenshots'), { recursive: true })

const server = spawn(
  process.execPath,
  [join(REPO, 'tools/serve.mjs'), join(REPO, 'dist'), String(WEB_PORT)],
  { cwd: REPO, stdio: 'ignore' }
)
for (let i = 0; i < 60; i++) {
  try {
    await fetch(`http://127.0.0.1:${WEB_PORT}/`)
    break
  } catch {}
  await sleep(200)
}

const chrome = spawn(
  CHROME,
  [
    '--headless',
    '--disable-gpu',
    '--no-sandbox',
    '--hide-scrollbars',
    '--mute-audio',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${PROFILE}`,
    'about:blank',
  ],
  { stdio: 'ignore' }
)

const cleanup = async (code) => {
  try {
    chrome.kill()
  } catch {}
  try {
    server.kill()
  } catch {}
  await rm(PROFILE, { recursive: true, force: true }).catch(() => {})
  process.exit(code)
}

let page = null
for (let i = 0; i < 80; i++) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()
    page = list.find((item) => item.type === 'page')
    if (page) break
  } catch {}
  await sleep(250)
}
if (!page) {
  console.error('DevTools 没起来')
  await cleanup(2)
}

const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((ok, fail) => {
  ws.addEventListener('open', ok)
  ws.addEventListener('error', fail)
})

let seq = 0
const pending = new Map()
const errors = []
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data)
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg)
    pending.delete(msg.id)
    return
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    const d = msg.params.exceptionDetails
    errors.push(`${d.text} ${d.exception?.description ?? ''}`.slice(0, 200))
  }
})

const send = (method, params = {}) =>
  new Promise((ok) => {
    const id = ++seq
    pending.set(id, ok)
    ws.send(JSON.stringify({ id, method, params }))
  })

const evaluate = async (expression) => {
  const res = await send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  })
  if (res.result?.exceptionDetails) {
    throw new Error(`${res.result.exceptionDetails.text}: ${expression.slice(0, 120)}`)
  }
  return res.result?.result?.value
}

const results = []
const check = (name, pass, detail = '') => {
  results.push(pass)
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`)
}

/** 反复读同一个判据，直到成立或次数用完 */
const waitFor = async (expression, times = 30, interval = 150) => {
  for (let i = 0; i < times; i++) {
    if (await evaluate(expression)) {
      return true
    }
    await sleep(interval)
  }
  return false
}

/** 送真触摸：合成 click 证明不了「手指点得动这个按钮」，真 tap 才是页面会收到的那条路径 */
const tap = async (x, y) => {
  await send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x, y, id: 1 }],
  })
  await sleep(70)
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}

const drag = async (fromX, fromY, toX, toY) => {
  await send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: fromX, y: fromY, id: 1 }],
  })
  await sleep(60)
  await send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x: toX, y: toY, id: 1 }],
  })
  await sleep(60)
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}

/** 双指从 80px 拉到 280px：起始 1 倍时得 3.5 倍，落在 1..4 之间 */
const pinchOut = async (cx, cy) => {
  const near = 40
  const far = 140
  await send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [
      { x: cx - near, y: cy, id: 1 },
      { x: cx + near, y: cy, id: 2 },
    ],
  })
  await sleep(60)
  await send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [
      { x: cx - far, y: cy, id: 1 },
      { x: cx + far, y: cy, id: 2 },
    ],
  })
  await sleep(60)
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}

/** 鼠标点击：桌面档真正的路径，合成 click 证明不了「点得到」 */
const clickAt = async (x, y) => {
  await send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x,
    y,
    button: 'left',
    clickCount: 1,
  })
  await sleep(40)
  await send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x,
    y,
    button: 'left',
    clickCount: 1,
  })
}

const wheelUp = async (x, y) => {
  await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: -120 })
}

const pressTab = async () => {
  const key = { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 }
  await send('Input.dispatchKeyEvent', { type: 'keyDown', ...key })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', ...key })
}

/** 焦点落在谁身上：没有 aria-label 就报标签名 */
const readFocus = () =>
  evaluate(`(function () {
    var el = document.activeElement
    return el ? (el.getAttribute('aria-label') || el.tagName) : null
  })()`)

const pressEscape = async () => {
  const key = {
    key: 'Escape',
    code: 'Escape',
    windowsVirtualKeyCode: 27,
    nativeVirtualKeyCode: 27,
  }
  await send('Input.dispatchKeyEvent', { type: 'keyDown', ...key })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', ...key })
}

/** 预览层的完整读数；transform 原文取回 Node 再解析，页面里不写正则 */
const readViewer = () =>
  evaluate(`(function () {
    var overlay = document.querySelector(${JSON.stringify(VIEWER_SELECTOR)})
    var img = overlay ? overlay.querySelector('img') : null
    var rect = img ? img.getBoundingClientRect() : null
    var root = document.getElementById('root')
    var text = document.body.textContent || ''
    var thumb = document.querySelector(${JSON.stringify(THUMB_SELECTOR)})
    var thumbBox = thumb ? thumb.getBoundingClientRect() : null
    return {
      open: !!overlay,
      inBody: !!overlay && overlay.parentElement === document.body,
      rootPresent: !!root && root.children.length > 0,
      transform: img ? img.style.transform : null,
      rect: rect ? { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height } : null,
      imageWidth: img ? img.offsetWidth : 0,
      imageHeight: img ? img.offsetHeight : 0,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      href: location.href,
      hasMessage: text.indexOf(${JSON.stringify(MESSAGE)}) >= 0,
      hasWelcome: text.indexOf(${JSON.stringify(WELCOME)}) >= 0,
      thumb: thumbBox ? {
        x: thumbBox.left + thumbBox.width / 2,
        y: thumbBox.top + thumbBox.height / 2,
        width: thumbBox.width,
        height: thumbBox.height,
        title: thumb.getAttribute('title')
      } : null
    }
  })()`)

const parseTransform = (value) => {
  const match = /^translate\((-?[\d.eE+]+)px,\s*(-?[\d.eE+]+)px\)\s*scale\((-?[\d.eE+]+)\)$/.exec(
    String(value ?? '')
  )
  return match ? { x: Number(match[1]), y: Number(match[2]), scale: Number(match[3]) } : null
}

const round = (value) => Math.round(value * 100) / 100

/** 点缩略图，然后等预览层出现 */
const openViewer = async () => {
  const thumb = (await readViewer()).thumb
  if (!thumb) {
    return false
  }
  await tap(thumb.x, thumb.y)
  return waitFor(`!!document.querySelector(${JSON.stringify(VIEWER_SELECTOR)})`, 20, 150)
}

/**
 * 「activeId 未变」没有公开读取口（store 在 React 里，页面上下文够不着），用三条可观察
 * 事实合起来作等价证据：① 会话里那条消息文本仍在 DOM（会话没被卸载、没被切走）；
 * ② 欢迎页那句「今天有什么可以帮到你？」没出现（没回到新会话空态）；
 * ③ location 与点开图片前完全一致（没有发生导航）。
 * 三者同时成立，等价于「当前会话还是原来那个」。
 */
const checkSessionIntact = async (label, hrefBefore) => {
  const state = await readViewer()
  const sameHref = state.href === hrefBefore
  check(
    `${label}：activeId 未变（等价证据：消息文本仍在 / 没回欢迎页 / location 未变）`,
    !state.open && state.hasMessage && !state.hasWelcome && sameHref,
    `预览层已移除 ${!state.open}；消息文本 ${state.hasMessage ? '在' : '丢了'}；欢迎页 ${
      state.hasWelcome ? '出现了' : '未出现'
    }；location ${sameHref ? '未变' : '变了'}`
  )
}

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 3,
    mobile: true,
  })
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'hover', value: 'none' }] })

  await send('Page.navigate', { url: `http://127.0.0.1:${WEB_PORT}/` })
  for (let i = 0; i < 60; i++) {
    if (await evaluate(`!!document.getElementById('root')?.children.length`)) {
      break
    }
    await sleep(150)
  }
  // 界面语言钉成中文：契约里的文案（查看图片：{名} / 关闭图片）取自 zh 词表，
  // 无头 Chrome 的 navigator.language 跟系统走，不钉就会拿到英文标签。
  await evaluate(`(function () {
    localStorage.setItem('chat-demo:disclaimer-ack', '1')
    localStorage.setItem('chat-demo:api-key', 'sk-probe-viewer')
    localStorage.setItem('chat-demo:locale', 'zh-CN')
    localStorage.setItem('chat-demo:theme-preference', 'light')
    return true
  })()`)

  // 库必须是应用自己建出来的那一个（13 版、带 sessions / files 表），不能让探针抢先建出空库
  let dbReady = false
  for (let i = 0; i < 40; i++) {
    dbReady = await evaluate(`(async function () {
      if (!indexedDB.databases) { return true }
      var all = await indexedDB.databases()
      return all.some(function (item) { return item.name === 'chat-demo' })
    })()`)
    if (dbReady) {
      break
    }
    await sleep(200)
  }
  if (!dbReady) {
    console.error('应用没有建出 chat-demo 库')
    await cleanup(1)
  }
  const seeded = await evaluate(seed)
  console.log(`种子：photo.png ${seeded.size} 字节（900×1600 PNG）`)

  await send('Page.reload')
  await sleep(1500)
  await waitFor(`!!document.querySelector('button[aria-label="打开边栏"]')`, 20, 200)

  // 开边栏 → 点会话 → 等缩略图（缩略图要等原件从 IndexedDB 读出来才有）
  await evaluate(`(function () {
    var btn = document.querySelector('button[aria-label="打开边栏"]')
    if (btn) { btn.click() }
    return !!btn
  })()`)
  await sleep(500)
  const row = await evaluate(`(function () {
    var nodes = document.querySelectorAll('div,span,button')
    for (var i = 0; i < nodes.length; i++) {
      if ((nodes[i].textContent || '').trim() !== ${JSON.stringify(TITLE)}) { continue }
      var box = nodes[i].getBoundingClientRect()
      if (box.width > 10 && box.height > 10) {
        return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
      }
    }
    return null
  })()`)
  if (!row) {
    console.error('边栏里找不到种子会话')
    await cleanup(1)
  }
  await tap(row.x, row.y)

  let thumb = null
  for (let i = 0; i < 30; i++) {
    await sleep(200)
    thumb = (await readViewer()).thumb
    if (thumb && thumb.width > 10) {
      break
    }
  }
  if (!thumb) {
    console.error('会话里的图片缩略图没出来')
    await cleanup(1)
  }

  const hrefBefore = (await readViewer()).href
  if (!(await openViewer())) {
    console.error('点缩略图后预览层没出现')
    await cleanup(1)
  }
  await sleep(300)

  const first = await readViewer()
  const initial = parseTransform(first.transform)

  check(
    '#root 仍在（预览层是叠上去的，没有替换应用根节点）',
    first.rootPresent === true,
    `#root 子节点 ${first.rootPresent ? '在' : '没了'}`
  )
  check(
    '预览层挂在 document.body 上（role=dialog，aria-label 同缩略图）',
    first.open === true && first.inBody === true,
    `aria-label=${JSON.stringify(VIEWER_LABEL)}`
  )
  check(
    "location.href 点击前后一致，且不含 'blob:'",
    first.href === hrefBefore && !first.href.includes('blob:'),
    `点击前 ${hrefBefore} → 点击后 ${first.href}`
  )
  const inViewport =
    first.rect !== null &&
    first.rect.left >= -0.5 &&
    first.rect.top >= -0.5 &&
    first.rect.right <= first.viewport.width + 0.5 &&
    first.rect.bottom <= first.viewport.height + 0.5
  check(
    '初始矩阵 scale=1，且图片完整落在视口内',
    initial !== null && initial.scale === 1 && initial.x === 0 && initial.y === 0 && inViewport,
    `transform=${JSON.stringify(first.transform)}，rect ${round(first.rect?.width ?? 0)}×${round(
      first.rect?.height ?? 0
    )} @ (${round(first.rect?.left ?? 0)}, ${round(first.rect?.top ?? 0)})，视口 ${first.viewport.width}×${
      first.viewport.height
    }`
  )

  const center = {
    x: first.rect.left + first.rect.width / 2,
    y: first.rect.top + first.rect.height / 2,
  }
  await pinchOut(center.x, center.y)
  await sleep(300)
  const pinched = await readViewer()
  const zoomed = parseTransform(pinched.transform)
  check(
    'Input.dispatchTouchEvent 双指拉开后 scale>1',
    zoomed !== null && zoomed.scale > 1,
    `双指距 80 → 280，transform=${JSON.stringify(pinched.transform)}`
  )

  // 限值按契约公式：(img.offsetWidth * scale - innerWidth) / 2。
  // 种子图是 900×1600：scale=1 时按宽度铺满（390×693），放大后一定比视口宽，限值为正。
  // 断言两头都验：拖出去不能越过限值（夹取生效），又必须真的贴到限值上（拖动路径确实进了）。
  await evaluate(`(function () {
    window.__probeTouch = null
    document.addEventListener('touchmove', function (event) {
      if (event.touches.length === 1) {
        window.__probeTouch = { x: event.touches[0].clientX, y: event.touches[0].clientY }
      }
    }, true)
    return true
  })()`)
  await drag(center.x, center.y, center.x + 900, center.y)
  await sleep(300)
  const dragged = await readViewer()
  const panned = parseTransform(dragged.transform)
  const seen = await evaluate('window.__probeTouch')
  const zoom = panned?.scale ?? 1
  const limitX = Math.max(0, (dragged.imageWidth * zoom - dragged.viewport.width) / 2)
  const pannedX = Math.abs(panned?.x ?? 0)
  check(
    '放大后单指拖 dx=+900，tx 被夹在限值上（既不越界、也不是没动）',
    limitX > 0 && panned !== null && pannedX <= limitX + 1 && pannedX >= limitX - 2,
    `tx=${round(panned?.x ?? 0)}，限值 ${round(limitX)}（图宽 ${dragged.imageWidth}×${round(zoom)}=${round(
      dragged.imageWidth * zoom
    )} > 视口 ${dragged.viewport.width}），页面收到的拖拽终点 x=${round(seen?.x ?? 0)}（起手 ${round(center.x)}）`
  )

  await pressEscape()
  const escaped = await waitFor(
    `!document.querySelector(${JSON.stringify(VIEWER_SELECTOR)})`,
    20,
    150
  )
  check('Escape 关闭预览', escaped === true)
  await checkSessionIntact('第一次关闭（Escape）后', hrefBefore)

  const reopenedByButton = await openViewer()
  const closePoint = await evaluate(`(function () {
    var btn = document.querySelector(${JSON.stringify(CLOSE_SELECTOR)})
    if (!btn) { return null }
    var box = btn.getBoundingClientRect()
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
  })()`)
  if (reopenedByButton && closePoint) {
    await tap(closePoint.x, closePoint.y)
  }
  const closedByButton = await waitFor(
    `!document.querySelector(${JSON.stringify(VIEWER_SELECTOR)})`,
    20,
    150
  )
  check(
    '重开后点关闭键关闭',
    reopenedByButton === true && closePoint !== null && closedByButton === true,
    `关闭键 aria-label=${JSON.stringify(CLOSE_LABEL)}`
  )
  await checkSessionIntact('第二次关闭（关闭键）后', hrefBefore)

  const reopenedBySwipe = await openViewer()
  const swipeState = await readViewer()
  const swipeScale = parseTransform(swipeState.transform)?.scale ?? 0
  const swipeFrom = {
    x: (swipeState.rect?.left ?? 0) + (swipeState.rect?.width ?? 0) / 2,
    y: (swipeState.rect?.top ?? 0) + (swipeState.rect?.height ?? 0) / 2,
  }
  if (reopenedBySwipe) {
    await drag(swipeFrom.x, swipeFrom.y, swipeFrom.x, swipeFrom.y + 150)
  }
  const closedBySwipe = await waitFor(
    `!document.querySelector(${JSON.stringify(VIEWER_SELECTOR)})`,
    20,
    150
  )
  check(
    '重开单指下滑 150px（阈值 120）后关闭',
    reopenedBySwipe === true && closedBySwipe === true,
    `重开时 scale=${round(swipeScale)}，下滑 ${150}px`
  )
  await checkSessionIntact('第三次关闭（下滑）后', hrefBefore)

  // —— 桌面输入：鼠标点开、滚轮放大、Tab 不逃出浮层、点黑底关闭、焦点回到缩略图 ——
  // 手机档走 touch，桌面档走 click / wheel / keydown。同一层组件，两套事件族都得成立；
  // 2026-12-01 这一组就是靠 Tab 那条抓到真问题的（焦点跑到了 BODY）。
  const thumbForMouse = (await readViewer()).thumb
  if (thumbForMouse) {
    // 先把焦点放到缩略图上，「关闭后回到原处」才有确定的对照物
    await evaluate(`document.querySelector(${JSON.stringify(THUMB_SELECTOR)}).focus(); true`)
    await clickAt(thumbForMouse.x, thumbForMouse.y)
  }
  const openedByMouse = await waitFor(
    `!!document.querySelector(${JSON.stringify(VIEWER_SELECTOR)})`,
    20,
    150
  )
  const mouseState = await readViewer()
  check('鼠标点缩略图也能打开预览', openedByMouse)
  const mouseCenter = {
    x: (mouseState.rect?.left ?? 0) + (mouseState.rect?.width ?? 0) / 2,
    y: (mouseState.rect?.top ?? 0) + (mouseState.rect?.height ?? 0) / 2,
  }
  await wheelUp(mouseCenter.x, mouseCenter.y)
  await sleep(250)
  const wheeled = parseTransform((await readViewer()).transform)
  check(
    '滚轮向上放大到 1 倍以上',
    wheeled !== null && wheeled.scale > 1,
    `scale=${round(wheeled?.scale ?? 1)}`
  )
  await pressTab()
  await sleep(150)
  const focusAfterTab = await readFocus()
  check('Tab 不会把焦点跑出浮层', focusAfterTab === CLOSE_LABEL, String(focusAfterTab))
  await clickAt(5, 5)
  const closedByBackdrop = await waitFor(
    `!document.querySelector(${JSON.stringify(VIEWER_SELECTOR)})`,
    20,
    150
  )
  await sleep(150)
  const focusAfterClose = await readFocus()
  check('点黑底关闭', closedByBackdrop)
  check('关闭后焦点回到缩略图', focusAfterClose === VIEWER_LABEL, String(focusAfterClose))
  await checkSessionIntact('第四次关闭（点黑底）后', hrefBefore)

  // 收尾截图：重开预览层，留下真正要看的那一屏
  const reopenedForShot = await openViewer()
  await sleep(400)
  if (reopenedForShot) {
    const shot = await send('Page.captureScreenshot', { format: 'png' })
    if (shot.result?.data) {
      await writeFile(
        join(REPO, 'screenshots', 'image-viewer-probe.png'),
        Buffer.from(shot.result.data, 'base64')
      )
      console.log('截图：screenshots/image-viewer-probe.png')
    }
  } else {
    console.error('收尾重开预览层失败，截图未生成')
  }

  // 放在最后：连收尾那次重开的异常也一并算进来
  check(
    '全程无 Runtime.exceptionThrown',
    errors.length === 0,
    errors.slice(0, 3).join(' | ') || '无'
  )

  const failed = results.filter((item) => !item).length
  console.log(`\n图片预览探针 ${results.length - failed}/${results.length}`)

  ws.close()
  chrome.kill()
  server.kill()
  await sleep(300)
  await rm(PROFILE, { recursive: true, force: true }).catch(() => {})
  process.exit(failed === 0 ? 0 : 1)
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  await cleanup(1)
}
