// 探针：标题栏下的状态栏——余额位、上下文圆环百分比、点击反馈。
// 不请求真实接口：无 Key 时余额显示 --；圆环用 seed 的用量 + 缓存的上限算。
// 用法：先 pnpm build，再 node _probe/usage-bar.mjs
import { spawn } from 'node:child_process'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = resolve(fileURLToPath(new URL('.', import.meta.url)), '..')

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const PORT = 9577
const WEB_PORT = 8143
const PROFILE = join(tmpdir(), 'usage-probe-profile')
// PROBE_SHOTS 可在沙箱里指向可写目录；默认仍落到仓库的 screenshots/
const SHOTS = resolve(process.env.PROBE_SHOTS ?? join(REPO, 'screenshots'))
const SHOT = join(SHOTS, 'usage-bar.png')

await rm(PROFILE, { recursive: true, force: true })
await mkdir(SHOTS, { recursive: true })

// PROBE_DIST 可在不能重建 dist 的环境里指向同一份构建配置产出的临时目录
const WEB_ROOT = resolve(process.env.PROBE_DIST ?? join(REPO, 'dist'))
const server = spawn(
  process.execPath,
  [join(REPO, 'tools/serve.mjs'), WEB_ROOT, String(WEB_PORT)],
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
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data)
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg)
    pending.delete(msg.id)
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
  if (res.result?.exceptionDetails) throw new Error(res.result.exceptionDetails.text)
  return res.result?.result?.value
}
const waitFor = async (expression, timeoutMs = 15000) => {
  const began = Date.now()
  while (Date.now() - began < timeoutMs) {
    if (await evaluate(`!!(${expression})`)) return Date.now() - began
    await sleep(200)
  }
  return -1
}

const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}
const bodyHas = (text) => `(document.body.textContent || '').indexOf(${JSON.stringify(text)}) >= 0`

const USAGE = {
  input_tokens: 64000,
  cache_creation_input_tokens: 0,
  cache_read_input_tokens: 0,
  output_tokens: 1000,
}
const ANSWER = '这是一条带用量记录的回答。'

const seed = (id, title, answer, usage, error = null) => `new Promise(function (resolve, reject) {
  var req = indexedDB.open('chat-demo')
  req.onerror = function () { reject(req.error) }
  req.onsuccess = function () {
    var db = req.result
    var now = Date.now()
    var tx = db.transaction(['sessions', 'sessionSummaries'], 'readwrite')
    tx.objectStore('sessions').put({
      id: ${JSON.stringify(id)},
      title: ${JSON.stringify(title)},
      createdAt: now,
      updatedAt: now,
      messages: [
        { id: ${JSON.stringify(id + '-u')}, role: 'user', content: '用量检查', files: [], createdAt: now - 3000 },
        {
          id: ${JSON.stringify(id + '-a')},
          role: 'assistant',
          createdAt: now - 2000,
          model: 'deepseek-flash',
          thinking: false,
          prefix: true,
          status: ${JSON.stringify(error ? 'error' : 'done')},
          blocks: [{ type: 'text', text: ${JSON.stringify(answer)} }],
          usage: ${JSON.stringify(usage)},
          usageSource: { model: 'deepseek-flash', compactionId: null },
          error: ${JSON.stringify(error)},
          errorSource: { model: 'deepseek-flash', compactionId: null }
        }
      ]
    })
    tx.objectStore('sessionSummaries').put({
      id: ${JSON.stringify(id)},
      title: ${JSON.stringify(title)},
      createdAt: now,
      updatedAt: now
    })
    tx.oncomplete = function () { db.close(); resolve(true) }
    tx.onerror = function () { reject(tx.error) }
  }
})`

const openDrawer = `(function () {
  var btn = document.querySelector('button[aria-label="打开边栏"]')
  if (btn) btn.click()
})()`

const clickSession = async (title) => {
  return evaluate(`(function () {
    var nodes = document.querySelectorAll('div')
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].childElementCount === 0 && (nodes[i].textContent || '').trim() === ${JSON.stringify(title)}) {
        var rect = nodes[i].getBoundingClientRect()
        if (rect.width < 10 || rect.height < 10 || rect.x < 0 || rect.x >= innerWidth) continue
        nodes[i].click()
        return true
      }
    }
    return false
  })()`)
}

const clickButtonText = (text) =>
  evaluate(`(function () {
    var nodes = document.querySelectorAll('button')
    for (var i = 0; i < nodes.length; i++) {
      if ((nodes[i].textContent || '').trim() === ${JSON.stringify(text)}) {
        nodes[i].click()
        return true
      }
    }
    return false
  })()`)

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true,
    screenWidth: 390,
    screenHeight: 844,
  })
  await send('Page.navigate', { url: `http://127.0.0.1:${WEB_PORT}/` })
  await waitFor(`document.getElementById('root') && document.getElementById('root').children.length > 0`)
  // 不填 Key：余额位应显示 --；上下文上限来自模型清单缓存（2026-12-02 起状态栏读同一份清单）
  await evaluate(`localStorage.setItem('chat-demo:model-list', JSON.stringify({
    keyId: null, at: Date.now(), models: [
      { id: 'deepseek-flash', name: 'DeepSeek Flash', contextWindow: 128000, maxOutputTokens: 1000 },
      { id: 'probe-pro', name: 'Probe Pro', contextWindow: 2000000, maxOutputTokens: 100000 }
    ]
  }))`)
  await evaluate(`(function () {
    var nodes = document.querySelectorAll('button')
    for (var i = 0; i < nodes.length; i++) {
      if ((nodes[i].textContent || '').trim() === '我知道了') { nodes[i].click(); return true }
    }
    return false
  })()`)
  await sleep(400)

  check('塞进一条带用量的会话', (await evaluate(seed('probe-u1', '用量检查', ANSWER, USAGE))) === true)

  await send('Page.navigate', { url: `http://127.0.0.1:${WEB_PORT}/` })
  await waitFor(`document.getElementById('root') && document.getElementById('root').children.length > 0`)
  await sleep(500)
  await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
  await evaluate(openDrawer)
  await sleep(600)
  await waitFor(bodyHas('用量检查'))
  check('点开了会话', await clickSession('用量检查'))
  await waitFor(bodyHas(ANSWER))
  await sleep(600)

  check('状态栏出现余额位（无 Key 时为 --）', await evaluate(bodyHas('--')))
  check('圆环按缓存上限算出 51%', await evaluate(bodyHas('51%')))
  check('状态栏里有圆环 SVG', (await evaluate(`document.querySelectorAll('svg').length`)) >= 1)

  // 点圆环：无 Key 时要给出「先填 Key」的提示，不能静默
  await evaluate(`(function () {
    var buttons = document.querySelectorAll('button')
    for (var i = 0; i < buttons.length; i++) {
      if ((buttons[i].textContent || '').indexOf('%') >= 0) { buttons[i].click(); return true }
    }
    return false
  })()`)
  await sleep(400)
  check('点圆环提示先填 API Key', await evaluate(bodyHas('先在设置里填 API Key')))

  // 同一预算依次覆盖 90%、超限、接近 100% 与刚好用满；超限后的错误气泡仍要说明四个数。
  check('种入 90% 用量', (await evaluate(seed('probe-u2', '预算九成', '九成回答', { ...USAGE, input_tokens: 113300 }))) === true)
  check('种入超限用量', (await evaluate(seed('probe-u3', '预算超限', '超限回答', { ...USAGE, input_tokens: 129000 }))) === true)
  check('种入九成九用量', (await evaluate(seed('probe-u7', '预算九成九', '九成九回答', { ...USAGE, input_tokens: 126360 }))) === true)
  check('种入刚好用满用量', (await evaluate(seed('probe-u8', '预算刚好', '刚好回答', { ...USAGE, input_tokens: 127000 }))) === true)
  const contextError = "This model's maximum context length is 1,048,576 tokens. However, you requested 1,049,287 tokens (961,747 in the messages, 87,540 in the completion)."
  check('种入上下文错误', (await evaluate(seed('probe-u4', '上下文错误', '', null, { kind: 'http', status: 400, message: contextError }))) === true)
  check('种入 EOF 错误', (await evaluate(seed('probe-u5', '请求 EOF', '', null, { kind: 'http', status: 400, message: 'Failed to parse the request body as JSON: EOF while parsing a value at line 1 column 0' }))) === true)
  check('种入其他 400', (await evaluate(seed('probe-u6', '其他错误', '', null, { kind: 'http', status: 400, message: 'Invalid attachment purpose' }))) === true)

  await send('Page.navigate', { url: `http://127.0.0.1:${WEB_PORT}/` })
  await waitFor(`document.getElementById('root') && document.getElementById('root').children.length > 0`)
  await sleep(500)
  const openSeeded = async (title) => {
    await evaluate(openDrawer)
    await waitFor(bodyHas(title))
    return clickSession(title)
  }
  check('点开 90% 会话', await openSeeded('预算九成'))
  check('九成回答已显示', (await waitFor(bodyHas('九成回答'), 3000)) >= 0)
  const ninetyText = await evaluate(`(document.querySelector('[data-role="usage-percent"]') || {}).textContent`)
  check('读数到 89%（整窗口径）', ninetyText === '89%', ninetyText)
  check('点开超限会话', await openSeeded('预算超限'))
  check('超限回答已显示', (await waitFor(bodyHas('超限回答'), 3000)) >= 0)
  const overText = await evaluate(`(document.querySelector('[data-role="usage-percent"]') || {}).textContent`)
  check('超额显示真实百分比 102%', overText === '102%', overText)
  check('点开九成九会话', await openSeeded('预算九成九'))
  check('九成九回答已显示', (await waitFor(bodyHas('九成九回答'), 3000)) >= 0)
  const nearText = await evaluate(`(document.querySelector('[data-role="usage-percent"]') || {}).textContent`)
  check('99.5% 不被舍入成用满', nearText === '99.5%', nearText)
  check('点开刚好用满会话', await openSeeded('预算刚好'))
  check('刚好用满回答已显示', (await waitFor(bodyHas('刚好回答'), 3000)) >= 0)
  const fullText = await evaluate(`(document.querySelector('[data-role="usage-percent"]') || {}).textContent`)
  check('刚好用满显示 100%', fullText === '100%', fullText)
  check('点开上下文错误', await openSeeded('上下文错误'))
  check('超限气泡给出压缩建议', (await waitFor(bodyHas('这段聊天太长了，压缩旧消息后再试。'), 3000)) >= 0)
  const contextText = await evaluate('document.body.innerText')
  check('超限气泡不显示报错数字', !['961,747', '87,540', '1,048,576', '711', 'maximum context length'].some((item) => contextText.includes(item)) && !contextText.includes('开启新对话'), contextText.slice(-220))
  const errorPercent = await evaluate(`(document.querySelector('[data-role="usage-percent"]') || {}).textContent`)
  check('没有可靠用量时圆环显示待更新', errorPercent === '用量待更新', errorPercent)
  check('点气泡里的压缩旧消息', await clickButtonText('压缩旧消息'))
  check('打开同一个上下文面板', (await waitFor(`!!document.querySelector('[data-role="context-hero"]')`, 3000)) >= 0)
  const panelCapacity = await evaluate(`(document.querySelector('[data-role="context-capacity"]') || {}).textContent || ''`)
  check('详情给出容量与待更新', panelCapacity.trim() === '总容量 128K · 用量待更新', panelCapacity)
  const panelText = await evaluate(
    `(function () { var d = document.querySelector('[role="dialog"]'); return d ? d.innerText : '' })()`
  )
  check('详情不重复失败提示也不显示报错数字', !['这段聊天太长了', '961,747', '87,540', '1,048,576'].some((item) => panelText.includes(item)), panelText.slice(0, 220))
  await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
  await sleep(300)
  check('上下文错误会话打开模型选择', await evaluate(`(function () {
    var el = document.querySelector('[data-role="model-chip"]')
    if (el) { el.click(); return true }
    return false
  })()`))
  await sleep(300)
  check('上下文错误会话切到 Probe Pro', await clickButtonText('Probe Pro'))
  await sleep(400)
  const switchedErrorPercent = await evaluate(`(document.querySelector('[data-role="usage-percent"]') || {}).textContent`)
  check('无用量时切模型仍显示待更新', switchedErrorPercent === '用量待更新', switchedErrorPercent)
  check('切模型后原报错气泡仍在', (await evaluate(bodyHas('这段聊天太长了'))) && (await evaluate(bodyHas('压缩旧消息'))))
  await evaluate(`(function () {
    var el = document.querySelector('[data-role="model-chip"]')
    if (el) el.click()
  })()`)
  await sleep(200)
  await evaluate(`(function () {
    var el = document.querySelector('[data-role="model-chip"]')
    if (el) el.click()
  })()`)
  await sleep(300)
  check('切回 DeepSeek Flash', await clickButtonText('DeepSeek Flash'))
  await sleep(400)
  const restoredPercent = await evaluate(`(document.querySelector('[data-role="usage-percent"]') || {}).textContent`)
  check('切回原模型后仍是待更新', restoredPercent === '用量待更新', restoredPercent)
  await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
  check('截图前关闭设置弹窗，错误气泡可见', (await waitFor(`document.querySelector('[role="dialog"]') === null`, 3000)) >= 0)
  const contextShot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
  await writeFile(join(SHOTS, 'usage-context-error.png'), Buffer.from(contextShot.result.data, 'base64'))
  check('点开 EOF 错误', await openSeeded('请求 EOF'))
  check('EOF 有人话且不责怪用户', (await waitFor(bodyHas('请求未完整送达服务器'), 3000)) >= 0)
  const eofShot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
  await writeFile(join(SHOTS, 'usage-eof-error.png'), Buffer.from(eofShot.result.data, 'base64'))
  check('点开其他 400', await openSeeded('其他错误'))
  check('其他 400 保留原文', (await waitFor(bodyHas('Invalid attachment purpose'), 3000)) >= 0)
  check('其他 400 不出现压缩提示', !(await evaluate(bodyHas('这段聊天太长了'))))

  // ---- 阶段 2：网络挂起时，加载态必须收敛，不能永远停在 … ----
  await evaluate(`localStorage.setItem('chat-demo:api-key', 'sk-probe-not-real')`)
  await evaluate(`localStorage.removeItem('chat-demo:model-list')`)
  await send('Fetch.enable', { patterns: [{ urlPattern: '*api.deepseek.com*' }] })
  await send('Page.navigate', { url: `http://127.0.0.1:${WEB_PORT}/` })
  await waitFor(`document.getElementById('root') && document.getElementById('root').children.length > 0`)
  // 余额 8 秒超时、/models 5 秒超时；留 9 秒余量
  await sleep(9000)
  const balanceText = await evaluate(
    `(document.querySelector('[data-role="usage-balance"]') || {}).textContent || ''`
  )
  const percentText = await evaluate(
    `(document.querySelector('[data-role="usage-percent"]') || {}).textContent || ''`
  )
  check('网络挂起 9 秒后余额不再是 …（超时收敛）', balanceText !== '…', balanceText)
  check('网络挂起 9 秒后圆环不再是 …（超时收敛）', percentText !== '…', percentText)
  await send('Fetch.disable')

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
