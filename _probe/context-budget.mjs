// 探针：压缩后的上下文占用读数与压缩入口的回归——续写/重试归属、撤销、分支隐藏、
// 旧存档、加载态，以及真实 400 超限后详情不再显示报错数字。不请求真实接口。
// 用法：先 pnpm build（或设 PROBE_DIST 指向同一构建配置的临时产物），再 node _probe/context-budget.mjs
import { spawn } from 'node:child_process'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = resolve(fileURLToPath(new URL('.', import.meta.url)), '..')
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const PORT = 9592
const WEB_PORT = 8165
const PROFILE = join(tmpdir(), 'context-budget-probe')
// PROBE_SHOTS 可在沙箱里指向可写目录；默认仍落到仓库的 screenshots/
const SHOTS = resolve(process.env.PROBE_SHOTS ?? join(REPO, 'screenshots'))
const WEB_ROOT = resolve(process.env.PROBE_DIST ?? join(REPO, 'dist'))
const CONTEXT =
  "This model's maximum context length is 1,048,576 tokens. However, you requested 1,049,287 tokens (961,747 in the messages, 87,540 in the completion)."

await rm(PROFILE, { recursive: true, force: true })
await mkdir(SHOTS, { recursive: true })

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

/** 下一次 /messages 返回上下文 400；用来验证压缩后续写的报错归属 */
let failNextContext = false
/** 暂缓 /models，让圆环与面板停在加载态 */
let holdModels = false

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
      if (holdModels) {
        return
      }
      const body = JSON.stringify({
        data: [
          {
            id: 'deepseek-flash',
            name: 'Flash',
            context_window: 1048576,
            max_output_tokens: 393216,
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
      const requestBody = JSON.parse(request.postData ?? '{}')
      if (failNextContext) {
        failNextContext = false
        send('Fetch.fulfillRequest', {
          requestId,
          responseCode: 400,
          responseHeaders: [
            { name: 'Content-Type', value: 'application/json' },
            { name: 'Access-Control-Allow-Origin', value: '*' },
          ],
          body: Buffer.from(JSON.stringify({ error: { message: CONTEXT } })).toString('base64'),
        })
        return
      }
      const messages = requestBody.messages ?? []
      const last = messages.at(-1)
      const texts = messages
        .filter((message) => message.role === 'user')
        .map((message) => (typeof message.content === 'string' ? message.content : ''))
      const packed = String(requestBody.system ?? '').includes('[历史对话摘要]')
      const userText = texts.at(-1) ?? ''
      const continuation = last?.role === 'assistant'
      let text = '普通回答'
      let input = 1000
      if (continuation) {
        text = packed ? '续写-已压缩' : '续写-未压缩'
        input = 65536
      } else if (userText.includes('压缩后提问')) {
        text = '压缩后回答'
        input = 65536
      } else if (userText.includes('撤销后提问')) {
        text = '撤销后回答'
        input = 865850
      } else if (userText.includes('问题5')) {
        text = packed ? '重生成-已压缩' : '重生成-未压缩'
        input = 65536
      }
      const sse = [
        'event: message_start',
        `data: {"type":"message_start","message":{"id":"m","model":"${requestBody.model ?? 'deepseek-flash'}","usage":{"input_tokens":${input},"cache_creation_input_tokens":0,"cache_read_input_tokens":0,"output_tokens":0}}}`,
        '',
        'event: content_block_start',
        'data: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}',
        '',
        'event: content_block_delta',
        `data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":${JSON.stringify(text)}}}`,
        '',
        'event: content_block_stop',
        'data: {"type":"content_block_stop","index":0}',
        '',
        'event: message_delta',
        `data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"input_tokens":${input},"cache_creation_input_tokens":0,"cache_read_input_tokens":0,"output_tokens":50}}`,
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
    throw new Error(
      res.result.exceptionDetails.exception?.description ?? res.result.exceptionDetails.text
    )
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
const ringText = () =>
  evaluate(`(document.querySelector('[data-role="usage-percent"]') || {}).textContent || ''`)
const roleText = (role) =>
  evaluate(
    `(function () { var el = document.querySelector('[data-role="${role}"]'); return el ? el.textContent.trim() : '' })()`
  )
const heroPercent = () => roleText('context-percent')
const heroUsed = () => roleText('context-used')
const capacityText = () => roleText('context-capacity')
const appliedText = () => roleText('context-applied')
const dialogText = () =>
  evaluate(
    `(function () { var d = document.querySelector('[role="dialog"]'); return d ? d.innerText : '' })()`
  )
const pressEscape = () =>
  evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
const clickButton = (text) =>
  evaluate(`(function () {
    var nodes = document.querySelectorAll('button');
    for (var i = 0; i < nodes.length; i++) {
      if ((nodes[i].textContent || '').trim() === ${JSON.stringify(text)}) {
        nodes[i].click();
        return true;
      }
    }
    return false;
  })()`)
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
const openSession = async (title, marker) => {
  await pressEscape()
  await sleep(250)
  await evaluate(`(function () {
    var labels = ['打开边栏', '展开侧栏', '菜单', '打开侧边栏'];
    for (var i = 0; i < labels.length; i++) {
      var button = document.querySelector('button[aria-label="' + labels[i] + '"]');
      if (button) { button.click(); return true }
    }
    return false;
  })()`)
  await sleep(700)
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
const sendMessage = async (text, reply) => {
  await evaluate(`(function () {
    var ta = document.querySelector('textarea');
    var setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
    setter.call(ta, ${JSON.stringify(text)});
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`)
  await sleep(200)
  await evaluate(`(function () {
    var button = document.querySelector('button[aria-label="发送"]');
    if (button) { button.click(); return true }
    return false;
  })()`)
  return waitFor(bodyHas(reply), 8000)
}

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
    var specs = [
      { id: 'reg-a', title: '续写用量', stop: true, usage: 500, compaction: true },
      { id: 'reg-a400', title: '续写报错', stop: true, usage: 500, compaction: true },
      { id: 'reg-b', title: '撤销用量', stop: false, usage: 865850, compaction: true },
      { id: 'reg-b0', title: '撤销未请求', stop: false, usage: 865850, compaction: true },
      { id: 'reg-d', title: '撤销报错', stop: false, usage: 865850, compaction: true },
      { id: 'reg-c', title: '分支隐藏', stop: false, usage: 865850, compaction: true },
      { id: 'reg-load', title: '加载对齐', stop: false, usage: 865850, compaction: false },
      { id: 'reg-old', title: '旧存档', stop: false, usage: 865850, compaction: false, legacy: true }
    ]
    var tx = db.transaction(['sessions', 'sessionSummaries'], 'readwrite')
    specs.forEach(function (spec) {
      var messages = []
      for (var i = 0; i < 8; i++) {
        messages.push({ id: 'u' + i, role: 'user', content: '问题' + i, files: [], createdAt: now - 60000 + i * 10 })
        var reply = {
          id: 'a' + i,
          role: 'assistant',
          createdAt: now - 60000 + i * 10 + 1,
          model: 'deepseek-flash',
          prefix: true,
          status: i === 7 && spec.stop ? 'stopped' : 'done',
          blocks: [{ type: 'text', text: '回答' + i }],
          usage: { input_tokens: i === 7 ? spec.usage : 1000, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 50 }
        }
        if (i === 7 && spec.stop) reply.stopReason = 'max_tokens'
        // 旧存档没有来源字段；其余会话按当前保存格式带上「确认未压缩」的来源
        if (!spec.legacy) reply.usageSource = { model: 'deepseek-flash', compactionId: null }
        messages.push(reply)
      }
      var session = { id: spec.id, title: spec.title, createdAt: now, updatedAt: now, messages: messages }
      if (spec.compaction) {
        session.compaction = {
          id: 'c-' + spec.id,
          anchorMessageId: 'a5',
          summary: '之前六轮的摘要',
          createdAt: now - 5000,
          rounds: 6,
          model: 'deepseek-flash'
        }
      }
      tx.objectStore('sessions').put(session)
      tx.objectStore('sessionSummaries').put({ id: spec.id, title: spec.title, createdAt: now, updatedAt: now })
    })
    tx.oncomplete = function () { db.close(); resolve(true) }
    tx.onerror = function () { reject(tx.error) }
  }
})`

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Fetch.enable', { patterns: [{ urlPattern: '*api.deepseek.com*' }] })
  await send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true,
  })
  await send('Page.navigate', { url: `http://127.0.0.1:${WEB_PORT}/` })
  await sleep(1200)
  await evaluate(`(function () {
    localStorage.setItem('chat-demo:disclaimer-ack', '1');
    localStorage.setItem('chat-demo:api-key', 'sk-probe');
    localStorage.setItem('chat-demo:model', 'deepseek-flash');
    localStorage.setItem('chat-demo:locale', 'zh-CN');
    localStorage.setItem('chat-demo:theme-preference', 'light');
    localStorage.removeItem('chat-demo:model-list');
    return true
  })()`)
  await send('Page.reload')
  await sleep(1500)
  check('种入八个会话（含一个旧存档）', (await evaluate(seed)) === true)
  await send('Page.reload')
  await sleep(1500)

  // A：压缩后点「继续生成」，用量沿用旧 createdAt，但请求确实用了检查点
  check('打开续写用量会话', await openSession('续写用量', '回答7'))
  check('压缩后旧读数待更新', (await ringText()) === '用量待更新', await ringText())
  check('打开详情', await openPanel())
  check('旧读数不冒充当前占用', (await capacityText()) === '总容量 1.05M · 用量待更新', await capacityText())
  check('分支上仍显示已压缩', (await appliedText()).includes('已压缩 6 轮'))
  await closePanel()
  check('点继续生成', await clickButton('继续生成'))
  check('续写请求带上了检查点', await waitFor(bodyHas('续写-已压缩'), 8000))
  check('续写新用量不再被判成旧读数', (await ringText()) === '6%', await ringText())
  check('打开详情', await openPanel())
  check('续写后显示本次请求输入', (await heroUsed()) === '已用约 65.6K / 1.05M', await heroUsed())
  check('续写后按整窗口算比例', (await heroPercent()) === '占用 6%', await heroPercent())
  await closePanel()
  // 重开应用：来源必须随本轮回复持久化，才能继续把续写用量认作当前上下文
  await send('Page.reload')
  await sleep(1500)
  check('重开后打开续写用量会话', await openSession('续写用量', '续写-已压缩'))
  check('重开后续写用量仍是 6%', (await ringText()) === '6%', await ringText())
  check('重开后打开详情', await openPanel())
  check('重开后仍按检查点认领续写用量', (await heroUsed()) === '已用约 65.6K / 1.05M', await heroUsed())
  await closePanel()

  // A：压缩后续写拿到 400，报错只给人话，详情不摊服务端数字
  check('打开续写报错会话', await openSession('续写报错', '回答7'))
  failNextContext = true
  check('点继续生成并返回 400', await clickButton('继续生成'))
  check('400 气泡是一句压缩建议', await waitFor(bodyHas('这段聊天太长了，压缩旧消息后再试。'), 8000))
  const failBody = await evaluate('document.body.innerText')
  check(
    '400 气泡不摊报错数字',
    !['961,747', '87,540', '1,048,576', 'maximum context length'].some((item) => failBody.includes(item)),
    failBody.slice(-200)
  )
  check('无可用用量时圆环待更新', (await ringText()) === '用量待更新', await ringText())
  check('打开详情', await openPanel())
  check('详情给出容量与待更新', (await capacityText()) === '总容量 1.05M · 用量待更新', await capacityText())
  const failDialog = await dialogText()
  check(
    '详情不重复失败提示也不含报错数字',
    !['这段聊天太长了', '961,747', '87,540', '1,048,576'].some((item) => failDialog.includes(item)),
    failDialog.slice(0, 220)
  )
  await closePanel()
  await send('Page.reload')
  await sleep(1500)
  check('重开后打开续写报错会话', await openSession('续写报错', '这段聊天太长了'))
  check('重开后错误气泡仍在', await evaluate(bodyHas('这段聊天太长了')))
  await openPanel()
  check('重开后详情仍不摊 400 数字', (await capacityText()) === '总容量 1.05M · 用量待更新', await capacityText())
  await closePanel()

  // B：压缩后发过请求再撤销，压缩期间的小用量不能直接用于完整上下文
  check('打开撤销用量会话', await openSession('撤销用量', '回答7'))
  check('压缩后待更新', (await ringText()) === '用量待更新', await ringText())
  check('压缩后发一条消息', await sendMessage('压缩后提问', '压缩后回答'))
  check('压缩期间用量生效', (await ringText()) === '6%', await ringText())
  check('打开详情', await openPanel())
  check('详情显示压缩期间用量', (await heroUsed()) === '已用约 65.6K / 1.05M', await heroUsed())
  check('撤销压缩', await clickButton('撤销压缩'))
  await sleep(500)
  check('撤销后不拿小用量顶替完整上下文', (await capacityText()) === '总容量 1.05M · 用量待更新', await capacityText())
  check('撤销后不再显示已压缩', (await appliedText()) === '' && !(await dialogText()).includes('已压缩 6 轮'))
  await closePanel()
  check('状态栏也显示待更新', (await ringText()) === '用量待更新', await ringText())
  // 重开应用：内存里不再有来源映射，只能靠会话里保存的检查点 id 继续判成过期
  await send('Page.reload')
  await sleep(1500)
  check('重开后打开撤销用量会话', await openSession('撤销用量', '回答7'))
  check('重开后压缩期间用量仍待更新', (await ringText()) === '用量待更新', await ringText())
  check('撤销后发一条完整上下文消息', await sendMessage('撤销后提问', '撤销后回答'))
  check('下一次同口径回复后恢复百分比', (await ringText()) === '83%', await ringText())
  await openPanel()
  check(
    '恢复后的占用与已用值正确',
    (await heroPercent()) === '占用 83%' && (await heroUsed()) === '已用约 865.9K / 1.05M',
    `${await heroPercent()} | ${await heroUsed()}`
  )
  await closePanel()
  // 新回复的来源（确认未压缩）也要随会话保存，重开后仍是 83%
  await send('Page.reload')
  await sleep(1500)
  check('再次重开后打开撤销用量会话', await openSession('撤销用量', '撤销后回答'))
  check('重开后完整上下文读数仍是 83%', (await ringText()) === '83%', await ringText())
  await closePanel()

  // B（另一条路径）：压缩后没发过请求就撤销，原先全量读数应恢复
  check('打开撤销未请求会话', await openSession('撤销未请求', '回答7'))
  check('撤销前待更新', (await ringText()) === '用量待更新', await ringText())
  await openPanel()
  check('撤销前详情不显示旧读数', (await capacityText()) === '总容量 1.05M · 用量待更新', await capacityText())
  check('撤销压缩', await clickButton('撤销压缩'))
  await sleep(500)
  check('没发过请求时恢复全量读数', (await heroUsed()) === '已用约 865.9K / 1.05M', await heroUsed())
  check('恢复后的状态为 83%', (await heroPercent()) === '占用 83%', await heroPercent())
  await closePanel()
  check('状态栏恢复 83%', (await ringText()) === '83%', await ringText())
  // 撤销前没发请求：来源仍是「确认未压缩」，重开后原读数照样恢复
  await send('Page.reload')
  await sleep(1500)
  check('重开后打开撤销未请求会话', await openSession('撤销未请求', '回答7'))
  check('重开后没发过请求仍恢复全量读数', (await ringText()) === '83%', await ringText())

  // 旧存档没有来源字段、当前也没有检查点：不能假定未压缩，只给容量与待更新
  check('打开旧存档会话', await openSession('旧存档', '回答7'))
  check('旧存档不把历史值冒充当前读数', (await ringText()) === '用量待更新', await ringText())
  await openPanel()
  check('旧存档详情只给容量与待更新', (await capacityText()) === '总容量 1.05M · 用量待更新', await capacityText())
  const oldDialog = await dialogText()
  check(
    '旧存档不列历史读数也不解释来源',
    !['865.9K', '历史读数', '来源未知'].some((item) => oldDialog.includes(item)),
    oldDialog.slice(0, 260)
  )
  await closePanel()

  // B（400 路径）：压缩期间的 400 在撤销后不顶替；回落到最后一条可用用量
  check('打开撤销报错会话', await openSession('撤销报错', '回答7'))
  check('撤销报错前待更新', (await ringText()) === '用量待更新', await ringText())
  failNextContext = true
  check('发消息并返回 400', await sendMessage('报错后提问', '这段聊天太长了'))
  check('打开详情', await openPanel())
  check('400 后详情仍不摊数字', (await capacityText()) === '总容量 1.05M · 用量待更新', await capacityText())
  check('撤销压缩', await clickButton('撤销压缩'))
  await sleep(500)
  check('撤销后回落到上一条可用用量', (await heroUsed()) === '已用约 865.9K / 1.05M', await heroUsed())
  check('撤销后占用恢复 83%', (await heroPercent()) === '占用 83%', await heroPercent())
  await closePanel()
  check('状态栏也恢复 83%', (await ringText()) === '83%', await ringText())
  // 重开应用：压缩期间的 400 来源仍在会话里，但撤销后回落的仍是可用用量
  await send('Page.reload')
  await sleep(1500)
  check('重开后打开撤销报错会话', await openSession('撤销报错', '报错后提问'))
  check('重开后仍为 83%', (await ringText()) === '83%', await ringText())
  await openPanel()
  check('重开后原错误气泡保留', await evaluate(bodyHas('这段聊天太长了')))
  check('重开后详情不摊 400 数字', (await heroUsed()) === '已用约 865.9K / 1.05M', await heroUsed())
  await closePanel()

  // C：重新生成让锚点离开可见路径，提示必须与「请求不使用检查点」一致
  check('打开分支隐藏会话', await openSession('分支隐藏', '回答7'))
  check('分支隐藏前待更新', (await ringText()) === '用量待更新', await ringText())
  await openPanel()
  check('锚点在路径上时显示已压缩', (await appliedText()).includes('已压缩 6 轮'), await appliedText())
  await closePanel()
  check(
    '重新生成锚点',
    await evaluate(`(function () {
      var row = document.querySelector('[data-search-message-id="a5"]');
      var button = row && row.querySelector('button[aria-label="重新生成"]');
      if (button) { button.click(); return true }
      return false;
    })()`)
  )
  check('重新生成请求未使用检查点', await waitFor(bodyHas('重生成-未压缩'), 8000))
  check('隐藏后按新回复读数', (await ringText()) === '6%', await ringText())
  await openPanel()
  const hiddenDialog = await dialogText()
  check('提示改为当前分支未生效', hiddenDialog.includes('压缩记录不在当前分支，未生效'), hiddenDialog.slice(0, 240))
  check('不再写已压缩到当前对话', !(await appliedText()).includes('已压缩'), await appliedText())
  check('隐藏状态可撤销', hiddenDialog.includes('撤销压缩'))
  await closePanel()
  check(
    '切回旧版本',
    await evaluate(`(function () {
      var switcher = document.querySelector('[data-message-version]');
      var button = switcher && switcher.querySelector('button[aria-label="上一个版本"]');
      if (button) { button.click(); return true }
      return false;
    })()`)
  )
  await sleep(600)
  await openPanel()
  check('切回后恢复已压缩提示', (await appliedText()).includes('已压缩 6 轮'), await appliedText())
  check('切回后旧读数待更新', (await capacityText()) === '总容量 1.05M · 用量待更新', await capacityText())
  await closePanel()

  // 模型清单还在路上：圆环与面板都要停在加载态，不能一个 … 一个已用/未知
  await evaluate(`localStorage.removeItem('chat-demo:model-list')`)
  holdModels = true
  await send('Page.reload')
  await sleep(500)
  check('打开加载对齐会话', await openSession('加载对齐', '回答7'))
  check('打开详情（清单加载中）', await openPanel())
  const loadingUsed = await heroUsed()
  check('面板已用位显示加载中的容量', loadingUsed === '已用约 865.9K / …', loadingUsed)
  check('圆环同时显示加载', (await ringText()) === '…', await ringText())

  const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
  await writeFile(join(SHOTS, 'context-budget-loading.png'), Buffer.from(shot.result.data, 'base64'))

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
