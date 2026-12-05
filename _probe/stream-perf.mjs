// 60-second fake SSE stream in a real browser. No API request or key is sent.
// node _probe/stream-perf.mjs; PROBE_STREAM_SECONDS=3 for a smoke run.
import { spawn } from 'node:child_process'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const repo = resolve(fileURLToPath(new URL('.', import.meta.url)), '..')
const chromePath =
  process.env.PROBE_CHROME ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const seconds = Number(process.env.PROBE_STREAM_SECONDS ?? 60)
const fragments = Math.round(seconds * 10)
const port = 9592
const webPort = 8152
const profile = join(tmpdir(), 'stream-perf-profile')
await rm(profile, { recursive: true, force: true })
await mkdir(join(repo, 'screenshots'), { recursive: true })

const server = spawn(
  process.execPath,
  [join(repo, 'tools/serve.mjs'), join(repo, 'dist'), String(webPort)],
  { cwd: repo, stdio: 'ignore' }
)
const chrome = spawn(
  chromePath,
  [
    '--headless',
    '--no-sandbox',
    '--hide-scrollbars',
    '--mute-audio',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    'about:blank',
  ],
  { stdio: 'ignore' }
)
let ws
try {
  let page
  for (let i = 0; i < 80; i++) {
    try {
      const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
      page = pages.find((item) => item.type === 'page')
      if (page) break
    } catch {}
    await sleep(250)
  }
  if (!page) throw new Error('Chrome DevTools 没有启动')
  ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve)
    ws.addEventListener('error', reject)
  })
  let sequence = 0
  const pending = new Map()
  ws.addEventListener('message', (event) => {
    const response = JSON.parse(event.data)
    if (response.id && pending.has(response.id)) {
      pending.get(response.id)(response)
      pending.delete(response.id)
    }
  })
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      const id = ++sequence
      pending.set(id, resolve)
      ws.send(JSON.stringify({ id, method, params }))
    })
  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    })
    if (result.result?.exceptionDetails) throw new Error(result.result.exceptionDetails.text)
    return result.result?.result?.value
  }
  const waitFor = async (expression, timeoutMs) => {
    const began = Date.now()
    while (Date.now() - began < timeoutMs) {
      if (await evaluate(`!!(${expression})`)) return true
      await sleep(200)
    }
    return false
  }
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', {
    width: 360,
    height: 800,
    deviceScaleFactor: 3,
    mobile: true,
    screenWidth: 360,
    screenHeight: 800,
  })
  await send('Emulation.setCPUThrottlingRate', { rate: 4 })
  const injection = `(function () {
    localStorage.setItem('chat-demo:api-key', 'sk-probe-not-real')
    window.__dsEchoParseProbe = []
    var state = window.__streamProbe = { sent: 0, totalChars: 0, started: 0, doneAt: 0, longs: [] }
    new PerformanceObserver(function (list) {
      list.getEntries().forEach(function (entry) { state.longs.push({ at: entry.startTime, ms: entry.duration }) })
    }).observe({ entryTypes: ['longtask'] })
    var original = window.fetch.bind(window)
    var frame = function (type, value) { return 'event: ' + type + '\\ndata: ' + JSON.stringify(value) + '\\n\\n' }
    var encoder = new TextEncoder()
    window.fetch = function (input, init) {
      var url = typeof input === 'string' ? input : input.url
      if (url.indexOf('/balance') >= 0) return Promise.resolve(new Response('{"is_available":true,"balance_infos":[]}', { status: 200, headers: { 'Content-Type': 'application/json' } }))
      if (url.indexOf('/models') >= 0) return Promise.resolve(new Response('{"data":[{"id":"deepseek-flash","context_window":1048576,"max_output_tokens":8192}]}', { status: 200, headers: { 'Content-Type': 'application/json' } }))
      if (url.indexOf('/messages') >= 0) {
        state.started = performance.now()
        var stream = new ReadableStream({ start: function (controller) {
          controller.enqueue(encoder.encode(frame('message_start', { type: 'message_start', message: { id: 'probe-stream', model: 'deepseek-flash' } })))
          controller.enqueue(encoder.encode(frame('content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } })))
          var index = 0
          var timer = setInterval(function () {
            index += 1
            var text = '\\n\\n第' + index + '段：**流式性能探针**，这是逐段增长的回答，包含普通文本与 $x^2+y^2$。'
            state.totalChars += text.length
            state.sent = index
            controller.enqueue(encoder.encode(frame('content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: text } })))
            if (index >= ${fragments}) {
              clearInterval(timer)
              controller.enqueue(encoder.encode(frame('content_block_stop', { type: 'content_block_stop', index: 0 })))
              controller.enqueue(encoder.encode(frame('message_delta', { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null } })))
              controller.enqueue(encoder.encode(frame('message_stop', { type: 'message_stop' })))
              state.doneAt = performance.now()
              controller.close()
            }
          }, 100)
        } })
        return Promise.resolve(new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } }))
      }
      return original(input, init)
    }
  })()`
  await send('Page.addScriptToEvaluateOnNewDocument', { source: injection })
  await send('Page.navigate', { url: `http://127.0.0.1:${webPort}/` })
  if (!(await waitFor(`document.querySelector('textarea')`, 30000))) throw new Error('输入框未出现')
  await evaluate(
    `(function () { var buttons=document.querySelectorAll('button'); for(var i=0;i<buttons.length;i++){if((buttons[i].textContent||'').trim()==='我知道了'){buttons[i].click();break}} })()`
  )
  await evaluate(
    `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`
  )
  await evaluate(
    `(function () { var ta=document.querySelector('textarea'); var set=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set; set.call(ta,'流式性能测试'); ta.dispatchEvent(new Event('input',{bubbles:true})) })()`
  )
  await sleep(250)
  await evaluate(`document.querySelector('button[aria-label="发送"]').click()`)
  if (!(await waitFor(`window.__streamProbe && window.__streamProbe.started > 0`, 10000)))
    throw new Error('流式请求未开始')
  const complete = await waitFor(`window.__streamProbe.doneAt > 0`, (seconds + 15) * 1000)
  await sleep(1000)
  const report = await evaluate(`(function () {
    var s=window.__streamProbe, parses=window.__dsEchoParseProbe || []
    var longs=s.longs.filter(function (item) { return item.at >= s.started && item.at <= s.doneAt + 1000 })
    return { sent:s.sent, totalChars:s.totalChars, complete:s.doneAt>0, parseCount:parses.length,
      parsedChars:parses.reduce(function (sum,item){return sum+item.chars},0),
      parseMaxMs:Math.max(0,...parses.map(function(item){return item.ms})),
      longs:longs.map(function(item){return item.ms}),
      answerVisible:document.body.textContent.indexOf('流式性能探针')>=0 }
  })()`)
  const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
  await writeFile(
    join(repo, 'screenshots', 'stream-perf.png'),
    Buffer.from(shot.result.data, 'base64')
  )
  await writeFile(
    join(repo, 'screenshots', 'stream-perf.json'),
    `${JSON.stringify({ environment: 'Headless Chrome / 360×800@3 / CPU 4×', seconds, ...report }, null, 2)}\n`
  )
  const checks = [
    [`${seconds} 秒流式内容完整结束`, complete && report.complete && report.sent === fragments],
    ['内容在页面可见', report.answerVisible],
    [
      '流式长任务不超过 3 次且单次不超过 100ms',
      report.longs.length <= 3 && report.longs.every((ms) => ms <= 100),
    ],
    ['单次 Markdown 解析不超过 8ms', report.parseMaxMs <= 8],
    ['累计解析字符不超过最终长度 4 倍', report.parsedChars <= report.totalChars * 4],
  ]
  checks.forEach(([name, ok]) => console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`))
  console.log(JSON.stringify(report))
  console.log(`${checks.filter((item) => item[1]).length}/${checks.length} 通过`)
  if (checks.some((item) => !item[1])) process.exitCode = 1
} finally {
  ws?.close()
  chrome.kill()
  server.kill()
  await sleep(500)
  await rm(profile, { recursive: true, force: true }).catch(() => {})
}
