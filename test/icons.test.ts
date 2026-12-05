import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const RES = 'android/app/src/main/res'

/** 只读 PNG 的 IHDR：宽、高、颜色类型（6 = RGBA） */
const png = (path: string) => {
  const buf = readFileSync(path)
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `${path} 不是 PNG`)
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
    colorType: buf[25],
  }
}

const LEGACY = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 }
const FOREGROUND = { mdpi: 108, hdpi: 162, xhdpi: 216, xxhdpi: 324, xxxhdpi: 432 }
const SPLASH: Record<string, [number, number]> = {
  drawable: [480, 320],
  'drawable-land-mdpi': [480, 320],
  'drawable-land-hdpi': [800, 480],
  'drawable-land-xhdpi': [1280, 720],
  'drawable-land-xxhdpi': [1600, 960],
  'drawable-land-xxxhdpi': [1920, 1280],
  'drawable-port-mdpi': [320, 480],
  'drawable-port-hdpi': [480, 800],
  'drawable-port-xhdpi': [720, 1280],
  'drawable-port-xxhdpi': [960, 1600],
  'drawable-port-xxxhdpi': [1280, 1920],
}

test('图标：五档方形与圆形图标尺寸成对', () => {
  for (const [name, size] of Object.entries(LEGACY)) {
    for (const file of ['ic_launcher.png', 'ic_launcher_round.png']) {
      const image = png(`${RES}/mipmap-${name}/${file}`)
      assert.deepEqual([image.width, image.height], [size, size], `${name}/${file}`)
    }
  }
})

test('图标：自适应前景五档且必须带透明通道', () => {
  for (const [name, size] of Object.entries(FOREGROUND)) {
    const image = png(`${RES}/mipmap-${name}/ic_launcher_foreground.png`)
    assert.deepEqual([image.width, image.height], [size, size], `${name} 前景尺寸`)
    assert.equal(image.colorType, 6, `${name} 前景必须带 alpha`)
  }
})

test('图标：自适应背景使用白鲸主色，并引用前景资源', () => {
  const color = readFileSync(`${RES}/values/ic_launcher_background.xml`, 'utf8')
  assert.match(color, /#2F85FC/i)
  for (const file of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
    const xml = readFileSync(`${RES}/mipmap-anydpi-v26/${file}`, 'utf8')
    assert.match(xml, /@color\/ic_launcher_background/)
    assert.match(xml, /@mipmap\/ic_launcher_foreground/)
  }
})

test('启动屏：11 张尺寸与目录一一对应', () => {
  for (const [folder, [width, height]] of Object.entries(SPLASH)) {
    const image = png(`${RES}/${folder}/splash.png`)
    assert.deepEqual([image.width, image.height], [width, height], folder)
  }
})
