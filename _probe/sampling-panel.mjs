// 最小探针：模型弹层里「采样参数」是否渲染、是否在可视区内。
// 用法：pnpm build 后 node _probe/sampling-panel.mjs
import { spawn } from 'node:child_process'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = resolve(fileURLToPath(new URL('.', import.meta.url)), '..')
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const PORT = 9593
const WEB_PORT = 8168
const PROFILE = join(tmpdir(), 'sampling-panel-probe')
const SHOT = join(REPO, 'screenshots', 'sampling-panel.png')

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
          { name: 'Access-Control-Allow-Methods', value: 'GET, POST, OPTIONS' },
        ],
      })
      return
    }
    if (request.url.includes('/models')) {
      const body = JSON.stringify({
        data: [
          {
            id: 'deepseek-flash',
            name: 'DeepSeek Flash',
            context_window: 1048576,
            max_output_tokens: 64000,
            effort: { supported_levels: ['low', 'high', 'max'], default_level: 'high' },
          },
          {
            id: 'deepseek-v4-pro',
            name: 'DeepSeek Pro',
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

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Fetch.enable', { patterns: [{ urlPattern: '*api.deepseek.com*' }] })
  await send('Emulation.setDeviceMetricsOverride', {
    width: 360,
    height: 800,
    deviceScaleFactor: 3,
    mobile: true,
  })
  await send('Page.navigate', { url: `http://127.0.0.1:${WEB_PORT}/` })
  await sleep(1200)
  await evaluate(`(function () {
    localStorage.setItem('chat-demo:disclaimer-ack', '1');
    localStorage.setItem('chat-demo:api-key', 'sk-probe');
    localStorage.setItem('chat-demo:model', 'deepseek-flash');
    localStorage.setItem('chat-demo:sampling-v2', JSON.stringify({ temperature: 0.6, topP: 0.85 }));
    return true
  })()`)
  await send('Page.reload')
  await sleep(1500)
  await waitFor(`document.querySelector('[data-role="model-chip"]')`)
  await evaluate(`document.querySelector('[data-role="model-chip"]').click()`)
  await waitFor(`document.querySelector('[role="dialog"]')`)
  await sleep(300)

  const report = await evaluate(`(function () {
    var dialog = document.querySelector('[role="dialog"]');
    if (!dialog) return { error: 'no dialog' };
    var text = dialog.textContent || '';
    var rows = Array.from(dialog.querySelectorAll('div')).filter(function (node) {
      return (node.textContent || '').indexOf('Top P') >= 0 && node.children.length <= 4;
    });
    var row = rows.length ? rows[rows.length - 1] : null;
    var d = dialog.getBoundingClientRect();
    var r = row ? row.getBoundingClientRect() : null;
    return {
      hasSamplingTitle: text.indexOf('采样参数') >= 0,
      hasTemperature: text.indexOf('温度') >= 0,
      hasTopP: text.indexOf('Top P') >= 0,
      card: { top: Math.round(d.top), bottom: Math.round(d.bottom), height: Math.round(d.height) },
      scrollHeight: dialog.scrollHeight,
      clientHeight: dialog.clientHeight,
      scrollable: dialog.scrollHeight > dialog.clientHeight + 1,
      row: r ? { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height) } : null,
      rowVisible: Boolean(r && r.top >= d.top && r.bottom <= d.bottom),
      viewport: { width: innerWidth, height: innerHeight },
    };
  })()`)
  console.log(JSON.stringify(report, null, 2))

  await writeFile(SHOT, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'))
  console.log('SHOT', SHOT)
  process.exitCode = report.hasSamplingTitle && report.hasTemperature ? 0 : 1
} catch (error) {
  console.error('探针异常：', error)
  process.exitCode = 1
} finally {
  ws.close()
  chrome.kill()
  server.kill()
}
