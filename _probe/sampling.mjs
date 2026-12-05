// 探针：采样参数的存储、请求体与失效组合。
// 用法：先 pnpm build，再 node _probe/sampling.mjs
// 契约：温度与 Top P 两项独立（null = 服务端默认），可同时设置；旧键 chat-demo:sampling 只做迁移。
// 覆盖：两项都 null 不发；两项都设同时发；只设一项只发那一项；思考开启不发；坏存储逐项归一；
//       旧键迁移后落新键；新旧键并存时新键优先；flash 被模型闸挡住。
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

/** 新键与旧键；两条都要能被 seed 单独控制 */
const KEY_V2 = 'chat-demo:sampling-v2'
const KEY_LEGACY = 'chat-demo:sampling'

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

/** 断言里最该看的就是这两项：没发的写成「不发」，别用 undefined 糊过去 */
const describeBody = (body) => {
  if (!body) {
    return '没抓到请求体'
  }
  const field = (key) => (key in body ? JSON.stringify(body[key]) : '不发')
  return `model=${body.model} temperature=${field('temperature')} top_p=${field('top_p')}`
}

/**
 * 两条存储键先一起清掉，再按场景写需要的那些。
 * `sampling` 给 null 表示不写新键（旧键迁移场景）；`legacy` 同理。
 */
const seed = ({ sampling = null, legacy = null, model, effort }) => `(function () {
  localStorage.setItem('chat-demo:disclaimer-ack', '1');
  localStorage.setItem('chat-demo:api-key', 'sk-probe');
  localStorage.setItem('chat-demo:model-list', JSON.stringify({ keyId: null, at: Date.now(), models: [
    { id: 'deepseek-flash', name: 'Flash', contextWindow: 1048576, maxOutputTokens: 64000, effortLevels: ['low','high','max'], effortDefault: 'high' },
    { id: 'deepseek-v4-pro', name: 'Pro', contextWindow: 1048576, maxOutputTokens: 64000, effortLevels: ['low','high','max'], effortDefault: 'high' }
  ] }));
  localStorage.setItem('chat-demo:model', ${JSON.stringify(model)});
  localStorage.setItem('chat-demo:effort', ${JSON.stringify(effort)});
  localStorage.removeItem(${JSON.stringify(KEY_V2)});
  localStorage.removeItem(${JSON.stringify(KEY_LEGACY)});
  ${
    sampling === null
      ? ''
      : `localStorage.setItem(${JSON.stringify(KEY_V2)}, JSON.stringify(${JSON.stringify(sampling)}));`
  }
  ${
    legacy === null
      ? ''
      : `localStorage.setItem(${JSON.stringify(KEY_LEGACY)}, JSON.stringify(${JSON.stringify(legacy)}));`
  }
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

const runCase = async ({ name, sampling = null, legacy = null, model, effort, expect, post }) => {
  await send('Page.navigate', { url: `http://127.0.0.1:${WEB_PORT}/` })
  await waitFor(`document.readyState === 'complete'`)
  await evaluate(seed({ sampling, legacy, model, effort }))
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
  check(name, Boolean(body) && expect(body), describeBody(body))
  if (post) {
    await post()
  }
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

  // 1. 默认两项都 null：Pro 关思考下采样本来就生效，但两项都随服务端默认，请求里一个都不带。
  await runCase({
    name: '默认两项 null：不带 temperature 与 top_p',
    sampling: { temperature: null, topP: null },
    model: 'deepseek-v4-pro',
    effort: 'off',
    expect: (b) => !('temperature' in b) && !('top_p' in b),
  })

  // 2. 两项都自定义：同时出现，这是新契约的核心。
  await runCase({
    name: '两项都设：同时带 temperature 0.6 与 top_p 0.85',
    sampling: { temperature: 0.6, topP: 0.85 },
    model: 'deepseek-v4-pro',
    effort: 'off',
    expect: (b) => b.temperature === 0.6 && b.top_p === 0.85,
  })

  // 3. 只设温度：Top P 为 null，不该带。
  await runCase({
    name: '只设温度：只带 temperature 0.2',
    sampling: { temperature: 0.2, topP: null },
    model: 'deepseek-v4-pro',
    effort: 'off',
    expect: (b) => b.temperature === 0.2 && !('top_p' in b),
  })

  // 4. 只设 Top P：温度为 null，不该带。
  await runCase({
    name: '只设 Top P：只带 top_p 0.5',
    sampling: { temperature: null, topP: 0.5 },
    model: 'deepseek-v4-pro',
    effort: 'off',
    expect: (b) => b.top_p === 0.5 && !('temperature' in b),
  })

  // 5. 开启思考：两项都设也一律不发。
  await runCase({
    name: 'Pro 开思考：两项都设也不发',
    sampling: { temperature: 0.6, topP: 0.85 },
    model: 'deepseek-v4-pro',
    effort: 'high',
    expect: (b) => !('temperature' in b) && !('top_p' in b),
  })

  // 6. 坏存储：温度 3 越界该被归一掉，但不能牵连合法的 Top P。
  await runCase({
    name: '坏存储：温度 3 归一后只发 top_p 0.85',
    sampling: { temperature: 3, topP: 0.85 },
    model: 'deepseek-v4-pro',
    effort: 'off',
    expect: (b) => b.top_p === 0.85 && !('temperature' in b),
    post: async () => {
      const stored = await evaluate(`localStorage.getItem(${JSON.stringify(KEY_V2)})`)
      let parsed = null
      try {
        parsed = JSON.parse(stored)
      } catch {}
      check(
        '坏存储：归一结果已写回新键（温度回 null）',
        Boolean(parsed) && parsed.temperature === null && parsed.topP === 0.85,
        stored
      )
    },
  })

  // 7. 旧键迁移：只有旧键，mode 指向温度，旧键里的 topP 0.9 不该被启用。
  await runCase({
    name: '旧键迁移：只发 temperature 0.4，不发 top_p',
    legacy: { mode: 'temperature', temperature: 0.4, topP: 0.9 },
    model: 'deepseek-v4-pro',
    effort: 'off',
    expect: (b) => b.temperature === 0.4 && !('top_p' in b),
    post: async () => {
      const stored = await evaluate(`localStorage.getItem(${JSON.stringify(KEY_V2)})`)
      let parsed = null
      try {
        parsed = JSON.parse(stored)
      } catch {}
      check(
        '旧键迁移：迁移结果已写入新键',
        Boolean(parsed) && parsed.temperature === 0.4 && parsed.topP === null,
        stored
      )
    },
  })

  // 8. 新旧键并存：新键优先，旧键里的温度 0.4 不该漏进请求。
  await runCase({
    name: '新旧键并存：新键优先，只发 top_p 0.5',
    sampling: { temperature: null, topP: 0.5 },
    legacy: { mode: 'temperature', temperature: 0.4, topP: 0.9 },
    model: 'deepseek-v4-pro',
    effort: 'off',
    expect: (b) => b.top_p === 0.5 && !('temperature' in b),
  })

  // 补充：模型闸仍然只对 Pro 放行，Flash 即使两项都设也不发。
  await runCase({
    name: 'Flash 关思考：模型闸挡住，两项都不发',
    sampling: { temperature: 0.6, topP: 0.85 },
    model: 'deepseek-flash',
    effort: 'off',
    expect: (b) => !('temperature' in b) && !('top_p' in b),
  })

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
