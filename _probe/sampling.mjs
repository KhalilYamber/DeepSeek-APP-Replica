// 探针：采样参数的设置、请求体与失效组合。
// 用法：先 pnpm build，再 node _probe/sampling.mjs
// 覆盖：默认不带参数；Pro 关思考发边界值；Pro 开思考不发；Flash 不发；坏存储归一后不发。
import { spawn } from 'node:child_process'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = resolve(fileURLToPath(new URL('.', import.meta.url)), '..')
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const PORT = 9589
const WEB_PORT = 8162
const PROFILE = join(tmpdir(), 'sampling-probe-profile')
const SHOT = join(REPO, 'screenshots', 'sampling.png')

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
          {
            id: 'deepseek-v4-pro',
            name: 'Pro',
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
        'data: {"type":"message_start","message":{"id":"m","model":"x","usage":{"input_tokens":100,"cache_creation_input_tokens":0,"cache_read_input_tokens":0,"output_tokens":0}}}',
        '',
        'event: content_block_start',
        'data: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}',
        '',
        'event: content_block_delta',
        'data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"好"}}',
        '',
        'event: content_block_stop',
        'data: {"type":"content_block_stop","index":0}',
        '',
        'event: message_delta',
        'data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"input_tokens":100,"output_tokens":1}}',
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

const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

const seed = (sampling, model, effort) => `(function () {
  localStorage.setItem('chat-demo:disclaimer-ack', '1');
  localStorage.setItem('chat-demo:api-key', 'sk-probe');
  localStorage.setItem('chat-demo:model-list', JSON.stringify({ keyId: null, at: Date.now(), models: [
    { id: 'deepseek-flash', name: 'Flash', contextWindow: 1048576, maxOutputTokens: 64000, effortLevels: ['low','high','max'], effortDefault: 'high' },
    { id: 'deepseek-v4-pro', name: 'Pro', contextWindow: 1048576, maxOutputTokens: 64000, effortLevels: ['low','high','max'], effortDefault: 'high' }
  ] }));
  localStorage.setItem('chat-demo:model', ${JSON.stringify(model)});
  localStorage.setItem('chat-demo:effort', ${JSON.stringify(effort)});
  localStorage.setItem('chat-demo:sampling', JSON.stringify(${JSON.stringify(sampling)}));
  return true
})()`

const typeAndSend = `(function () {
  var el = document.querySelector('textarea');
  if (!el) return false;
  var setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
  setter.call(el, '采样探针');
  el.dispatchEvent(new Event('input', { bubbles: true }));
  var buttons = document.querySelectorAll('button');
  for (var i = 0; i < buttons.length; i++) {
    if (buttons[i].getAttribute('aria-label') === '发送' && !buttons[i].disabled) { buttons[i].click(); return true }
  }
  return false
})()`

const runCase = async (name, sampling, model, effort, expect) => {
  await send('Page.navigate', { url: `http://127.0.0.1:${WEB_PORT}/` })
  await waitFor(`document.readyState === 'complete'`)
  await evaluate(seed(sampling, model, effort))
  await send('Page.reload')
  await sleep(1200)
  await waitFor(`document.querySelector('textarea')`)
  await evaluate(`window.__bodies = []`)
  await evaluate(typeAndSend)
  await sleep(1000)
  const bodies = await evaluate(
    `(window.__bodies || []).map(function (raw) { return JSON.parse(raw) })`
  )
  const body = Array.isArray(bodies) ? bodies.at(-1) : undefined
  check(name, Boolean(body) && expect(body), JSON.stringify({ sent: Boolean(body), model: body?.model, temperature: body?.temperature, top_p: body?.top_p, thinking: body?.thinking }))
}

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `(function () {
      var original = window.fetch;
      window.__bodies = [];
      window.fetch = function (input, init) {
        try {
          var url = typeof input === 'string' ? input : (input && input.url) || '';
          if (url.indexOf('/messages') >= 0 && init && typeof init.body === 'string') {
            window.__bodies.push(init.body);
          }
        } catch (error) {}
        return original.apply(this, arguments);
      };
    })()`,
  })
  await send('Fetch.enable', { patterns: [{ urlPattern: '*api.deepseek.com*' }] })
  await send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true,
  })

  await runCase('flash 默认：不带采样参数', { mode: 'default', temperature: 1, topP: 1 }, 'deepseek-flash', 'high', (b) => !('temperature' in b) && !('top_p' in b))
  await runCase('pro 关思考：温度 0 生效', { mode: 'temperature', temperature: 0, topP: 1 }, 'deepseek-v4-pro', 'off', (b) => b.temperature === 0 && !('top_p' in b))
  await runCase('pro 关思考：Top P 1 生效', { mode: 'topP', temperature: 1, topP: 1 }, 'deepseek-v4-pro', 'off', (b) => b.top_p === 1 && !('temperature' in b))
  await runCase('pro 开思考：两项都不发', { mode: 'temperature', temperature: 0.5, topP: 0.5 }, 'deepseek-v4-pro', 'high', (b) => !('temperature' in b) && !('top_p' in b))
  await runCase('坏存储：温度 3 归一后不发', { mode: 'temperature', temperature: 3, topP: 1 }, 'deepseek-v4-pro', 'off', (b) => !('temperature' in b) && !('top_p' in b))

  const stored = await evaluate(`localStorage.getItem('chat-demo:sampling')`)
  check('坏存储归一为默认模式', stored === null || JSON.parse(stored).mode === 'default' || !stored.includes('"temperature":3'), stored)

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
