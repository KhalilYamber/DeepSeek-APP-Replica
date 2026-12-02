// 探针：设置页「模型」与「供应商」——默认模型与思考深度、模型能力表、窄屏横向滚动。
// 全程不碰真实接口：/models 用桩数据，余额与其它接口一律回空余额。
// 用法：先 pnpm build，再 node _probe/model-settings.mjs
import { spawn } from 'node:child_process'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = resolve(fileURLToPath(new URL('.', import.meta.url)), '..')
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const PORT = 9597
const WEB_PORT = 8165
const PROFILE = join(tmpdir(), 'model-settings-probe-profile')
const ORIGIN = `http://127.0.0.1:${WEB_PORT}`

/** 三个模型：能看图且三档齐的 alpha、只到高的纯文本 text、没有 effort 的 plain */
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
  ],
}

/** 余额与其它接口都回这一句：没有余额行，界面不显示余额，但不报错 */
const BALANCE = '{"is_available":true,"balance_infos":[]}'

/** 页面脚本跑之前就把本机设置铺好，免得先弹「使用前须知」把点击吃掉 */
const PRESET = `localStorage.setItem('chat-demo:disclaimer-ack', '1');
localStorage.setItem('chat-demo:api-key', 'sk-probe-not-real');
localStorage.setItem('chat-demo:model', 'probe-alpha');
localStorage.setItem('chat-demo:effort', 'high');`

await rm(PROFILE, { recursive: true, force: true })
await mkdir(join(REPO, 'screenshots'), { recursive: true })

const server = spawn(
  process.execPath,
  [join(REPO, 'tools/serve.mjs'), join(REPO, 'dist'), String(WEB_PORT)],
  { cwd: REPO, stdio: 'ignore' }
)
for (let i = 0; i < 60; i++) {
  try {
    await fetch(`${ORIGIN}/`)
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
/** /models 被请求了几次：刷新按钮那条断言靠它 */
let modelsHits = 0

const send = (method, params = {}) =>
  new Promise((ok) => {
    const id = ++seq
    pending.set(id, ok)
    ws.send(JSON.stringify({ id, method, params }))
  })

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
  if (request.url.includes('/models')) {
    modelsHits += 1
    await fulfill(JSON.stringify(MODELS), 'application/json')
    return
  }
  await fulfill(BALANCE, 'application/json')
})

const evaluate = async (expression) => {
  const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (res.result?.exceptionDetails) {
    throw new Error(`${res.result.exceptionDetails.text}: ${expression.slice(0, 120)}`)
  }
  return res.result?.result?.value
}

const waitFor = async (expression, timeoutMs = 15000) => {
  const began = Date.now()
  while (Date.now() - began < timeoutMs) {
    if (await evaluate(`!!(${expression})`)) return Date.now() - began
    await sleep(120)
  }
  return -1
}

const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`)
}

const shots = []
const shoot = async (file) => {
  const res = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
  if (!res.result?.data) {
    throw new Error('截图失败')
  }
  const path = join(REPO, 'screenshots', file)
  await writeFile(path, Buffer.from(res.result.data, 'base64'))
  shots.push(path)
  console.log(`截图: ${path}`)
}

const clickSelector = (selector) => `(function () {
  var node = document.querySelector(${JSON.stringify(selector)})
  if (!node || node.disabled) return false
  node.click()
  return true
})()`

const clickButtonText = (text) => `(function () {
  var nodes = document.querySelectorAll('button')
  for (var i = 0; i < nodes.length; i++) {
    if ((nodes[i].textContent || '').trim() === ${JSON.stringify(text)} && !nodes[i].disabled) {
      nodes[i].click()
      return true
    }
  }
  return false
})()`

/** Select 的触发器：按 aria-label 找，读它当前显示的档位/模型名 */
const selectText = (label) => `(function () {
  var nodes = document.querySelectorAll('button[aria-haspopup="listbox"]')
  for (var i = 0; i < nodes.length; i++) {
    if (nodes[i].getAttribute('aria-label') === ${JSON.stringify(label)}) {
      return (nodes[i].textContent || '').trim()
    }
  }
  return ''
})()`

const openSelect = async (label) => {
  await evaluate(`(function () {
    var nodes = document.querySelectorAll('button[aria-haspopup="listbox"]')
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].getAttribute('aria-label') === ${JSON.stringify(label)}) {
        nodes[i].click()
        return true
      }
    }
    return false
  })()`)
  return waitFor(`(function () {
    var menus = document.querySelectorAll('[role="listbox"]')
    for (var i = 0; i < menus.length; i++) {
      if (menus[i].getAttribute('aria-label') === ${JSON.stringify(label)}) return true
    }
    return false
  })()`)
}

/** 菜单挂在 body 上（createPortal），选项按 aria-selected 那套 role 找 */
const menuOptions = (label) => `(function () {
  var menus = document.querySelectorAll('[role="listbox"]')
  for (var i = 0; i < menus.length; i++) {
    if (menus[i].getAttribute('aria-label') !== ${JSON.stringify(label)}) continue
    return Array.prototype.map.call(menus[i].querySelectorAll('[role="option"]'), function (option) {
      return (option.textContent || '').trim()
    })
  }
  return null
})()`

/** 点开着的菜单里那一项；菜单随选中自动收起 */
const pickOption = async (label, optionText) => {
  const clicked = await evaluate(`(function () {
    var menus = document.querySelectorAll('[role="listbox"]')
    for (var i = 0; i < menus.length; i++) {
      if (menus[i].getAttribute('aria-label') !== ${JSON.stringify(label)}) continue
      var options = menus[i].querySelectorAll('[role="option"]')
      for (var j = 0; j < options.length; j++) {
        if ((options[j].textContent || '').trim() === ${JSON.stringify(optionText)}) {
          options[j].click()
          return true
        }
      }
    }
    return false
  })()`)
  await sleep(250)
  return clicked
}

const pressEscape = () =>
  evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true`)

const stored = (key) => evaluate(`localStorage.getItem(${JSON.stringify(key)})`)

const openSettings = async () => {
  // 移动端侧栏是抽屉、只在打开时才挂载：先点顶栏「打开边栏」；桌面端侧栏常驻，这一步自然跳过
  if (await evaluate(`!!document.querySelector('button[aria-label="打开边栏"]')`)) {
    await evaluate(clickSelector('button[aria-label="打开边栏"]'))
    await sleep(450)
  }
  const clicked = await evaluate(clickButtonText('设置'))
  const ready = await waitFor(`document.querySelector('[role="tab"]')`)
  return clicked && ready >= 0
}

const openSection = async (label) => {
  const clicked = await evaluate(clickButtonText(label))
  await sleep(350)
  return clicked
}

/** 刷新按钮点下去后等 /models 再来一次 */
const waitForModels = async (before) => {
  for (let i = 0; i < 100; i++) {
    if (modelsHits > before) return modelsHits
    await sleep(100)
  }
  return modelsHits
}

/**
 * 一轮 = 一个视口。
 * 桌面那轮出两张主截图；窄屏那轮只出横滚那张，免得把桌面的两张覆盖掉。
 */
const ROUNDS = [
  {
    label: '1280×800',
    width: 1280,
    height: 800,
    dpr: 1,
    mobile: false,
    narrow: false,
    modelsShot: 'model-settings-models.png',
    providerShot: 'model-settings-provider.png',
  },
  {
    label: '390×844@2',
    width: 390,
    height: 844,
    dpr: 2,
    mobile: true,
    narrow: true,
    modelsShot: null,
    providerShot: 'model-settings-provider-mobile.png',
  },
]

const runRound = async (round) => {
  const tag = `[${round.label}]`
  const mark = results.length

  // 每轮都从干净的本地存储起步：上一轮写下的清单缓存会让这一轮直接跳过 /models
  await send('Storage.clearDataForOrigin', { origin: ORIGIN, storageTypes: 'local_storage' })
  await send('Emulation.setTouchEmulationEnabled', {
    enabled: round.mobile,
    maxTouchPoints: round.mobile ? 5 : 1,
  })
  await send('Emulation.setEmulatedMedia', {
    features: round.mobile
      ? [
          { name: 'hover', value: 'none' },
          { name: 'pointer', value: 'coarse' },
        ]
      : [],
  })
  await send('Emulation.setDeviceMetricsOverride', {
    width: round.width,
    height: round.height,
    deviceScaleFactor: round.dpr,
    mobile: round.mobile,
    screenWidth: round.width,
    screenHeight: round.height,
  })
  await send('Page.navigate', { url: `${ORIGIN}/` })
  await waitFor(`document.getElementById('root') && document.getElementById('root').children.length > 0`)
  await sleep(600)

  // ---- A. 打开设置，导航里该有「个性化」与「供应商」，不再有独立的「模型」页 ----
  check(`${tag} 打开设置弹窗`, await openSettings())
  const navTexts = await evaluate(
    `Array.prototype.map.call(document.querySelectorAll('[role="tab"]'), function (el) {
      return (el.textContent || '').trim()
    })`
  )
  check(
    `${tag} 设置导航里有「个性化」与「供应商」`,
    Array.isArray(navTexts) && navTexts.indexOf('个性化') >= 0 && navTexts.indexOf('供应商') >= 0,
    JSON.stringify(navTexts)
  )
  check(
    `${tag} 不再有独立的「模型」页`,
    Array.isArray(navTexts) && navTexts.indexOf('模型') < 0,
    JSON.stringify(navTexts)
  )

  // ---- B. API Key 已经搬到供应商：数据管理里不该再有输入框 ----
  await openSection('数据管理')
  const dataPanel = await evaluate(`(function () {
    var panel = document.querySelector('[role="tabpanel"]')
    if (!panel) return null
    return {
      passwordInputs: panel.querySelectorAll('input[type="password"]').length,
      mentionsApiKey: (panel.textContent || '').indexOf('输入 API Key') >= 0,
    }
  })()`)
  check(
    `${tag} 「数据管理」里没有 API Key 输入框`,
    Boolean(dataPanel) && dataPanel.passwordInputs === 0 && !dataPanel.mentionsApiKey,
    JSON.stringify(dataPanel)
  )

  // ---- C. 个性化：末尾两行默认模型与思考深度，且预置值生效 ----
  await openSection('个性化')
  const modelsText = await evaluate(`(document.querySelector('[role="tabpanel"]') || {}).textContent || ''`)
  check(`${tag} 「个性化」里有「默认模型」一行`, modelsText.includes('默认模型'))
  check(`${tag} 「个性化」里有「默认思考深度」一行`, modelsText.includes('默认思考深度'))

  const listed = await waitFor(`(function () {
    try {
      var cache = JSON.parse(localStorage.getItem('chat-demo:model-list') || 'null')
      return !!cache && Array.isArray(cache.models) && cache.models.length === 3
    } catch (error) {
      return false
    }
  })()`)
  check(`${tag} /models 桩数据进了模型清单`, listed >= 0)
  await sleep(200)

  const modelLabel = await evaluate(selectText('默认模型'))
  const effortLabel = await evaluate(selectText('默认思考深度'))
  check(`${tag} 预置的默认模型是 probe-alpha`, modelLabel === 'Probe Alpha', modelLabel)
  check(`${tag} 预置的默认思考深度是「高」`, effortLabel === '高', effortLabel)

  // ---- D. 先把档位抬到「最高」，再换模型：这样才真的会走到夹档那条路 ----
  await openSelect('默认思考深度')
  const pickedMax = await pickOption('默认思考深度', '最高')
  await sleep(300)
  const effortAtMax = await stored('chat-demo:effort')
  check(`${tag} 选「最高」后可点且落盘为 max`, pickedMax && effortAtMax === 'max', String(effortAtMax))

  await openSelect('默认模型')
  const pickedText = await pickOption('默认模型', 'Probe Text')
  await sleep(400)
  const modelAfter = await stored('chat-demo:model')
  const effortAfter = await stored('chat-demo:effort')
  check(`${tag} 切到 Probe Text 后默认模型落盘`, pickedText && modelAfter === 'probe-text', String(modelAfter))
  check(
    `${tag} 换模型后档位落在 probe-text 支持的档`,
    effortAfter === 'low' || effortAfter === 'high',
    String(effortAfter)
  )
  check(
    `${tag} 夹档取 probe-text 的默认档「高」`,
    effortAfter === 'high',
    String(effortAfter)
  )

  await openSelect('默认思考深度')
  const effortOptions = await evaluate(menuOptions('默认思考深度'))
  await pressEscape()
  await sleep(200)
  check(
    `${tag} 切模型后「默认思考深度」不再有「最高」`,
    Array.isArray(effortOptions) &&
      effortOptions.indexOf('最高') < 0 &&
      effortOptions.join(',') === '关闭,低,高',
    JSON.stringify(effortOptions)
  )
  const shownEffort = await evaluate(selectText('默认思考深度'))
  check(`${tag} 触发器显示的档位和夹过的值一致`, shownEffort === '高', shownEffort)

  if (round.modelsShot) {
    // 默认模型这两行现在排在「个性化」末尾，截图前把它们滚到视野中间，别只拍到字体大小那几行
    await evaluate(`(function () {
      var nodes = document.querySelectorAll('button[aria-haspopup="listbox"]')
      for (var i = 0; i < nodes.length; i++) {
        if (nodes[i].getAttribute('aria-label') === '默认模型') {
          nodes[i].scrollIntoView({ block: 'center' })
          return true
        }
      }
      return false
    })()`)
    await sleep(250)
    await shoot(round.modelsShot)
  }

  // ---- E. 供应商：API Key 输入框、能力表三行 ----
  await openSection('供应商')
  await waitFor(`document.querySelector('[role="tabpanel"] table')`)

  // 已存过 Key 时只显示掩码，点编辑按钮才会出现输入框
  let keyInput = await evaluate(`!!document.querySelector('[role="tabpanel"] input[type="password"]')`)
  if (!keyInput) {
    await evaluate(clickSelector('button[aria-label="修改 API Key"]'))
    await sleep(300)
    keyInput = await evaluate(`!!document.querySelector('[role="tabpanel"] input[type="password"]')`)
  }
  check(`${tag} 「供应商」里有 API Key 输入框`, keyInput)

  const rows = await evaluate(`Array.prototype.map.call(
    document.querySelectorAll('[role="tabpanel"] table tbody tr'),
    function (row) {
      return (row.textContent || '').replace(/\\s+/g, ' ').trim()
    }
  )`)
  check(`${tag} 能力表三行`, Array.isArray(rows) && rows.length === 3, JSON.stringify(rows && rows.length))
  const alphaRow = (rows || []).find((text) => text.indexOf('probe-alpha') >= 0) || ''
  const plainRow = (rows || []).find((text) => text.indexOf('probe-plain') >= 0) || ''
  check(`${tag} probe-alpha 行有上下文窗口 128,000`, alphaRow.includes('128,000'), alphaRow)
  check(`${tag} probe-alpha 行有「低、高、最高」`, alphaRow.includes('低、高、最高'), alphaRow)
  check(`${tag} probe-plain 行只有「仅关闭」`, plainRow.includes('仅关闭'), plainRow)

  const refresh = await evaluate(`(function () {
    var nodes = document.querySelectorAll('button')
    for (var i = 0; i < nodes.length; i++) {
      if ((nodes[i].textContent || '').trim() === '刷新清单') {
        return { text: '刷新清单', disabled: nodes[i].disabled }
      }
    }
    return null
  })()`)
  check(
    `${tag} 刷新按钮存在且可点`,
    Boolean(refresh) && refresh.disabled === false,
    JSON.stringify(refresh)
  )
  const hitsBefore = modelsHits
  await evaluate(clickButtonText('刷新清单'))
  const hitsAfter = await waitForModels(hitsBefore)
  check(
    `${tag} 点刷新后 /models 又被请求一次`,
    hitsAfter > hitsBefore,
    `${hitsBefore} → ${hitsAfter}`
  )

  // ---- F. 窄屏：表格自己横滚，弹窗不许把页面撑宽 ----
  if (round.narrow) {
    await evaluate(`(function () {
      var table = document.querySelector('[role="tabpanel"] table')
      if (table) table.scrollIntoView({ block: 'nearest' })
      return true
    })()`)
    await sleep(250)
    const fit = await evaluate(`(function () {
      var table = document.querySelector('[role="tabpanel"] table')
      var box = table ? table.parentElement : null
      return {
        scrollWidth: box ? box.scrollWidth : 0,
        clientWidth: box ? box.clientWidth : 0,
        documentWidth: document.documentElement.scrollWidth,
        viewportWidth: window.innerWidth,
      }
    })()`)
    check(
      `${tag} 供应商表格容器可以横向滚动`,
      fit.scrollWidth > fit.clientWidth,
      `${fit.scrollWidth} > ${fit.clientWidth}`
    )
    check(
      `${tag} 设置弹窗没有把页面撑宽`,
      fit.documentWidth <= fit.viewportWidth + 1,
      `${fit.documentWidth} <= ${fit.viewportWidth}`
    )
  }

  await evaluate(`(function () {
    var table = document.querySelector('[role="tabpanel"] table')
    if (table) table.scrollIntoView({ block: 'nearest' })
    return true
  })()`)
  await sleep(250)
  await shoot(round.providerShot)

  const roundResults = results.slice(mark)
  const roundFailed = roundResults.filter((ok) => !ok).length
  console.log(`${tag} ${roundResults.length - roundFailed}/${roundResults.length} 通过\n`)
}

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Fetch.enable', { patterns: [{ urlPattern: '*api.deepseek.com*' }] })
  await send('Page.addScriptToEvaluateOnNewDocument', { source: PRESET })

  for (const round of ROUNDS) {
    await runRound(round)
  }

  const failed = results.filter((ok) => !ok).length
  console.log(`${results.length - failed}/${results.length} 通过`)
  for (const path of shots) {
    console.log(`截图: ${path}`)
  }
  process.exitCode = failed === 0 ? 0 : 1
} catch (error) {
  console.error('探针异常：', error)
  process.exitCode = 1
} finally {
  ws.close()
  chrome.kill()
  server.kill()
  await sleep(300)
}
