/**
 * 属性测试：把这一轮修过的每个 bug 都变成一条「不会悄悄回来」的约束。
 *
 * 三个 bug：
 * 1) 点消息里的图片把整个页面导航到 blob: —— 原生壳里等于卸载 SPA：返回即重载、
 *    回到新会话、正在流式输出的回复也断了；网页版则只剩原始尺寸、不能缩放。
 * 2) APK 里点文档卡片没有可用的打开方式（WebView 不认 a[download]），而且失败是静默的。
 * 3) 看图浮层里按 Tab，焦点跑到遮罩后面（role="dialog" 名不副实）。
 *
 * 前两条是「接线形状」，用源码契约钉；第三条的规则抽成了纯函数（imageViewerKeys.ts），
 * 再加几何与文件名的纯属性，把「夹取限值恒为 0」这类空转断言也钉住。
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

import { viewerKeyAction } from '../src/components/messages/imageViewerKeys.ts'
import { photoFileName } from '../src/services/native/photoName.ts'
import {
  clampScale,
  clampTranslate,
  pinchScale,
  translateLimit,
} from '../src/utils/imageGesture.ts'

const read = (name: string) => readFileSync(new URL('../src/' + name, import.meta.url), 'utf8')
/** 注释里提到历史原因不算违规，只查真实代码 */
const stripComments = (text: string) =>
  text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

/** 固定种子的伪随机：同一条属性每次都撞同一批输入，失败可复现 */
const makeRandom = (seed: number) => () => {
  seed |= 0
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const rng = makeRandom(20261201)
const int = (min: number, max: number) => min + Math.floor(rng() * (max - min + 1))
const pick = <T>(items: readonly T[]) => items[int(0, items.length - 1)]

const CASES = 300

test('属性（bug 1）：消息图片不再是链接，预览层挂在 body 上，返回键先关它', () => {
  const file = stripComments(read('components/messages/MessageFile.tsx'))
  assert.ok(!/<a[\s>]/.test(file), 'MessageFile 又出现了 <a>')
  assert.ok(!/href=\{url\}/.test(file), 'MessageFile 又把图片指到了 href')
  assert.ok(!/target="_blank"/.test(file), 'MessageFile 又用 target="_blank" 开新窗口')
  assert.match(file, /openImage\(\{ url, name: file\.name \}\)/)

  assert.match(stripComments(read('app/App.tsx')), /<ImageViewer \/>/)

  const shell = stripComments(read('app/useNativeShell.ts'))
  assert.match(shell, /useImageViewer\.getState\(\)\.image !== null/)
  assert.match(shell, /closeImage\(\)/)

  // 手势必须走原生监听且 passive:false：React 合成事件的 touchmove 是 passive 的，
  // 里面 preventDefault 无效，页面会跟着手指滚
  const viewer = stripComments(read('components/messages/ImageViewer.tsx'))
  assert.match(viewer, /createPortal\([\s\S]*document\.body/)
  for (const event of ['touchstart', 'touchmove', 'touchend', 'wheel']) {
    assert.match(
      viewer,
      new RegExp("addEventListener\\('" + event + "', \\w+, \\{ passive: false \\}\\)"),
      event + ' 的监听没带 passive:false'
    )
  }
  assert.ok(!/onTouchMove=|onTouchStart=/.test(viewer), 'ImageViewer 又用上了 React 合成触摸事件')
})

test('属性（bug 2）：文档在原生壳里走系统分享，失败必须说出来', () => {
  const file = stripComments(read('components/messages/MessageFile.tsx'))
  const nativeAt = file.indexOf('isNativeApp()')
  const openAt = file.indexOf("window.open(url, '_blank', 'noreferrer')")
  assert.ok(nativeAt >= 0, 'MessageFile 不再判断 isNativeApp')
  assert.ok(openAt > nativeAt, 'window.open 必须留在「非原生」分支里，不能给原生壳用')
  assert.match(file, /saveBlobOnNative\(file\.name, blob\)/)
  assert.match(
    file,
    /catch \{[\s\S]{0,240}showToast\(\{ key: 'fileOpenFailed', type: 'error' \}\)/,
    '分享失败被静默吞掉了'
  )
})

test('属性（bug 3）：浮层只拦 Escape 与 Tab，其余按键一律放过去', () => {
  const keys = ['Escape', 'Tab', 'escape', 'TAB', 't', 'Enter', ' ', 'ArrowDown', 'a', '', '中']
  for (const key of keys) {
    const action = viewerKeyAction(key)
    assert.ok(['close', 'trap-focus', 'ignore'].includes(action), '越界: ' + key + ' → ' + action)
    assert.equal(action === 'close', key === 'Escape', 'Escape 判定错了: ' + key)
    assert.equal(action === 'trap-focus', key === 'Tab', 'Tab 判定错了: ' + key)
  }
  // 随机串：既不拦、也不崩
  for (let i = 0; i < CASES; i++) {
    const key =
      String.fromCharCode(int(32, 0x2e80)) + (rng() < 0.5 ? '' : String.fromCharCode(int(32, 0x7f)))
    if (key === 'Escape' || key === 'Tab') {
      continue
    }
    assert.equal(viewerKeyAction(key), 'ignore', '拦了不该拦的键: ' + JSON.stringify(key))
  }
  // 组件必须真的用了这条规则，否则纯函数测得再好也没接上
  const viewer = stripComments(read('components/messages/ImageViewer.tsx'))
  assert.match(viewer, /viewerKeyAction\(event\.key\)/)
  assert.match(viewer, /action === 'trap-focus'/)
})

test('属性：放大到超过视口后，可平移量必须为正（夹取断言不许空转）', () => {
  for (let i = 0; i < CASES; i++) {
    const view = { width: int(120, 2000), height: int(120, 2000) }
    // 一半的用例让图片在某一边比视口大，一半让它更大
    const image = { width: view.width + int(0, 3000), height: view.height + int(0, 3000) }
    const scale = 1 + rng() * 3
    const limit = translateLimit(scale, view, image)
    if (image.width * clampScale(scale) > view.width) {
      assert.ok(limit.x > 0, '图比视口宽却给不出平移量: ' + JSON.stringify({ view, image, scale }))
    } else {
      assert.equal(limit.x, 0, '图不比视口宽却允许平移')
    }
    if (image.height * clampScale(scale) > view.height) {
      assert.ok(limit.y > 0, '图比视口高却给不出平移量')
    }
    const wider = translateLimit(Math.min(4, clampScale(scale) + 0.5), view, image)
    assert.ok(limit.x <= wider.x + 1e-9, '放大后平移范围反而变小了')
  }
})

test('属性：捏合往返一致（没碰到上下限时，捏回原距离就回到原倍数）', () => {
  for (let i = 0; i < CASES; i++) {
    const start = 1 + rng() * 2
    const near = 20 + rng() * 300
    const far = 20 + rng() * 300
    const zoomed = pinchScale(start, near, far)
    // 碰到上下限时信息已经丢了，往返不闭合是正常的——那两种情况单独断言「夹住了」
    if (start * (far / near) > 4) {
      assert.equal(zoomed, 4, '超过上限没夹住')
      continue
    }
    if (start * (far / near) < 1) {
      assert.equal(zoomed, 1, '缩到下限以下没夹住')
      continue
    }
    const back = pinchScale(zoomed, far, near)
    assert.ok(Math.abs(back - start) < 1e-9, '往返不闭合: ' + start + ' → ' + zoomed + ' → ' + back)
  }
})

test('属性：clampTranslate 幂等、对称、且永远不越界', () => {
  for (let i = 0; i < CASES; i++) {
    const limit = { x: int(0, 800), y: int(0, 800) }
    const offset = { x: int(-2000, 2000), y: int(-2000, 2000) }
    const once = clampTranslate(offset, limit)
    const twice = clampTranslate(once, limit)
    assert.deepEqual(twice, once, '夹取不幂等')
    assert.ok(Math.abs(once.x) <= limit.x && Math.abs(once.y) <= limit.y, '越界了')
    const mirrored = clampTranslate({ x: -offset.x, y: -offset.y }, limit)
    assert.equal(mirrored.x, -once.x)
    assert.equal(mirrored.y, -once.y)
  }
})

test('属性：相册文件名永远是 photo-<正整数>.<小写扩展名>', () => {
  for (let i = 0; i < CASES; i++) {
    const format = pick(['jpeg', 'JPEG', 'jpg', 'png', 'PNG', 'webp', '', 'heic', '  gif '])
    const name = photoFileName(int(-5, 500), format)
    assert.match(name, /^photo-[1-9]\d*\.[a-z]+$/, '形状不对: ' + name)
  }
  assert.equal(photoFileName(Number.NaN, 'png'), 'photo-1.png')
  assert.equal(photoFileName(0, 'png'), 'photo-1.png')
})
