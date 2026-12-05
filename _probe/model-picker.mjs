// 探针：模型选择与思考档位——清单来自 /models、卡片只列支持的档、选择落进会话与请求体。
// 全程不碰真实接口：/models 用桩数据，/messages 直接回一段最小的 SSE。
// 用法：先 pnpm build，再 node _probe/model-picker.mjs
import { spawn } from 'node:child_process'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = resolve(fileURLToPath(new URL('.', import.meta.url)), '..')

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const PORT = 9588
const WEB_PORT = 8154
const PROFILE = join(tmpdir(), 'model-picker-probe-profile')
const SHOT = join(REPO, 'screenshots', 'model-picker.png')
const IMAGE = join(tmpdir(), 'model-picker-probe.png')

await rm(PROFILE, { recursive: true, force: true })
await mkdir(join(REPO, 'screenshots'), { recursive: true })

/** 1×1 的 PNG，只用来触发「当前模型不支持图片」这条拦截 */
await writeFile(
  IMAGE,
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
  )
)

const MODELS = {
  data: [
    {
      id: 'probe-alpha',
      name: 'Probe Alpha',
      context_window: 128000,
      max_output_tokens: 8192,
      input_modalities: ['text', 'image'],
      effort: { supported_levels: ['low', 'high', 'max'], default_level: 'high' },
    },
    {
      id: 'probe-text',
      name: 'Probe Text',
      context_window: 64000,
      max_output_tokens: 4096,
      input_modalities: ['text'],
      effort: { supported_levels: ['low', 'high'], default_level: 'high' },
    },
    { id: 'probe-plain', name: 'Probe Plain', context_window: 32000 },
    { id: 'deepseek-v4-pro', name: 'DeepSeek V4 Pro', context_window: 1048576 },
    { id: 'deepseek-flash', name: 'DeepSeek Flash', context_window: 1048576 },
  ],
}

const SSE = [
  'event: message_start',
  'data: {"type":"message_start","message":{"id":"probe-msg","model":"probe-text"}}',
  '',
  'event: content_block_start',
  'data: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}',
  '',
  'event: content_block_delta',
  'data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"ok"}}',
  '',
  'event: content_block_stop',
  'data: {"type":"content_block_stop","index":0}',
  '',
  'event: message_delta',
  'data: {"type":"message_delta","delta":{"stop_reason":"end_turn","stop_sequence":null}}',
  '',
  'event: message_stop',
  'data: {"type":"message_stop"}',
  '',
].join('\n')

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

let page = null
for (let i = 0; i < 80; i++) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()
    page = list.find((t) => t.type === 'page')
    if (page) break
  } catch {}
  await sleep(250)
}
if (!page) {
  console.error('DevTools 没起来')
  process.exit(2)
}

const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((ok, fail) => {
  ws.addEventListener('open', ok)
  ws.addEventListener('error', fail)
})
let seq = 0
const pending = new Map()
/** /messages 的请求体，按到达顺序存 */
const requests = []
let modelsHits = 0
ws.addEventListener('message', async (ev) => {
  const msg = JSON.parse(ev.data)
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg)
    pending.delete(msg.id)
    return
  }
  if (msg.method !== 'Fetch.requestPaused') {
    return
  }
  const { requestId, request } = msg.params
  const url = request.url
  // 页面在 localhost、接口在 api.deepseek.com：桩响应必须带 CORS 头，否则浏览器直接拦下
  const cors = [
    { name: 'Access-Control-Allow-Origin', value: '*' },
    { name: 'Access-Control-Allow-Headers', value: '*' },
    { name: 'Access-Control-Allow-Methods', value: 'GET,POST,DELETE,OPTIONS' },
  ]
  const fulfill = (body, contentType) =>
    send('Fetch.fulfillRequest', {
      requestId,
      responseCode: 200,
      responseHeaders: [{ name: 'Content-Type', value: contentType }, ...cors],
      body: Buffer.from(body).toString('base64'),
    })
  if (request.method === 'OPTIONS') {
    await fulfill('', 'text/plain')
    return
  }
  if (url.includes('/models')) {
    modelsHits += 1
    await fulfill(JSON.stringify(MODELS), 'application/json')
    return
  }
  if (url.includes('/messages')) {
    requests.push(JSON.parse(request.postData ?? '{}'))
    await fulfill(SSE, 'text/event-stream')
    return
  }
  if (url.includes('/balance')) {
    await fulfill('{"is_available":true,"balance_infos":[]}', 'application/json')
    return
  }
  await send('Fetch.continueRequest', { requestId })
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
  if (res.result?.exceptionDetails) throw new Error(res.result.exceptionDetails.text)
  return res.result?.result?.value
}
const waitFor = async (expression, timeoutMs = 15000) => {
  const began = Date.now()
  while (Date.now() - began < timeoutMs) {
    if (await evaluate(`!!(${expression})`)) return Date.now() - began
    await sleep(150)
  }
  return -1
}

const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}
const bodyHas = (text) => `(document.body.textContent || '').indexOf(${JSON.stringify(text)}) >= 0`
const chipText = () =>
  evaluate(`(document.querySelector('[data-role="model-chip"]') || {}).textContent || ''`)
/** 胶囊的生效档位与计算样式；用于高亮断言 */
const chipState = () =>
  evaluate(`(function () {
    var el = document.querySelector('[data-role="model-chip"]')
    if (!el) return null
    var s = getComputedStyle(el)
    return {
      effort: el.getAttribute('data-effort'),
      background: s.backgroundColor,
      color: s.color,
      border: s.borderTopColor
    }
  })()`)
/** 联网搜索按钮的选中态样式（同一组 token 的参照物） */
const searchState = () =>
  evaluate(`(function () {
    var el = document.querySelector('button[class*="toggle"][aria-pressed]')
    if (!el) return null
    var s = getComputedStyle(el)
    return { pressed: el.getAttribute('aria-pressed'), background: s.backgroundColor, color: s.color, border: s.borderTopColor }
  })()`)
const toggleSearch = async () => {
  await evaluate(`(function () {
    var el = document.querySelector('button[class*="toggle"][aria-pressed]')
    if (!el) return false
    el.click()
    return true
  })()`)
  await sleep(250)
}
/** 模型卡片的盒子与视口尺寸；卡片不在时为 null */
const cardBox = () =>
  evaluate(`(function () {
    var node = document.querySelector('[role="dialog"][aria-label="模型"]')
    if (!node) return null
    var box = node.getBoundingClientRect()
    return {
      left: box.left,
      top: box.top,
      right: box.right,
      bottom: box.bottom,
      width: box.width,
      height: box.height,
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight
    }
  })()`)
/** 四边都在视口内（±0.5px 容差），且宽高都大于零 */
const insideViewport = (box) =>
  Boolean(box) &&
  box.width > 0 &&
  box.height > 0 &&
  box.left >= -0.5 &&
  box.top >= -0.5 &&
  box.right <= box.innerWidth + 0.5 &&
  box.bottom <= box.innerHeight + 0.5
const click = (selector) => `(function () {
  var node = document.querySelector(${JSON.stringify(selector)})
  if (!node) return false
  node.click()
  return true
})()`
const clickByText = (text, selector = 'button') => `(function () {
  var nodes = document.querySelectorAll(${JSON.stringify(selector)})
  for (var i = 0; i < nodes.length; i++) {
    if ((nodes[i].textContent || '').trim() === ${JSON.stringify(text)} && !nodes[i].disabled) {
      nodes[i].click()
      return true
    }
  }
  return false
})()`
const clickDialogButton = (text) => `(function () {
  var dialog = document.querySelector('[role="dialog"]')
  if (!dialog) return false
  var nodes = dialog.querySelectorAll('button')
  for (var i = 0; i < nodes.length; i++) {
    if ((nodes[i].textContent || '').trim() === ${JSON.stringify(text)} && !nodes[i].disabled) {
      nodes[i].click()
      return true
    }
  }
  return false
})()`
const openPicker = async () => {
  await evaluate(click('[data-role="model-chip"]'))
  return waitFor(`document.querySelector('[role="dialog"][aria-label="模型"]')`)
}
const closePicker = async () => {
  await evaluate(
    `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`
  )
  await sleep(150)
}
const sendMessage = async (text) => {
  await evaluate(`(function () {
    var ta = document.querySelector('textarea')
    var setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set
    setter.call(ta, ${JSON.stringify(text)})
    ta.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  })()`)
  await sleep(200)
  await evaluate(click('button[aria-label="发送"]'))
  return waitFor(bodyHas(text), 8000)
}

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('DOM.enable')
  await send('Fetch.enable', { patterns: [{ urlPattern: '*api.deepseek.com*' }] })
  await send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true,
    screenWidth: 390,
    screenHeight: 844,
  })
  // 先铺好本机设置：默认模型与默认档位，避免首屏显示内置清单。
  // 只在缺值时写入——后半段要用「重新加载后仍是 ghost-model」验证芯片的兜底。
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `if (!localStorage.getItem('chat-demo:api-key')) localStorage.setItem('chat-demo:api-key', 'sk-probe-not-real');
             if (!localStorage.getItem('chat-demo:model')) localStorage.setItem('chat-demo:model', 'probe-alpha');
             if (!localStorage.getItem('chat-demo:effort')) localStorage.setItem('chat-demo:effort', 'high');
             localStorage.setItem('chat-demo:disclaimer-ack', '1');`,
  })
  await send('Page.navigate', { url: `http://127.0.0.1:${WEB_PORT}/` })
  await waitFor(
    `document.getElementById('root') && document.getElementById('root').children.length > 0`
  )
  await evaluate(clickByText('我知道了'))
  await sleep(300)

  // ---- A. 清单来自接口，芯片显示默认模型与默认档 ----
  check(
    '拉到了 /models 桩数据',
    (await waitFor(`document.querySelector('[data-role="model-chip"]')`)) >= 0
  )
  await waitFor(
    `(document.querySelector('[data-role="model-chip"]') || {}).textContent.includes('Probe Alpha')`
  )
  const chip0 = await chipText()
  check('芯片显示默认模型与默认档', chip0.includes('Probe Alpha') && chip0.includes('高'), chip0)
  check('/models 至少被请求过一次', modelsHits >= 1, String(modelsHits))

  // 主页默认档是高：胶囊应带高亮，且与联网搜索选中态用同一组颜色
  const homeChip = await chipState()
  check('主页：高档胶囊带 data-effort=high', homeChip?.effort === 'high', JSON.stringify(homeChip))
  check(
    '主页：高档胶囊底色不是透明',
    homeChip?.background !== 'rgba(0, 0, 0, 0)',
    homeChip?.background
  )
  const activeBg = homeChip?.background
  await toggleSearch()
  const searchOn = await searchState()
  check(
    '胶囊高亮与联网搜索选中态同色（底 / 字 / 边）',
    Boolean(searchOn) &&
      searchOn.pressed === 'true' &&
      homeChip.background === searchOn.background &&
      homeChip.color === searchOn.color &&
      homeChip.border === searchOn.border,
    JSON.stringify({ chip: homeChip, search: searchOn })
  )
  await toggleSearch()

  // ---- B. 卡片：只列支持的档 ----
  check('点开模型卡片', (await openPicker()) >= 0)
  // 芯片靠左、卡片固定 320 宽：定位把右边缘对齐芯片时左边缘会算成负数，整块飞出屏幕左侧
  await sleep(200)
  const homeBox = await cardBox()
  check('主页：卡片完整落在视口内', insideViewport(homeBox), JSON.stringify(homeBox))
  const effortButtons =
    await evaluate(`Array.from(document.querySelectorAll('[role="dialog"][aria-label="模型"] button')).map(function (b) {
    return { text: (b.textContent || '').trim(), disabled: b.disabled }
  }).filter(function (b) { return ['关闭', '低', '高', '最高'].indexOf(b.text) >= 0 })`)
  const enabled = effortButtons.filter((item) => !item.disabled).map((item) => item.text)
  check(
    'probe-alpha 支持低 / 高 / 最高，四档中三档可用',
    effortButtons.length === 4 && enabled.join(',') === '关闭,低,高,最高',
    JSON.stringify(enabled)
  )
  check(
    '卡片列出模型与档位',
    (await evaluate(
      `document.querySelectorAll('[role="dialog"][aria-label="模型"] [role="radio"]').length`
    )) >= 9
  )

  // ---- C. 切到不支持最高档的模型，档位按该模型可用档收窄 ----
  check('切到 Probe Text', await evaluate(clickDialogButton('Probe Text')))
  await sleep(300)
  const chip1 = await chipText()
  check('芯片跟着切到 Probe Text', chip1.includes('Probe Text'), chip1)
  await closePicker()
  await openPicker()
  const textEnabled =
    await evaluate(`Array.from(document.querySelectorAll('[role="dialog"][aria-label="模型"] button')).filter(function (b) {
    return ['关闭', '低', '高', '最高'].indexOf((b.textContent || '').trim()) >= 0 && !b.disabled
  }).map(function (b) { return (b.textContent || '').trim() })`)
  check(
    'Probe Text 只有低 / 高，最高被禁用',
    textEnabled.join(',') === '关闭,低,高',
    JSON.stringify(textEnabled)
  )

  // ---- D. 选最高档（Probe Text 不支持）——先换成 Probe Alpha 再选 ----
  await evaluate(clickDialogButton('Probe Alpha'))
  await sleep(200)
  check('选「最高」', await evaluate(clickDialogButton('最高')))
  await sleep(200)
  await closePicker()
  const chip2 = await chipText()
  check('芯片显示最高档', chip2.includes('最高'), chip2)
  const maxChip = await chipState()
  check(
    '「最高」档胶囊仍高亮（同色）',
    maxChip?.effort === 'max' && maxChip.background === activeBg,
    JSON.stringify(maxChip)
  )
  const shotActive = await send('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: false,
  })
  await writeFile(
    join(REPO, 'screenshots', 'model-chip-active.png'),
    Buffer.from(shotActive.result.data, 'base64')
  )
  check(
    '每个模型各记一份：probe-alpha 记为 max',
    (await evaluate(
      `(JSON.parse(localStorage.getItem('chat-demo:effort-by-model') || '{}') || {})['probe-alpha']`
    )) === 'max'
  )

  // ---- E. 不支持图片的模型：贴图立刻 toast ----
  await openPicker()
  await evaluate(clickDialogButton('Probe Text'))
  await sleep(200)
  await closePicker()
  const doc = await send('DOM.getDocument')
  const input = await send('DOM.querySelector', {
    nodeId: doc.result.root.nodeId,
    selector: 'input[type="file"]',
  })
  await send('DOM.setFileInputFiles', { files: [IMAGE], nodeId: input.result.nodeId })
  const toast = await waitFor(bodyHas('不支持图片'), 4000)
  check('当前模型不支持图片时立刻提示', toast >= 0)

  // ---- F. 请求体带上模型与档位 ----
  await sendMessage('探针：带档位发送')
  const waited = await waitFor(`true`, 200)
  await sleep(1200)
  const sent = requests.at(-1)
  check('发出了 /messages', Boolean(sent), JSON.stringify(sent?.model))
  check('请求体带上会话选的模型', sent?.model === 'probe-text', String(sent?.model))
  check(
    '请求体带 output_config.effort',
    sent?.output_config?.effort === 'high',
    JSON.stringify(sent?.output_config)
  )
  check(
    '开思考时 thinking.type 为 enabled',
    sent?.thinking?.type === 'enabled',
    JSON.stringify(sent?.thinking)
  )
  void waited

  // ---- G. 会话建立后选择仍在；恢复默认回到设置值 ----
  const chip3 = await chipText()
  check('新会话继承了首条消息前的选择', chip3.includes('Probe Text') && chip3.includes('高'), chip3)
  const sessionChip = await chipState()
  check(
    '会话页：高档胶囊同样高亮',
    sessionChip?.effort === 'high' && sessionChip.background === activeBg,
    JSON.stringify(sessionChip)
  )
  await openPicker()
  // 会话页的芯片位置与主页不同（多了会话标题栏），定位照样要整块落在视口内
  await sleep(200)
  const sessionBox = await cardBox()
  check('会话页：卡片完整落在视口内', insideViewport(sessionBox), JSON.stringify(sessionBox))
  check('卡片标出「本会话已设置」', await evaluate(bodyHas('本会话已设置')))
  check('点恢复默认', await evaluate(clickDialogButton('恢复默认')))
  await sleep(200)
  await closePicker()
  const chip4 = await chipText()
  // 默认模型 probe-alpha 自己记得 max，所以恢复默认后是「Probe Alpha · 最高」
  check(
    '恢复默认后回到默认模型与该模型记住的档位',
    chip4.includes('Probe Alpha') && chip4.includes('最高'),
    chip4
  )

  // ---- H. 没有 effort 的模型：只剩关闭，请求体不带 output_config ----
  await openPicker()
  await evaluate(clickDialogButton('Probe Plain'))
  await sleep(200)
  const plainEnabled =
    await evaluate(`Array.from(document.querySelectorAll('[role="dialog"][aria-label="模型"] button')).filter(function (b) {
    return ['关闭', '低', '高', '最高'].indexOf((b.textContent || '').trim()) >= 0 && !b.disabled
  }).map(function (b) { return (b.textContent || '').trim() })`)
  check(
    '没有 effort 的模型只剩「关闭」可用',
    plainEnabled.join(',') === '关闭',
    JSON.stringify(plainEnabled)
  )
  await closePicker()
  const chip5 = await chipText()
  check('芯片显示关闭', chip5.includes('关闭'), chip5)
  const offChip = await chipState()
  check(
    '关闭时胶囊不高亮（off + 透明底）',
    offChip?.effort === 'off' && offChip.background === 'rgba(0, 0, 0, 0)',
    JSON.stringify(offChip)
  )
  const shotOff = await send('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: false,
  })
  await writeFile(
    join(REPO, 'screenshots', 'model-chip-off.png'),
    Buffer.from(shotOff.result.data, 'base64')
  )
  await sendMessage('探针：关闭思考发送')
  await sleep(1200)
  const sent2 = requests.at(-1)
  check(
    '关闭时请求体不带 output_config',
    sent2?.output_config === undefined,
    JSON.stringify(sent2?.output_config)
  )
  check(
    '关闭时 thinking.type 为 disabled',
    sent2?.thinking?.type === 'disabled',
    JSON.stringify(sent2?.thinking)
  )
  check('关闭时模型是 probe-plain', sent2?.model === 'probe-plain', String(sent2?.model))

  // ---- I. 会话里记着一个清单里没有的模型 id：芯片要显示 id 本身，不能卡在加载占位 ----
  await evaluate(`localStorage.setItem('chat-demo:model', 'ghost-model')`)
  // 同地址导航要等新文档接手，否则读到的还是旧页面的芯片
  const timeOrigin = await evaluate('performance.timeOrigin')
  await send('Page.navigate', { url: `http://127.0.0.1:${WEB_PORT}/` })
  await waitFor(`performance.timeOrigin !== ${timeOrigin}`)
  await waitFor(
    `document.getElementById('root') && document.getElementById('root').children.length > 0`
  )
  await waitFor(`!!document.querySelector('[data-role="model-chip"]')`)
  await sleep(500)
  const chip6 = await chipText()
  check('清单里没有该 id 时芯片显示 id 本身', chip6.includes('ghost-model'), chip6)
  check('不会卡在「正在获取模型清单」', !chip6.includes('正在获取'), chip6)

  // ---- J. 换一把 Key：缓存不能跨 Key 复用，必须重拉一次清单 ----
  const hitsBefore = modelsHits
  await evaluate(`localStorage.setItem('chat-demo:api-key', 'sk-probe-second')`)
  const originBeforeKey = await evaluate('performance.timeOrigin')
  await send('Page.navigate', { url: `http://127.0.0.1:${WEB_PORT}/` })
  await waitFor(`performance.timeOrigin !== ${originBeforeKey}`)
  await waitFor(
    `document.getElementById('root') && document.getElementById('root').children.length > 0`
  )
  await sleep(1500)
  check(
    '换 Key 后清单重新拉取（缓存不跨 Key）',
    modelsHits > hitsBefore,
    `${hitsBefore} → ${modelsHits}`
  )

  // ---- K. 续写一条只有 thinking 布尔值的旧回复：请求体必须仍是开思考 ----
  // 这条盯的是复审修掉的 bug 1：会话当前选「关闭」时，旧回复的思考不能被续丢。
  await evaluate(`localStorage.setItem('chat-demo:model', 'probe-text')`)
  const originContinue = await evaluate('performance.timeOrigin')
  await send('Page.navigate', { url: `http://127.0.0.1:${WEB_PORT}/` })
  await waitFor(`performance.timeOrigin !== ${originContinue}`)
  await waitFor(
    `document.getElementById('root') && document.getElementById('root').children.length > 0`
  )
  const seeded = await evaluate(`new Promise(function (resolve, reject) {
    var req = indexedDB.open('chat-demo')
    req.onerror = function () { reject(req.error) }
    req.onsuccess = function () {
      var db = req.result
      var now = Date.now()
      var tx = db.transaction(['sessions', 'sessionSummaries'], 'readwrite')
      tx.objectStore('sessions').put({
        id: 'probe-cont',
        title: '续写检查',
        createdAt: now,
        updatedAt: now,
        prefs: { model: 'probe-text', effort: 'off' },
        messages: [
          { id: 'probe-cont-u', role: 'user', content: '续写检查', files: [], createdAt: now - 2000 },
          {
            id: 'probe-cont-a',
            role: 'assistant',
            createdAt: now - 1000,
            model: 'probe-text',
            thinking: true,
            prefix: true,
            status: 'stopped',
            blocks: [{ type: 'text', text: '旧回答' }],
            latestReminder: '2026-12-01,星期一,Web,中文',
          }
        ]
      })
      tx.objectStore('sessionSummaries').put({
        id: 'probe-cont',
        title: '续写检查',
        createdAt: now,
        updatedAt: now
      })
      tx.oncomplete = function () { db.close(); resolve(true) }
      tx.onerror = function () { reject(tx.error) }
    }
  })`)
  check('塞进一条旧格式的续写会话', seeded === true)

  const originContinue2 = await evaluate('performance.timeOrigin')
  await send('Page.navigate', { url: `http://127.0.0.1:${WEB_PORT}/` })
  await waitFor(`performance.timeOrigin !== ${originContinue2}`)
  await waitFor(
    `document.getElementById('root') && document.getElementById('root').children.length > 0`
  )
  await sleep(400)
  await evaluate(`(function () {
    var button = document.querySelector('button[aria-label="打开边栏"]')
    if (button) { button.click() }
  })()`)
  await waitFor(bodyHas('续写检查'))
  await sleep(500)
  const opened = await evaluate(`(function () {
    var nodes = document.querySelectorAll('div')
    for (var index = 0; index < nodes.length; index++) {
      if ((nodes[index].textContent || '').trim() === '续写检查') {
        var rect = nodes[index].getBoundingClientRect()
        if (rect.width > 10 && rect.height > 10 && rect.x >= 0) {
          return { x: Math.round(rect.x + rect.width / 2), y: Math.round(rect.y + rect.height / 2) }
        }
      }
    }
    return null
  })()`)
  if (opened) {
    await send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x: opened.x,
      y: opened.y,
      button: 'left',
      clickCount: 1,
    })
    await send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x: opened.x,
      y: opened.y,
      button: 'left',
      clickCount: 1,
    })
  }
  check('点开旧会话', Boolean(opened))
  await waitFor(bodyHas('旧回答'))
  const requestsBeforeContinue = requests.length
  await evaluate(clickByText('继续生成'))
  await sleep(1500)
  const continued = requests.length > requestsBeforeContinue ? requests.at(-1) : undefined
  check('续写真的发了请求', Boolean(continued))
  check(
    '续写保留思考（thinking.type 为 enabled）',
    continued?.thinking?.type === 'enabled',
    JSON.stringify(continued?.thinking)
  )
  check(
    '续写档位按旧开关还原成「高」',
    continued?.output_config?.effort === 'high',
    JSON.stringify(continued?.output_config)
  )

  // ---- L. 同一会话切换 pro / flash，直接抓请求体比较扩展字段 ----
  await openPicker()
  check('切到 pro', await evaluate(clickDialogButton('DeepSeek V4 Pro')))
  await closePicker()
  const beforePro = requests.length
  await sendMessage('探针：pro 普通请求')
  await sleep(800)
  const pro = requests.length > beforePro ? requests.at(-1) : undefined
  check('pro 请求确实发出', pro?.model === 'deepseek-v4-pro', pro?.model)
  check(
    'pro 不带 tools、title、safety_check',
    pro && !('tools' in pro) && !('title' in pro) && !('safety_check' in pro),
    JSON.stringify({ tools: pro?.tools, title: pro?.title, safety_check: pro?.safety_check })
  )
  check(
    'pro 的 messages 不含 latest_reminder',
    Array.isArray(pro?.messages) &&
      pro.messages.every((message) => message.role !== 'latest_reminder'),
    JSON.stringify((pro?.messages || []).map((message) => message.role))
  )
  check(
    'pro 仍保留历史与当前提问',
    Array.isArray(pro?.messages) &&
      pro.messages.some((message) => message.role === 'user') &&
      pro.messages.some((message) => message.role === 'assistant'),
    JSON.stringify((pro?.messages || []).map((message) => message.role))
  )

  await openPicker()
  check('切回 flash', await evaluate(clickDialogButton('DeepSeek Flash')))
  await closePicker()
  await toggleSearch()
  const beforeFlash = requests.length
  await sendMessage('探针：flash 扩展请求')
  await sleep(800)
  const flash = requests.length > beforeFlash ? requests.at(-1) : undefined
  check('flash 请求确实发出', flash?.model === 'deepseek-flash', flash?.model)
  check(
    'flash 保留搜索、读链接与安全审核',
    flash?.tools?.some((tool) => tool.name === 'deepseek_web_search') &&
      flash?.tools?.some((tool) => tool.name === 'deepseek_read_url') &&
      flash?.safety_check?.level === 'high',
    JSON.stringify({ tools: flash?.tools, safety_check: flash?.safety_check })
  )
  check(
    'flash 仍带 latest_reminder',
    Array.isArray(flash?.messages) &&
      flash.messages.some((message) => message.role === 'latest_reminder'),
    JSON.stringify((flash?.messages || []).map((message) => message.role))
  )
  check(
    'flash 的每条 latest_reminder 都紧挨 user 之前',
    Array.isArray(flash?.messages) &&
      flash.messages.every(
        (message, index) =>
          message.role !== 'latest_reminder' || flash.messages[index + 1]?.role === 'user'
      ),
    JSON.stringify((flash?.messages || []).map((message) => message.role))
  )

  const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
  await writeFile(SHOT, Buffer.from(shot.result.data, 'base64'))

  const failed = results.filter((ok) => !ok).length
  console.log(`\n${results.length - failed}/${results.length} 通过`)
  process.exitCode = failed === 0 ? 0 : 1
} catch (error) {
  console.error('探针异常：', error)
  process.exitCode = 1
} finally {
  ws.close()
  chrome.kill()
  server.kill()
}
