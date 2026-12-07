// 探针：上下文面板的三层信息（占用 / 容量 / 压缩动作）、摘要草稿预览、应用与撤销，
// 以及真实 400 超限的错误气泡如何打开同一个压缩流程。不请求真实接口。
// 用法：先 pnpm build（或设 PROBE_DIST 指向同一构建配置的临时产物），再 node _probe/context-panel.mjs
import { spawn } from 'node:child_process'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = resolve(fileURLToPath(new URL('.', import.meta.url)), '..')
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const PORT = 9591
const WEB_PORT = 8164
const PROFILE = join(tmpdir(), 'context-panel-probe')
// PROBE_SHOTS 可在沙箱里指向可写目录；默认仍落到仓库的 screenshots/
const SHOTS = resolve(process.env.PROBE_SHOTS ?? join(REPO, 'screenshots'))
const CONTEXT =
  "This model's maximum context length is 1,048,576 tokens. However, you requested 1,049,287 tokens (961,747 in the messages, 87,540 in the completion)."

await rm(PROFILE, { recursive: true, force: true })
await mkdir(SHOTS, { recursive: true })

// PROBE_DIST 可在不能重建 dist 的环境里指向同一份构建配置产出的临时目录
const WEB_ROOT = resolve(process.env.PROBE_DIST ?? join(REPO, 'dist'))
const server = spawn(process.execPath, [join(REPO, 'tools/serve.mjs'), WEB_ROOT, String(WEB_PORT)], {
  cwd: REPO,
  stdio: 'ignore',
})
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

/** 生成摘要的请求次数：打开面板不应改变它，只有点压缩入口才增加。 */
let summaryRequests = 0
/** 第二次生成返回长摘要，用来验证 320px 下预览可滚动、确认按钮仍可见。 */
let longSummary = false

const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((ok, fail) => {
  ws.addEventListener('open', ok)
  ws.addEventListener('error', fail)
})
let seq = 0
const pending = new Map()
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data)
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg)
    pending.delete(msg.id)
    return
  }
  if (msg.method === 'Fetch.requestPaused') {
    const { requestId, request } = msg.params
    if (request.method === 'OPTIONS') {
      send('Fetch.fulfillRequest', {
        requestId,
        responseCode: 204,
        responseHeaders: [
          { name: 'Access-Control-Allow-Origin', value: '*' },
          { name: 'Access-Control-Allow-Headers', value: '*' },
          { name: 'Access-Control-Allow-Methods', value: 'POST, GET, OPTIONS' },
        ],
      })
      return
    }
    if (request.url.includes('/user/balance')) {
      const body = JSON.stringify({
        is_available: true,
        balance_infos: [{ currency: 'CNY', total_balance: '12.34' }],
      })
      send('Fetch.fulfillRequest', {
        requestId,
        responseCode: 200,
        responseHeaders: [
          { name: 'Content-Type', value: 'application/json' },
          { name: 'Access-Control-Allow-Origin', value: '*' },
        ],
        body: Buffer.from(body).toString('base64'),
      })
      return
    }
    if (request.url.includes('/models')) {
      const body = JSON.stringify({
        data: [
          {
            id: 'deepseek-flash',
            name: 'Flash',
            context_window: 1048576,
            max_output_tokens: 393216,
            effort: { supported_levels: ['low', 'high', 'max'], default_level: 'high' },
          },
          {
            id: 'probe-pro',
            name: 'Probe Pro',
            context_window: 2000000,
            max_output_tokens: 100000,
            effort: { supported_levels: ['low', 'high', 'max'], default_level: 'high' },
          },
          {
            id: 'probe-unknown',
            name: 'Probe Unknown',
            effort: { supported_levels: ['low', 'high', 'max'], default_level: 'high' },
          },
        ],
      })
      send('Fetch.fulfillRequest', {
        requestId,
        responseCode: 200,
        responseHeaders: [
          { name: 'Content-Type', value: 'application/json' },
          { name: 'Access-Control-Allow-Origin', value: '*' },
        ],
        body: Buffer.from(body).toString('base64'),
      })
      return
    }
    if (request.url.includes('/messages')) {
      summaryRequests += 1
      const requestBody = JSON.parse(request.postData ?? '{}')
      const reply = longSummary ? '旧轮次摘要。'.repeat(600) : '旧轮次摘要'
      const input = requestBody.model === 'probe-pro' ? 950000 : 100
      const sse = [
        'event: message_start',
        `data: {"type":"message_start","message":{"id":"m","model":"${requestBody.model ?? 'deepseek-flash'}","usage":{"input_tokens":${input},"cache_creation_input_tokens":0,"cache_read_input_tokens":0,"output_tokens":0}}}`,
        '',
        'event: content_block_start',
        'data: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}',
        '',
        'event: content_block_delta',
        `data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":${JSON.stringify(reply)}}}`,
        '',
        'event: content_block_stop',
        'data: {"type":"content_block_stop","index":0}',
        '',
        'event: message_delta',
        `data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"input_tokens":${input},"cache_creation_input_tokens":0,"cache_read_input_tokens":0,"output_tokens":6}}`,
        '',
        'event: message_stop',
        'data: {"type":"message_stop"}',
        '',
        '',
      ].join('\n')
      send('Fetch.fulfillRequest', {
        requestId,
        responseCode: 200,
        responseHeaders: [
          { name: 'Content-Type', value: 'text/event-stream' },
          { name: 'Access-Control-Allow-Origin', value: '*' },
        ],
        body: Buffer.from(sse).toString('base64'),
      })
      return
    }
    send('Fetch.continueRequest', { requestId })
  }
})
const send = (method, params = {}) =>
  new Promise((ok) => {
    const id = ++seq
    pending.set(id, ok)
    ws.send(JSON.stringify({ id, method, params }))
  })
const evaluate = async (expression) => {
  const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (res.result?.exceptionDetails) {
    throw new Error(res.result.exceptionDetails.exception?.description ?? res.result.exceptionDetails.text)
  }
  return res.result?.result?.value
}
const waitFor = async (expression, timeoutMs = 15000) => {
  const began = Date.now()
  while (Date.now() - began < timeoutMs) {
    if (await evaluate(`!!(${expression})`)) return true
    await sleep(150)
  }
  return false
}
const bodyHas = (text) => `document.body.innerText.includes(${JSON.stringify(text)})`
const dialogText = () =>
  evaluate(
    `(function () { var d = document.querySelector('[role="dialog"]'); return d ? d.innerText : '' })()`
  )
const roleText = (role) =>
  evaluate(
    `(function () { var el = document.querySelector('[data-role="${role}"]'); return el ? el.textContent.trim() : '' })()`
  )
const pressEscape = () =>
  evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
const clickButton = (text, scope = 'document') =>
  evaluate(`(function () {
    var root = ${scope};
    var nodes = root.querySelectorAll('button');
    for (var i = 0; i < nodes.length; i++) {
      if ((nodes[i].textContent || '').trim() === ${JSON.stringify(text)}) {
        nodes[i].click();
        return true;
      }
    }
    return false;
  })()`)
const clickDialogButton = (text) => clickButton(text, `document.querySelector('[role="dialog"]')`)
const openSidebar = async () => {
  await evaluate(`(function () {
    var labels = ['打开边栏', '展开侧栏', '菜单', '打开侧边栏'];
    for (var i = 0; i < labels.length; i++) {
      var button = document.querySelector('button[aria-label="' + labels[i] + '"]');
      if (button) { button.click(); return true }
    }
    return false;
  })()`)
  await sleep(600)
}
const openSession = async (title, marker) => {
  await pressEscape()
  await sleep(250)
  await openSidebar()
  const clicked = await evaluate(`(function () {
    var main = document.querySelector('main');
    var nodes = document.querySelectorAll('div[class*="title-"]');
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (main && main.contains(node)) continue;
      if (node.childElementCount === 0 && (node.textContent || '').trim() === ${JSON.stringify(title)}) {
        var rect = node.getBoundingClientRect();
        if (rect.width > 4 && rect.height > 4) { node.click(); return true }
      }
    }
    return false;
  })()`)
  const switched = await waitFor(
    `(function () {
      var node = document.querySelector('main [class*="header-"] [class*="title-"]');
      return !!node && (node.textContent || '').trim() === ${JSON.stringify(title)};
    })()`,
    8000
  )
  return clicked && switched && (await waitFor(bodyHas(marker), 8000))
}
const openPanel = async () => {
  const ok = await evaluate(`(function () {
    var el = document.querySelector('[data-role="usage-percent"]');
    if (!el) return false;
    el.parentElement.click();
    return true;
  })()`)
  await sleep(500)
  return ok
}
const closePanel = async () => {
  if (await evaluate(`!!document.querySelector('[role="dialog"]')`)) {
    await pressEscape()
    await sleep(350)
  }
}
const setViewport = (width, height) =>
  send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 2,
    mobile: true,
  })
const screenshot = async (file) => {
  const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
  await writeFile(join(SHOTS, file), Buffer.from(shot.result.data, 'base64'))
}

/**
 * 只实现 useNativeShell 需要的 Capacitor 形状：平台判为原生、App.addListener
 * 能被捕获，再由页面触发已注册的 backButton。SystemBars 留在外面，避免依赖原生插件。
 */
const nativeStub = `(function () {
  var listeners = {};
  window.CapacitorCustomPlatform = { name: 'probe' };
  window.__probeBack = function () {
    var callback = listeners.backButton;
    if (typeof callback !== 'function') return false;
    callback({});
    return true;
  };
  window.Capacitor = {
    PluginHeaders: [{
      name: 'App',
      methods: [
        { name: 'addListener', rtype: 'callback' },
        { name: 'removeListener', rtype: 'callback' }
      ]
    }],
    Plugins: {},
    nativeCallback: function (pluginName, methodName, options, callback) {
      if (pluginName === 'App' && methodName === 'addListener') {
        listeners[options.eventName] = callback;
      }
      return 'probe-callback';
    },
    nativePromise: function () { return Promise.resolve(); }
  };
})()`

const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

const seed = `new Promise(function (resolve, reject) {
  var req = indexedDB.open('chat-demo')
  req.onerror = function () { reject(req.error) }
  req.onsuccess = function () {
    var db = req.result
    var now = Date.now()
    var tx = db.transaction(['sessions', 'sessionSummaries'], 'readwrite')
    function putSession(session) {
      tx.objectStore('sessions').put(session)
      tx.objectStore('sessionSummaries').put({
        id: session.id,
        title: session.title,
        createdAt: session.createdAt,
        updatedAt: session.updatedAt
      })
    }
    function round(i, options) {
      var usage = options.usage === undefined ? {
        input_tokens: i === 7 ? 865850 : 1000 + i * 100,
        cache_creation_input_tokens: 0,
        cache_read_input_tokens: 0,
        output_tokens: 50
      } : options.usage
      var reply = {
        id: options.prefix + 'a' + i,
        role: 'assistant',
        createdAt: now + i * 10 + 1,
        model: options.model || 'deepseek-flash',
        prefix: true,
        status: 'done',
        blocks: [{ type: 'text', text: '回答' + i }]
      }
      if (usage) {
        reply.usage = usage
        reply.usageSource = { model: options.model || 'deepseek-flash', compactionId: null }
      }
      return [
        {
          id: options.prefix + 'u' + i,
          role: 'user',
          content: '问题' + i,
          files: [],
          createdAt: now + i * 10
        },
        reply
      ]
    }
    var messages = []
    for (var i = 0; i < 8; i++) messages = messages.concat(round(i, { prefix: '' }))
    putSession({ id: 'probe-compact', title: '压缩探针', createdAt: now, updatedAt: now, messages: messages })

    var noUsage = []
    for (var j = 0; j < 4; j++) noUsage = noUsage.concat(round(j, { prefix: 'n', usage: null }))
    putSession({ id: 'probe-no-usage', title: '无用量探针', createdAt: now, updatedAt: now, messages: noUsage })

    var over = []
    for (var k = 0; k < 5; k++) over = over.concat(round(k, { prefix: 'o', usage: null }))
    over.push({
      id: 'ou5',
      role: 'user',
      content: '最后的问题',
      files: [],
      createdAt: now + 60
    })
    over.push({
      id: 'oa5',
      role: 'assistant',
      createdAt: now + 61,
      model: 'deepseek-flash',
      prefix: true,
      status: 'error',
      blocks: [],
      error: { kind: 'http', status: 400, message: ${JSON.stringify(CONTEXT)} },
      errorSource: { model: 'deepseek-flash', compactionId: null }
    })
    putSession({ id: 'probe-over', title: '超限探针', createdAt: now, updatedAt: now, messages: over })

    var plain = round(0, { prefix: 'p', usage: null })
    plain.push({
      id: 'pu1',
      role: 'user',
      content: '普通失败',
      files: [],
      createdAt: now + 20
    })
    plain.push({
      id: 'pa1',
      role: 'assistant',
      createdAt: now + 21,
      model: 'deepseek-flash',
      prefix: true,
      status: 'error',
      blocks: [],
      error: { kind: 'http', status: 400, message: 'Invalid attachment purpose' },
      errorSource: { model: 'deepseek-flash', compactionId: null }
    })
    putSession({ id: 'probe-plain400', title: '普通失败探针', createdAt: now, updatedAt: now, messages: plain })

    var short = []
    for (var m = 0; m < 2; m++) short = short.concat(round(m, { prefix: 's', usage: null }))
    putSession({ id: 'probe-short', title: '轮次不足探针', createdAt: now, updatedAt: now, messages: short })

    var archive = round(0, { prefix: 'z', usage: null })
    archive[1] = {
      id: 'za0',
      role: 'assistant',
      createdAt: now + 31,
      model: 'deepseek-flash',
      prefix: true,
      status: 'error',
      blocks: [{ type: 'text', text: '归档里的错误' }]
    }
    putSession({ id: 'probe-archive', title: '归档错误探针', createdAt: now, updatedAt: now, messages: archive })

    tx.objectStore('sessions').put({
      id: 'probe-hidden',
      title: '分支隐藏探针',
      createdAt: now,
      updatedAt: now,
      rootMessageId: 'hu0',
      messages: [
        {
          id: 'hu0',
          role: 'user',
          content: '分支问题',
          files: [],
          createdAt: now,
          parentId: null,
          selectedChildId: 'ha-new'
        },
        {
          id: 'ha-old',
          role: 'assistant',
          parentId: 'hu0',
          createdAt: now + 1,
          model: 'deepseek-flash',
          prefix: true,
          status: 'done',
          blocks: [{ type: 'text', text: '旧分支回答' }]
        },
        {
          id: 'ha-new',
          role: 'assistant',
          parentId: 'hu0',
          createdAt: now + 2,
          model: 'deepseek-flash',
          prefix: true,
          status: 'done',
          blocks: [{ type: 'text', text: '当前分支回答' }],
          usage: {
            input_tokens: 865850,
            cache_creation_input_tokens: 0,
            cache_read_input_tokens: 0,
            output_tokens: 50
          },
          usageSource: { model: 'deepseek-flash', compactionId: null }
        }
      ],
      compaction: {
        id: 'c-hidden',
        anchorMessageId: 'ha-old',
        summary: '旧分支摘要',
        createdAt: now + 3,
        rounds: 1,
        model: 'deepseek-flash'
      }
    })
    tx.objectStore('sessionSummaries').put({
      id: 'probe-hidden',
      title: '分支隐藏探针',
      createdAt: now,
      updatedAt: now
    })

    tx.oncomplete = function () { db.close(); resolve(true) }
    tx.onerror = function () { reject(tx.error) }
  }
})`

const readSession = (id) => `new Promise(function (resolve) {
  var req = indexedDB.open('chat-demo')
  req.onsuccess = function () {
    var db = req.result
    var tx = db.transaction('sessions', 'readonly')
    var get = tx.objectStore('sessions').get(${JSON.stringify(id)})
    get.onsuccess = function () { db.close(); resolve(get.result) }
  }
})`

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Fetch.enable', { patterns: [{ urlPattern: '*api.deepseek.com*' }] })
  await setViewport(390, 844)
  await send('Page.navigate', { url: `http://127.0.0.1:${WEB_PORT}/` })
  await sleep(1200)
  await evaluate(`(function () {
    localStorage.setItem('chat-demo:disclaimer-ack', '1');
    localStorage.setItem('chat-demo:api-key', 'sk-probe');
    localStorage.setItem('chat-demo:model', 'deepseek-flash');
    localStorage.setItem('chat-demo:theme-preference', 'light');
    localStorage.setItem('chat-demo:locale', 'zh-CN');
    localStorage.removeItem('chat-demo:model-list');
    return true
  })()`)
  await send('Page.reload')
  await sleep(1500)
  check('种入七个会话', (await evaluate(seed)) === true)
  await send('Page.reload')
  await sleep(1500)

  // ---- 主视觉：占用与已用在图上一眼可见，压缩入口始终在下方 ----
  check('打开压缩探针', await openSession('压缩探针', '回答7'))
  check('打开圆环详情', await openPanel())
  const percent = await roleText('context-percent')
  const used = await roleText('context-used')
  check('首行显示占用 83%', percent === '占用 83%', percent)
  check('紧挨着显示已用约 865.9K / 1.05M', used === '已用约 865.9K / 1.05M', used)
  const heroDialog = await dialogText()
  check(
    '压缩入口与一句说明始终可见',
    heroDialog.includes('压缩旧消息') && heroDialog.includes('把较早的聊天整理成摘要，腾出空间'),
    heroDialog.slice(0, 200)
  )
  check(
    '动作附近说明原聊天保留与 API 用量',
    heroDialog.includes('原聊天保留') && heroDialog.includes('API 用量')
  )
  check(
    '不再显示输入预算、预留输出与剩余/超额细表',
    !['预计输入', '窗口上限', '输出预留', '剩余', '超出'].some((item) => heroDialog.includes(item)),
    heroDialog.slice(0, 300)
  )
  check('打开详情没有偷偷生成摘要', summaryRequests === 0, String(summaryRequests))
  await screenshot('context-panel-hero.png')

  // ---- 生成入口 -> 先看摘要 -> 放弃 / 使用 ----
  check('点压缩旧消息开始预览', await clickDialogButton('压缩旧消息'))
  check('出现摘要预览', await waitFor(`!!document.querySelector('[data-role="context-preview"]')`, 10000))
  check('只发了一次摘要请求', summaryRequests === 1, String(summaryRequests))
  check('预览显示摘要正文', (await dialogText()).includes('旧轮次摘要'))
  const draftBeforeApply = await evaluate(readSession('probe-compact'))
  check('应用前不写检查点', !draftBeforeApply.compaction)
  check('放弃草稿', await clickDialogButton('放弃'))
  check('放弃后预览消失', await waitFor(`!document.querySelector('[data-role="context-preview"]')`, 3000))
  const discarded = await evaluate(readSession('probe-compact'))
  check('放弃后仍不写检查点', !discarded.compaction)

  longSummary = true
  check('再次预览长摘要', await clickDialogButton('压缩旧消息'))
  check('长摘要预览出现', await waitFor(`!!document.querySelector('[data-role="context-preview"]')`, 10000))
  check('第二次生成只多一次请求', summaryRequests === 2, String(summaryRequests))

  // 320px 小屏：摘要正文内部滚动，确认按钮仍在视口内可点
  await setViewport(320, 568)
  await sleep(300)
  const previewScroll = await evaluate(`(function () {
    var pre = document.querySelector('[data-role="context-preview"] pre');
    if (!pre) return null;
    return { scrollable: pre.scrollHeight > pre.clientHeight, overflowY: getComputedStyle(pre).overflowY };
  })()`)
  check('320px 下摘要正文可滚动', previewScroll?.scrollable === true && previewScroll.overflowY === 'auto', JSON.stringify(previewScroll))
  const applyRect = await evaluate(`(function () {
    var nodes = document.querySelectorAll('[role="dialog"] button');
    for (var i = 0; i < nodes.length; i++) {
      if ((nodes[i].textContent || '').trim() === '使用这份摘要') {
        var rect = nodes[i].getBoundingClientRect();
        return { x: rect.x, y: rect.y, bottom: rect.bottom, height: rect.height, vh: innerHeight };
      }
    }
    return null;
  })()`)
  check(
    '320px 下使用这份摘要按钮在视口内',
    applyRect !== null && applyRect.height > 0 && applyRect.bottom <= applyRect.vh,
    JSON.stringify(applyRect)
  )
  await screenshot('context-panel-preview-320.png')
  await setViewport(390, 844)
  await sleep(300)

  check('使用这份摘要才生效', await clickDialogButton('使用这份摘要'))
  check('出现已压缩状态', await waitFor(`!!document.querySelector('[data-role="context-applied"]')`, 5000))
  const applied = await evaluate(readSession('probe-compact'))
  check('检查点写入了正确锚点', applied?.compaction?.anchorMessageId === 'a5', JSON.stringify(applied?.compaction))
  check('原始消息一条没少', applied?.messages?.length === 16, String(applied?.messages?.length))
  check('已压缩状态带撤销', (await dialogText()).includes('已压缩 6 轮') && (await dialogText()).includes('撤销压缩'))
  check(
    '压缩后不把旧读数当当前占用',
    (await roleText('context-capacity')) === '总容量 1.05M · 用量待更新',
    await roleText('context-capacity')
  )
  await screenshot('context-panel-applied.png')

  check('撤销压缩', await clickDialogButton('撤销压缩'))
  await sleep(500)
  const undone = await evaluate(readSession('probe-compact'))
  check('撤销后检查点消失', !undone?.compaction)
  check('撤销后恢复占用 83%', (await roleText('context-percent')) === '占用 83%', await roleText('context-percent'))
  check(
    '撤销后恢复已用读数',
    (await roleText('context-used')) === '已用约 865.9K / 1.05M',
    await roleText('context-used')
  )
  await closePanel()

  // ---- 检查点不在当前分支：不说已应用，只给短状态与撤销 ----
  check('打开分支隐藏会话', await openSession('分支隐藏探针', '当前分支回答'))
  check('打开分支隐藏详情', await openPanel())
  const hiddenText = await evaluate(
    `(function () { var el = document.querySelector('[data-role="context-hidden"]'); return el ? el.textContent.trim() : '' })()`
  )
  check('隐藏检查点只给短状态', hiddenText.includes('压缩记录不在当前分支，未生效'), hiddenText)
  check('隐藏检查点提供撤销', hiddenText.includes('撤销压缩'), hiddenText)
  check(
    '隐藏检查点不写已应用',
    (await evaluate(`!document.querySelector('[data-role="context-applied"]')`)) === true
  )
  check('隐藏检查点仍按当前分支读数', (await roleText('context-percent')) === '占用 83%', await roleText('context-percent'))
  check('撤销隐藏检查点', await clickDialogButton('撤销压缩'))
  await sleep(500)
  const hiddenUndone = await evaluate(readSession('probe-hidden'))
  check('撤销后隐藏检查点消失', !hiddenUndone?.compaction)
  check('撤销后隐藏状态消失', (await evaluate(`!document.querySelector('[data-role="context-hidden"]')`)) === true)
  await closePanel()

  // ---- 没有可靠用量 / 容量也缺 ----
  check('打开无用量会话', await openSession('无用量探针', '回答3'))
  check('打开无用量详情', await openPanel())
  check(
    '无用量只显示容量与待更新',
    (await roleText('context-capacity')) === '总容量 1.05M · 用量待更新',
    await roleText('context-capacity')
  )
  const noUsageDialog = await dialogText()
  check(
    '无用量不列旧读数也不解释来源',
    !['865.9K', '历史读数', '来源未知'].some((item) => noUsageDialog.includes(item)),
    noUsageDialog.slice(0, 240)
  )
  check('无用量时压缩入口仍在', noUsageDialog.includes('压缩旧消息'))
  await closePanel()
  check('切到无窗口模型', await evaluate(`(function () {
    var el = document.querySelector('[data-role="model-chip"]');
    if (el) { el.click(); return true }
    return false;
  })()`))
  await sleep(300)
  check('选中 Probe Unknown', await clickButton('Probe Unknown'))
  await sleep(500)
  await evaluate(`(function () {
    var el = document.querySelector('[data-role="model-chip"]');
    if (el) el.click();
  })()`)
  await sleep(300)
  check('打开无窗口模型详情', await openPanel())
  check(
    '容量也缺时只给短状态',
    (await roleText('context-usage')) === '用量与总容量待更新',
    await roleText('context-usage')
  )
  await closePanel()

  // ---- 真实上下文超限：一句人话 + 同一压缩流程 ----
  check('打开超限会话', await openSession('超限探针', '最后的问题'))
  check('超限气泡是一句人话', await waitFor(bodyHas('这段聊天太长了，压缩旧消息后再试。'), 3000))
  const overBody = await evaluate('document.body.innerText')
  check(
    '超限气泡不显示报错数字',
    !['961,747', '87,540', '1,048,576', 'maximum context length'].some((item) => overBody.includes(item)),
    overBody.slice(-260)
  )
  const beforeOpenRequests = summaryRequests
  check('气泡里的压缩旧消息可点', await clickButton('压缩旧消息'))
  check('打开的是同一个面板', await waitFor(`!!document.querySelector('[data-role="context-hero"]')`, 3000))
  check('打开面板不自动生成摘要', summaryRequests === beforeOpenRequests, String(summaryRequests))
  const overDialog = await dialogText()
  check(
    '详情不重复失败提示也不显示报错数字',
    !['这段聊天太长了', '961,747', '87,540', '1,048,576'].some((item) => overDialog.includes(item)),
    overDialog.slice(0, 260)
  )
  check(
    '超限后详情仍给出容量与待更新',
    (await roleText('context-capacity')) === '总容量 1.05M · 用量待更新',
    await roleText('context-capacity')
  )
  check('超限面板里能开始预览', await clickDialogButton('压缩旧消息'))
  check('超限面板预览出现', await waitFor(`!!document.querySelector('[data-role="context-preview"]')`, 10000))
  check('超限流程确实发出了摘要请求', summaryRequests === beforeOpenRequests + 1, String(summaryRequests))
  await closePanel()

  // ---- 普通 400 不触发压缩提示 ----
  check('打开普通失败会话', await openSession('普通失败探针', 'Invalid attachment purpose'))
  check('普通 400 保留原文', await waitFor(bodyHas('Invalid attachment purpose'), 3000))
  check('普通 400 不显示超限人话', !(await evaluate(bodyHas('这段聊天太长了'))))
  check('普通 400 没有压缩旧消息入口', (await evaluate(`(function () {
    var nodes = document.querySelectorAll('button');
    for (var i = 0; i < nodes.length; i++) {
      if ((nodes[i].textContent || '').trim() === '压缩旧消息') return true;
    }
    return false;
  })()`)) === false)

  // ---- 归档没有结构化错误时，模板里的错误仍要显示 ----
  check('打开归档错误会话', await openSession('归档错误探针', '归档里的错误'))
  check('归档错误仍展示原文', await waitFor(bodyHas('归档里的错误'), 3000))

  // ---- 轮次不足：单个简短失败状态，不发请求 ----
  check('打开轮次不足会话', await openSession('轮次不足探针', '回答1'))
  check('打开轮次不足详情', await openPanel())
  const beforeShort = summaryRequests
  check('点压缩旧消息', await clickDialogButton('压缩旧消息'))
  check('轮次不足给出短状态', await waitFor(bodyHas('消息太少，暂时不能压缩。'), 3000))
  check('轮次不足不发摘要请求', summaryRequests === beforeShort, String(summaryRequests))
  check('轮次不足不出现预览', (await evaluate(`!document.querySelector('[data-role="context-preview"]')`)) === true)
  await closePanel()

  // ---- 深色主题 ----
  await evaluate(`localStorage.setItem('chat-demo:theme-preference', 'dark')`)
  await send('Page.reload')
  await sleep(1500)
  check('打开深色下的压缩会话', await openSession('压缩探针', '回答7'))
  check('深色主题已生效', await evaluate(`document.body.hasAttribute('data-ds-dark-theme')`))
  check('深色下打开详情', await openPanel())
  const darkBg = await evaluate(`(function () {
    var d = document.querySelector('[role="dialog"]');
    return d ? getComputedStyle(d).backgroundColor : '';
  })()`)
  check('深色下面板有自己的背景色', darkBg.includes('rgb(') && darkBg !== 'rgba(0, 0, 0, 0)', darkBg)
  await screenshot('context-panel-dark.png')

  // ---- Android 返回键：只关上下文面板，保留原会话 ----
  await send('Page.addScriptToEvaluateOnNewDocument', { source: nativeStub })
  await send('Page.reload')
  await sleep(1500)
  check('原生壳：打开压缩探针', await openSession('压缩探针', '回答7'))
  check(
    '原生壳：捕获 useNativeShell 注册的 backButton',
    (await evaluate(`typeof window.__probeBack === 'function'`)) === true
  )
  check('原生壳：打开圆环详情', await openPanel())
  check('原生壳：详情已打开', (await evaluate(`!!document.querySelector('[role="dialog"]')`)) === true)
  check('原生壳：触发一次返回键', (await evaluate(`window.__probeBack()`)) === true)
  await sleep(450)
  check(
    'Android 返回只关上下文面板',
    (await evaluate(`!document.querySelector('[role="dialog"]')`)) === true
  )
  const backTitle = await evaluate(
    `(function () {
      var node = document.querySelector('main [class*="header-"] [class*="title-"]');
      return node ? (node.textContent || '').trim() : '';
    })()`
  )
  check('Android 返回后仍是原会话', backTitle === '压缩探针', backTitle)
  check('Android 返回后原聊天还在', await waitFor(bodyHas('回答7'), 1000))
  check('Android 返回后还能再次打开详情', await openPanel())
  await closePanel()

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
