// 设置可用性验收：会话采样控件、采样分组、四个帮助、连接测试。
// 用法：pnpm build 后 node _probe/settings-usability.mjs
import { spawn } from 'node:child_process'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = resolve(fileURLToPath(new URL('.', import.meta.url)), '..')
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const PORT = 9595
const WEB_PORT = 8170
const PROFILE = join(tmpdir(), 'settings-usability-probe')
const SHOTS = join(REPO, 'screenshots')

await rm(PROFILE, { recursive: true, force: true })
await mkdir(SHOTS, { recursive: true })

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
let modelsMode = 'ok'
const modelRequests = []
const messageRequests = []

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
          { name: 'Access-Control-Allow-Methods', value: 'GET, POST, OPTIONS' },
        ],
      })
      return
    }
    if (request.url.includes('/models')) {
      modelRequests.push({ url: request.url, auth: request.headers.Authorization ?? request.headers.authorization ?? '' })
      if (modelsMode === 'hang') {
        return
      }
      if (modelsMode === 'ok') {
        send('Fetch.fulfillRequest', {
          requestId,
          responseCode: 200,
          responseHeaders: [
            { name: 'Content-Type', value: 'application/json' },
            { name: 'Access-Control-Allow-Origin', value: '*' },
          ],
          body: Buffer.from(JSON.stringify({ data: [{ id: 'deepseek-flash' }] })).toString('base64'),
        })
        return
      }
      if (modelsMode === 'html') {
        send('Fetch.fulfillRequest', {
          requestId,
          responseCode: 200,
          responseHeaders: [
            { name: 'Content-Type', value: 'text/html' },
            { name: 'Access-Control-Allow-Origin', value: '*' },
          ],
          body: Buffer.from('<html>not json</html>').toString('base64'),
        })
        return
      }
      if (modelsMode === 'badjson') {
        send('Fetch.fulfillRequest', {
          requestId,
          responseCode: 200,
          responseHeaders: [
            { name: 'Content-Type', value: 'application/json' },
            { name: 'Access-Control-Allow-Origin', value: '*' },
          ],
          body: Buffer.from('not-json').toString('base64'),
        })
        return
      }
      const status = Number(modelsMode)
      send('Fetch.fulfillRequest', {
        requestId,
        responseCode: status,
        responseHeaders: [
          { name: 'Content-Type', value: 'application/json' },
          { name: 'Access-Control-Allow-Origin', value: '*' },
        ],
        body: Buffer.from('{}').toString('base64'),
      })
      return
    }
    if (request.url.includes('/messages')) {
      messageRequests.push(request.url)
      const sse = [
        'event: message_start',
        'data: {"type":"message_start","message":{"id":"m","model":"deepseek-flash","usage":{"input_tokens":10,"output_tokens":0}}}',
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
        'data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":1}}',
        '',
        'event: message_stop',
        'data: {"type":"message_stop"}',
        '',
      ].join('\n')
      send('Fetch.fulfillRequest', {
        requestId,
        responseCode: 200,
        responseHeaders: [{ name: 'Content-Type', value: 'text/event-stream' }],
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
const waitFor = async (expression, timeoutMs = 8000) => {
  const began = Date.now()
  while (Date.now() - began < timeoutMs) {
    if (await evaluate(`!!(${expression})`)) return true
    await sleep(120)
  }
  return false
}
const pointerClick = async (selector) => {
  const spot = await evaluate(`(function () {
    var el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    var r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return null;
    return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
  })()`)
  if (!spot) return false
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...spot, button: 'left', clickCount: 1 })
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...spot, button: 'left', clickCount: 1 })
  return true
}
const clickText = async (text) => {
  const spot = await evaluate(`(function () {
    var nodes = document.querySelectorAll('button, [role="tab"], [role="radio"], [role="option"]');
    for (var i = 0; i < nodes.length; i++) {
      if ((nodes[i].textContent || '').trim() === ${JSON.stringify(text)}) {
        var r = nodes[i].getBoundingClientRect();
        if (r.width < 2 || r.height < 2) continue;
        return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
      }
    }
    return null;
  })()`)
  if (!spot) return false
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...spot, button: 'left', clickCount: 1 })
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...spot, button: 'left', clickCount: 1 })
  return true
}
const shot = async (name) => {
  const data = (await send('Page.captureScreenshot', { format: 'png' })).result.data
  await writeFile(join(SHOTS, name), Buffer.from(data, 'base64'))
}

const results = []
const check = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

const seed = `(function () {
  localStorage.setItem('chat-demo:disclaimer-ack', '1');
  localStorage.setItem('chat-demo:api-key', 'sk-saved-A');
  localStorage.setItem('chat-demo:model', 'deepseek-flash');
  localStorage.setItem('chat-demo:sampling-v2', JSON.stringify({ temperature: 0.6, topP: 0.85 }));
  return true
})()`

const openSettings = async (tab) => {
  await clickText('设置')
  if (!(await waitFor(`document.querySelector('[role="dialog"]')`, 1500))) {
    await evaluate(`(function () {
      var labels = ['打开边栏', '展开侧栏', '菜单', '打开侧边栏'];
      for (var i = 0; i < labels.length; i++) {
        var b = document.querySelector('button[aria-label="' + labels[i] + '"]');
        if (b) { b.click(); return true }
      }
      return false
    })()`)
    await sleep(300)
    await clickText('设置')
    await waitFor(`document.querySelector('[role="dialog"]')`)
  }
  await sleep(200)
  if (tab) {
    await clickText(tab)
    await sleep(200)
  }
}

try {
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Fetch.enable', { patterns: [{ urlPattern: '*api.deepseek.com*' }] })
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1280,
    height: 800,
    deviceScaleFactor: 1,
    mobile: false,
  })
  await send('Page.navigate', { url: `http://127.0.0.1:${WEB_PORT}/` })
  await sleep(1200)
  await evaluate(seed)
  await send('Page.reload')
  await sleep(1500)

  // A1：会话采样三选一，pointer 点击不误关父卡片
  await pointerClick('[data-role="model-chip"]')
  await waitFor(`document.querySelector('[role="dialog"]')`)
  const beforeA1 = await evaluate(`document.querySelectorAll('[role="dialog"]').length`)
  await clickText('自定义')
  await sleep(200)
  const customShown = await evaluate(`!!document.querySelector('[role="dialog"] input[type="range"]')`)
  const dialogStill = await evaluate(`document.querySelectorAll('[role="dialog"]').length === ${beforeA1}`)
  check('A1 自定义显示滑杆且父卡片未关', customShown && dialogStill, `custom=${customShown} dialog=${dialogStill}`)
  await clickText('跟随默认')
  await sleep(200)
  const followShown = await evaluate(`!document.querySelector('[role="dialog"] input[type="range"]')`)
  check('A1 跟随默认收起滑杆', followShown)
  await clickText('服务端默认')
  await sleep(200)
  const serverShown = await evaluate(`!document.querySelector('[role="dialog"] input[type="range"]')`)
  check('A1 服务端默认收起滑杆', serverShown)
  await shot('settings-a1-picker.png')
  await evaluate(`document.querySelector('[data-role="model-chip"]').click()`)
  await sleep(200)

  // A2/A3：设置页采样分组与局部恢复
  await openSettings('个性化')
  const group = await evaluate(`(function () {
    var nodes = Array.from(document.querySelectorAll('div'));
    var group = nodes.find(function (node) { return node.className.indexOf('samplingGroup') >= 0 });
    if (!group) return null;
    var text = group.textContent || '';
    return {
      text: text.indexOf('温度') >= 0 && text.indexOf('Top P') >= 0,
      reset: Array.from(group.querySelectorAll('button')).some(function (b) { return (b.textContent || '').trim() === '恢复默认' }),
      help: group.querySelectorAll('button[aria-label]').length,
    };
  })()`)
  check('A2 采样分组含温度/Top P/恢复/问号', Boolean(group?.text && group?.reset && group?.help >= 3), JSON.stringify(group))
  const beforeReset = await evaluate(`localStorage.getItem('chat-demo:model') + '|' + localStorage.getItem('chat-demo:effort') + '|' + localStorage.getItem('chat-demo:api-key')`)
  await evaluate(`(function () {
    var group = Array.from(document.querySelectorAll('div')).find(function (n) { return n.className.indexOf('samplingGroup') >= 0 });
    if (!group) return false;
    var b = Array.from(group.querySelectorAll('button')).find(function (x) { return (x.textContent || '').trim() === '恢复默认' });
    if (!b) return false;
    b.click();
    return true;
  })()`)
  await sleep(400)
  const afterReset = await evaluate(`localStorage.getItem('chat-demo:sampling-v2')`)
  const afterKeys = await evaluate(`localStorage.getItem('chat-demo:model') + '|' + localStorage.getItem('chat-demo:effort') + '|' + localStorage.getItem('chat-demo:api-key')`)
  console.log('DEBUG A3 settingsOpen', await evaluate(`document.querySelector('[role="dialog"]') !== null`))
  check('A3 恢复只把采样置 null', afterReset === JSON.stringify({ temperature: null, topP: null }), afterReset)
  check('A3 模型/思考/Key 不变', beforeReset === afterKeys, afterKeys)

  // A4：四个帮助入口
  if (!(await evaluate(`document.querySelector('[role="dialog"]') !== null`))) {
    await openSettings('个性化')
  }
  console.log(
    'DEBUG A4 labels',
    JSON.stringify(
      await evaluate(
        `Array.from(document.querySelectorAll('button[aria-label]')).map(function (b) { return b.getAttribute('aria-label') }).filter(Boolean)`
      )
    )
  )
  for (const [label, title] of [
    ['思考深度', '思考深度'],
    ['采样参数说明', '采样参数'],
    ['温度', '温度'],
    ['Top P', 'Top P'],
  ]) {
    const helpSelector = `button[aria-label=${JSON.stringify(label)}]`
    await evaluate(
      `document.querySelector(${JSON.stringify(helpSelector)}).scrollIntoView({ block: 'center' })`
    )
    const opened = await pointerClick(helpSelector)
    await sleep(250)
    const dialog = await evaluate(`(function () {
      var d = document.querySelectorAll('[role="dialog"]');
      var last = d[d.length - 1];
      if (!last) return null;
      var body = last.textContent || '';
      return { title: (last.querySelector('[id]') || {}).textContent || '', bodyLength: body.length, closable: !!last.querySelector('button[aria-label="关闭"]') };
    })()`)
    check(
      `A4 ${title} 帮助打开`,
      opened && Boolean(dialog) && dialog.bodyLength > 100,
      JSON.stringify(dialog)
    )
    if (label === '思考深度') {
      const focusInsideHelp = () =>
        evaluate(`(function () {
        var dialogs = document.querySelectorAll('[role="dialog"]');
        return dialogs.length === 2 && dialogs[1].contains(document.activeElement);
      })()`)
      check('A4 帮助打开后焦点进入弹窗', await focusInsideHelp())
      for (const backwards of [false, true]) {
        let stayedInside = true
        for (let step = 0; step < 4; step += 1) {
          const key = { key: 'Tab', windowsVirtualKeyCode: 9, modifiers: backwards ? 8 : 0 }
          await send('Input.dispatchKeyEvent', { type: 'keyDown', ...key })
          await send('Input.dispatchKeyEvent', { type: 'keyUp', ...key })
          stayedInside = (await focusInsideHelp()) && stayedInside
        }
        check(`A4 ${backwards ? 'Shift+Tab' : 'Tab'} 循环不会操作底层设置`, stayedInside)
      }
    }
    if (dialog) {
      await evaluate(`(function () {
        var d = document.querySelectorAll('[role="dialog"]');
        var last = d[d.length - 1];
        var b = last && last.querySelector('button[aria-label="关闭"]');
        if (b) b.click();
      })()`)
      await sleep(200)
    }
    const settingsOpen = await evaluate(
      `Array.from(document.querySelectorAll('[role="dialog"]')).some(function (d) { return (d.textContent || '').indexOf('个性化') >= 0 || (d.textContent || '').indexOf('通用设置') >= 0 })`
    )
    check(`A4 ${title} 关闭后仍在设置`, settingsOpen)
    if (label === '思考深度') {
      check(
        'A4 关闭帮助后焦点回到入口',
        await evaluate(`document.activeElement.getAttribute('aria-label') === '思考深度'`)
      )
    }
  }
  await shot('settings-a4-help.png')

  // A5/A8：供应商连接测试
  await clickText('供应商')
  await sleep(300)
  modelsMode = 'ok'
  const beforeModelList = await evaluate(`localStorage.getItem('chat-demo:model-list')`)
  const beforeKey = await evaluate(`localStorage.getItem('chat-demo:api-key')`)
  const modelCount = modelRequests.length
  const messageCount = messageRequests.length
  await clickText('测试连接')
  const okShown = await waitFor(`document.body.textContent.includes('连接成功，API Key 验证通过')`, 5000)
  check('A5 200 显示连接成功', okShown)
  check('A8 请求打到 /models', modelRequests.length > modelCount && modelRequests.at(-1).url.includes('/models'), JSON.stringify(modelRequests.at(-1)))
  check('A8 请求带 Bearer', modelRequests.at(-1)?.auth.includes('sk-saved-A'), modelRequests.at(-1)?.auth)
  check('A8 未触发消息生成', messageRequests.length === messageCount, String(messageRequests.length))
  check('A8 未改 Key', (await evaluate(`localStorage.getItem('chat-demo:api-key')`)) === beforeKey)
  check('A8 未改模型缓存', (await evaluate(`localStorage.getItem('chat-demo:model-list')`)) === beforeModelList)

  for (const [mode, text, name] of [
    ['401', '鉴权失败，请检查 API Key', '401 鉴权失败'],
    ['403', '访问被拒绝', '403 拒绝访问'],
    ['429', '请求过于频繁，请稍后再试', '429 限流'],
    ['500', '服务异常，请稍后再试', '5xx 服务异常'],
    ['html', '响应异常，请确认接口地址', 'HTML 响应异常'],
    ['badjson', '响应异常，请确认接口地址', '非法 JSON 响应异常'],
  ]) {
    modelsMode = mode
    if (!(await clickText('测试连接'))) {
      await clickText('重试')
    }
    const shown = await waitFor(`document.body.textContent.includes(${JSON.stringify(text)})`, 5000)
    check(`A5 ${name}`, shown)
  }

  // A6：收不到响应头，10 秒截止后退出测试中状态
  modelsMode = 'hang'
  if (!(await clickText('测试连接'))) {
    await clickText('重试')
  }
  const timedOut = await waitFor(`document.body.textContent.includes('测试超时（10 秒）')`, 12000)
  check('A6 无响应头 10 秒超时', timedOut)
  check(
    'A6 超时后按钮可再点',
    !(await evaluate(`document.body.textContent.includes('正在测试…')`))
  )

  // A7：编辑 Key B 测试 B，保存值仍 A
  modelsMode = 'ok'
  console.log('DEBUG A7 labels', JSON.stringify(await evaluate(`Array.from(document.querySelectorAll('button[aria-label]')).map(function (b) { return b.getAttribute('aria-label') }).filter(Boolean)`)))
  const editClicked = await evaluate(`(function () {
    var b = document.querySelector('button[aria-label*="API Key"]') || document.querySelector('button[title*="API Key"]');
    if (!b) return false;
    b.click();
    return true;
  })()`)
  console.log('DEBUG A7 editClicked', editClicked)
  await sleep(200)
  await evaluate(`(function () {
    var el = document.querySelector('input[type="password"]');
    if (!el) return false;
    var setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(el, 'sk-edit-B');
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`)
  await sleep(200)
  const testCount = modelRequests.length
  await clickText('测试连接')
  await sleep(800)
  check('A7 编辑态测试使用 B', modelRequests.length > testCount && modelRequests.at(-1).auth.includes('sk-edit-B'), modelRequests.at(-1)?.auth)
  check('A7 测试不改已保存 Key', (await evaluate(`localStorage.getItem('chat-demo:api-key')`)) === 'sk-saved-A')

  await shot('settings-usability.png')

  // A9：布局与主题
  await clickText('个性化')
  await sleep(200)
  for (const [width, height] of [
    [320, 640],
    [360, 800],
    [390, 844],
    [1280, 800],
  ]) {
    await send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: width < 600,
    })
    await sleep(400)
    const overflow = await evaluate(`document.documentElement.scrollWidth > innerWidth + 1`)
    check(`布局 ${width}×${height} 无横向溢出`, !overflow)
    await shot(`settings-${width}x${height}.png`)
  }

  await evaluate(`localStorage.setItem('chat-demo:theme', 'dark')`)
  await send('Page.reload')
  await sleep(1400)
  await openSettings('个性化')
  const darkOverflow = await evaluate(`document.documentElement.scrollWidth > innerWidth + 1`)
  check('深色主题无横向溢出', !darkOverflow)
  await shot('settings-dark.png')

  await evaluate(`localStorage.setItem('chat-demo:locale', 'en-US')`)
  await send('Page.reload')
  await sleep(1400)
  await openSettings('personalize')
  const enOverflow = await evaluate(`document.documentElement.scrollWidth > innerWidth + 1`)
  check('英文无横向溢出', !enOverflow)
  await shot('settings-en.png')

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
