// 探针：手机视口下打开侧栏抽屉，确认「搜索历史对话」入口存在并真的触发查询。
// 用法：先 pnpm build，再 node _probe/sider-search.mjs
import { spawn } from 'node:child_process'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const REPO = resolve(fileURLToPath(new URL('.', import.meta.url)), '..')
function fileURLToPath(url) {
  return decodeURIComponent(url.pathname).replace(/^\/([A-Za-z]:)/, '$1')
}

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const PORT = 9571
const WEB_PORT = 8137
const PROFILE = join(tmpdir(), 'sider-search-profile')
const SHOT = join(REPO, 'screenshots', 'sider-search-apk.png')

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
const waitFor = async (expression, timeoutMs = 10000) => {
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

try {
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
  await send('Page.navigate', { url: `http://127.0.0.1:${WEB_PORT}/` })
  const mounted = await waitFor(`document.getElementById('root') && document.getElementById('root').children.length > 0`)
  check('手机视口下界面挂载', mounted >= 0, `${mounted}ms`)

  // 首次打开会先弹「使用前须知」，点掉它之后才会接着弹「填 API Key」的设置弹窗
  await evaluate(`(function () {
    var nodes = document.querySelectorAll('button')
    for (var i = 0; i < nodes.length; i++) {
      if ((nodes[i].textContent || '').trim() === '我知道了') { nodes[i].click(); return true }
    }
    return false
  })()`)
  await sleep(500)
  // 再把「填 API Key」的设置弹窗按 Esc 关掉，否则点不到抽屉
  await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
  await sleep(300)
  const modal = await evaluate(`document.querySelector('[role="dialog"]') !== null`)
  check('设置弹窗已关掉（可以点抽屉了）', !modal)

  await evaluate(`(function () {
    var btn = document.querySelector('button[aria-label="打开边栏"]')
    if (btn) btn.click()
    return !!btn
  })()`)
  const box = await waitFor(`document.querySelector('input[aria-label="搜索历史对话"]')`)
  check('抽屉里出现「搜索历史对话」输入框', box >= 0, `${box}ms`)

  // React 受控输入要用原生 setter 再派发 input 事件，否则 value 改了但组件不知道
  await evaluate(`(function () {
    var input = document.querySelector('input[aria-label="搜索历史对话"]')
    var setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setter.call(input, '物理化学')
    input.dispatchEvent(new Event('input', { bubbles: true }))
    return input.value
  })()`)
  const hint = await waitFor(
    `(function () {
      var node = document.querySelector('[class*="searchHint"]')
      return node && node.textContent.indexOf('正在搜索') < 0
    })()`
  )
  const hintText = await evaluate(
    `(document.querySelector('[class*="searchHint"]') || { textContent: '' }).textContent`
  )
  check('输入后查完了（空库时给「没有找到」）', hint >= 0, `${hintText}`)

  const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
  await writeFile(SHOT, Buffer.from(shot.result.data, 'base64'))
  console.log(`截图：${SHOT}`)

  // ---- 第二阶段：真的有一条命中，点进去看抽屉收不收、会话切不切 ----
  const seeded = await evaluate(`new Promise(function (resolve, reject) {
    var req = indexedDB.open('chat-demo')
    req.onerror = function () { reject(req.error) }
    req.onsuccess = function () {
      var db = req.result
      var now = Date.now()
      var tx = db.transaction(['sessions', 'sessionSummaries'], 'readwrite')
      var fillers = []
      for (var f = 0; f < 220; f++) {
        fillers.push({
          id: 'f' + f, role: 'user', content: '无关消息 ' + f, files: [],
          createdAt: now - 1900 + f, parentId: f === 0 ? 'a2' : 'f' + (f - 1),
          selectedChildId: f < 219 ? 'f' + (f + 1) : undefined
        })
      }
      tx.objectStore('sessions').put({
        id: 'probe-search-1',
        title: '物理化学期中复习',
        createdAt: now,
        updatedAt: now,
        rootMessageId: 'u1',
        messages: [
          { id: 'u1', role: 'user', content: '物理化学第一处', files: [], createdAt: now - 5000, parentId: null, selectedChildId: 'a1' },
          { id: 'a1', role: 'assistant', model: 'deepseek-flash', prefix: true, status: 'done', createdAt: now - 4000, parentId: 'u1', selectedChildId: 'u2', blocks: [{ type: 'text', text: 'x'.repeat(12000) + '物理化学' + 'x'.repeat(19000) }] },
          { id: 'u2', role: 'user', content: '后续问题', files: [], createdAt: now - 3000, parentId: 'a1', selectedChildId: 'a2' },
          { id: 'a2', role: 'assistant', model: 'deepseek-flash', prefix: true, status: 'done', createdAt: now - 2000, parentId: 'u2', selectedChildId: 'f0', blocks: [{ type: 'text', text: '第二处物理化学' }] },
          { id: 'a-hidden', role: 'assistant', model: 'deepseek-flash', prefix: true, status: 'done', createdAt: now - 1000, parentId: 'u1', blocks: [{ type: 'text', text: '隐藏分支物理化学' }] }
        ].concat(fillers)
      })
      tx.objectStore('sessionSummaries').put({
        id: 'probe-search-1',
        title: '物理化学期中复习',
        createdAt: now,
        updatedAt: now
      })
      tx.oncomplete = function () { db.close(); resolve(true) }
      tx.onerror = function () { reject(tx.error) }
    }
  })`)
  check('塞进一条会话作为搜索目标', seeded === true)

  await send('Page.navigate', { url: `http://127.0.0.1:${WEB_PORT}/` })
  await waitFor(`document.getElementById('root') && document.getElementById('root').children.length > 0`)
  await sleep(400)
  await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
  await sleep(200)

  await evaluate(`(function () {
    var btn = document.querySelector('button[aria-label="打开边栏"]')
    if (btn) btn.click()
    return !!btn
  })()`)
  await waitFor(`document.querySelector('input[aria-label="搜索历史对话"]')`)
  await evaluate(`(function () {
    var input = document.querySelector('input[aria-label="搜索历史对话"]')
    var setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setter.call(input, '物理化学')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)
  const hit = await waitFor(`document.querySelector('button[class*="searchResult"]')`)
  const hitText = await evaluate(
    `(document.querySelector('[class*="searchGroup"]') || { textContent: '' }).textContent`
  )
  check('搜到那条会话', hit >= 0, hitText.trim().slice(0, 20))
  check('同会话五处命中可见', await evaluate(`document.querySelectorAll('button[class*="searchResult"]').length === 5 && document.body.textContent.includes('5 处命中')`))
  check('长消息深处与隐藏分支都有标注', await evaluate(`document.body.textContent.includes('需展开消息') && document.body.textContent.includes('其他分支')`))
  const multiShot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
  await writeFile(join(REPO, 'screenshots', 'sider-search-multi.png'), Buffer.from(multiShot.result.data, 'base64'))

  // 点结果：应切到该会话，且抽屉自己收起
  await evaluate(`(function () {
    var node = document.querySelector('button[class*="searchResult"]')
    if (node) node.click()
    return !!node
  })()`)
  await sleep(600)
  const drawerGone = await waitFor(`document.querySelector('[class*="drawerMask"]') === null`, 4000)
  const titleShown = await evaluate(
    `(document.body.textContent || '').indexOf('物理化学期中复习') >= 0`
  )
  check('点结果后抽屉收起', drawerGone >= 0, `${drawerGone}ms`)
  check('主区域切到了那条会话', titleShown)

  const reopenSearch = async () => {
    await evaluate(`(function () { var btn = document.querySelector('button[aria-label="打开边栏"]'); if (btn) btn.click() })()`)
    await waitFor(`document.querySelector('input[aria-label="搜索历史对话"]')`)
    await evaluate(`(function () {
      var input = document.querySelector('input[aria-label="搜索历史对话"]')
      var setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      setter.call(input, '物理化学')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })()`)
    await waitFor(`document.querySelector('button[data-message-id="a-hidden"]')`)
  }
  await reopenSearch()
  await evaluate(`document.querySelector('button[data-message-id="a-hidden"]').click()`)
  check('隐藏分支点击后正文可见', (await waitFor(`document.body.textContent.includes('隐藏分支物理化学')`)) >= 0)
  check('隐藏分支目标消息高亮', await evaluate(`!!document.querySelector('[data-search-message-id="a-hidden"][class*="searchHighlight"]')`))

  await reopenSearch()
  await evaluate(`document.querySelector('button[data-message-id="a2"]').click()`)
  check('第二处命中点击后正文可见', (await waitFor(`document.body.textContent.includes('第二处物理化学')`)) >= 0)
  check('第二处目标消息高亮', await evaluate(`!!document.querySelector('[data-search-message-id="a2"][class*="searchHighlight"]')`))
  check('长会话窗口化后仍定位早期命中', await evaluate(`Number(document.querySelector('[data-total-messages]').getAttribute('data-total-messages')) > 200 && document.querySelectorAll('[data-search-message-id]').length <= 32`))

  await reopenSearch()
  await evaluate(`document.querySelector('button[data-message-id="a1"]').click()`)
  check('长消息目标可定位并高亮', (await waitFor(`document.querySelector('[data-search-message-id="a1"][class*="searchHighlight"]')`)) >= 0)

  const shot2 = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
  await writeFile(join(REPO, 'screenshots', 'sider-search-tap.png'), Buffer.from(shot2.result.data, 'base64'))
} finally {
  ws.close()
  chrome.kill()
  server.kill()
  await sleep(500)
  await rm(PROFILE, { recursive: true, force: true }).catch(() => {})
}

const failed = results.filter((ok) => !ok).length
console.log(`\n${results.length - failed}/${results.length} 通过`)
process.exit(failed === 0 ? 0 : 1)
