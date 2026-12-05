// 探针：圆环详情与上下文压缩的端到端流程。
// 用法：先 pnpm build，再 node _probe/context-panel.mjs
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
const SHOT = join(REPO, 'screenshots', 'context-panel.png')

await rm(PROFILE, { recursive: true, force: true })
await mkdir(join(REPO, 'screenshots'), { recursive: true })

const server = spawn(process.execPath, [join(REPO, 'tools/serve.mjs'), join(REPO, 'dist'), String(WEB_PORT)], {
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
    if (request.url.includes('/models')) {
      const body = JSON.stringify({
        data: [
          {
            id: 'deepseek-flash',
            name: 'Flash',
            context_window: 1048576,
            max_output_tokens: 64000,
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
      const sse = [
        'event: message_start',
        'data: {"type":"message_start","message":{"id":"m","model":"deepseek-flash","usage":{"input_tokens":100,"cache_creation_input_tokens":0,"cache_read_input_tokens":0,"output_tokens":0}}}',
        '',
        'event: content_block_start',
        'data: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}',
        '',
        'event: content_block_delta',
        'data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"旧轮次摘要"}}',
        '',
        'event: content_block_stop',
        'data: {"type":"content_block_stop","index":0}',
        '',
        'event: message_delta',
        'data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"input_tokens":100,"output_tokens":6}}',
        '',
        'event: message_stop',
        'data: {"type":"message_stop"}',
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
const clickText = async (text) => {
  const spot = await evaluate(`(function () {
    var groups = [document.querySelectorAll('button, [role="option"], [role="tab"]'), document.querySelectorAll('div')];
    for (var group = 0; group < groups.length; group++) {
      var nodes = groups[group];
      for (var i = 0; i < nodes.length; i++) {
        if ((nodes[i].textContent || '').trim() === ${JSON.stringify(text)}) {
          var rect = nodes[i].getBoundingClientRect();
          if (rect.width > 4 && rect.height > 4) return { x: Math.round(rect.x + rect.width / 2), y: Math.round(rect.y + rect.height / 2) };
        }
      }
    }
    return null;
  })()`)
  if (!spot) return false
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...spot, button: 'left', clickCount: 1 })
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...spot, button: 'left', clickCount: 1 })
  return true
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
    var messages = []
    for (var i = 0; i < 8; i++) {
      messages.push({ id: 'u' + i, role: 'user', content: '问题' + i, files: [], createdAt: now + i * 10 })
      messages.push({
        id: 'a' + i,
        role: 'assistant',
        createdAt: now + i * 10 + 1,
        model: 'deepseek-flash',
        prefix: true,
        status: 'done',
        blocks: [{ type: 'text', text: '回答' + i }],
        usage: { input_tokens: 1000 + i * 100, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 50 }
      })
    }
    var tx = db.transaction(['sessions', 'sessionSummaries'], 'readwrite')
    tx.objectStore('sessions').put({ id: 'probe-compact', title: '压缩探针', createdAt: now, updatedAt: now, messages: messages })
    tx.objectStore('sessionSummaries').put({ id: 'probe-compact', title: '压缩探针', createdAt: now, updatedAt: now })
    tx.oncomplete = function () { db.close(); resolve(true) }
    tx.onerror = function () { reject(tx.error) }
  }
})`

const readSession = `new Promise(function (resolve) {
  var req = indexedDB.open('chat-demo')
  req.onsuccess = function () {
    var db = req.result
    var tx = db.transaction('sessions', 'readonly')
    var get = tx.objectStore('sessions').get('probe-compact')
    get.onsuccess = function () { db.close(); resolve(get.result) }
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
    return true
  })()`)
  await send('Page.reload')
  await sleep(1500)
  await evaluate(seed)
  await send('Page.reload')
  await sleep(1500)

  await evaluate(`(function () {
    var labels = ['打开边栏', '展开侧栏', '菜单', '打开侧边栏'];
    for (var i = 0; i < labels.length; i++) {
      var button = document.querySelector('button[aria-label="' + labels[i] + '"]');
      if (button) { button.click(); return true }
    }
    var first = document.querySelector('button');
    if (first) { first.click() }
    return false
  })()`)
  await sleep(600)
  check('会话列表可见', await waitFor(`document.body.textContent.includes('压缩探针')`, 8000))
  check('点开会话', await clickText('压缩探针'))
  await sleep(800)
  check('打开圆环详情', await evaluate(`(function () {
    var el = document.querySelector('[data-role="usage-percent"]')
    if (!el) return false
    el.parentElement.click()
    return true
  })()`))
  await sleep(500)
  check('详情显示用量', await waitFor(`document.body.textContent.includes('历史已用')`))
  await clickText('压缩上下文')
  const confirmOk = await waitFor(`document.body.textContent.includes('计费请求')`, 3000)
  check('进入确认步骤', confirmOk)
  if (confirmOk) {
    await clickText('开始生成')
  }
  const previewOk = await waitFor(`document.body.textContent.includes('摘要预览')`, 10000)
  check('生成摘要并出现预览', previewOk)
  console.log('DEBUG buttons', JSON.stringify(await evaluate(`Array.from(document.querySelectorAll('button')).map(function (b) { return (b.textContent || '').trim() })`)))
  if (!previewOk) {
    console.log('DEBUG', await evaluate(`document.body.innerText.slice(-1200)`))
  }
  const applyClicked = await clickText('应用压缩')
  console.log('DEBUG apply click', applyClicked)
  await sleep(600)
  check('详情显示已压缩', await evaluate(`document.body.textContent.includes('已压缩')`))
  const applied = await evaluate(readSession)
  console.log('DEBUG applied', JSON.stringify(applied?.compaction))
  check('检查点已写入', applied?.compaction?.anchorMessageId === 'a5', JSON.stringify(applied?.compaction))
  check('原始消息未变', applied?.messages?.length === 16, String(applied?.messages?.length))

  await evaluate(`(function () {
    var el = document.querySelector('[data-role="usage-percent"]')
    if (el) el.parentElement.click()
  })()`)
  await sleep(400)
  await clickText('撤销压缩')
  await sleep(400)
  const undone = await evaluate(readSession)
  check('撤销后检查点消失', undone && !undone.compaction)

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
