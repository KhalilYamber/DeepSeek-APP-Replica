import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  DEFAULT_SAMPLING,
  isValidTopP,
  isValidTemperature,
  normalizeSampling,
  samplingApplies,
  samplingRequestFields,
} from '../src/services/sampling.ts'
import type { SamplingMode } from '../src/services/sampling.ts'

/**
 * 采样参数的边界与不变量。固定种子，每条属性 300 组随机输入，失败能原样重放。
 *
 * 钉住四件事：
 * 1. 合法区间是 0–2 与 (0,1]，字符串、NaN、Infinity 一律不认；
 * 2. 归一化逐字段独立回落，坏字段不牵连好字段，输出只留三个字段；
 * 3. 发送时最多带一个参数，非法值宁可不发；
 * 4. 只有 pro + 关闭思考 + 非扩展模式才让采样参数生效。
 */

const CASES = 300

/** 固定种子的伪随机：同一批输入每次重放，失败可复现 */
const makeRandom = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0
  return seed / 0x1_0000_0000
}

const pick = <T>(random: () => number, list: readonly T[]): T =>
  list[Math.floor(random() * list.length)]

const MODES: readonly SamplingMode[] = ['default', 'temperature', 'topP']
const MODELS = [
  'deepseek-v4-pro',
  'deepseek-flash',
  'ghost-model',
  '',
  'DeepSeek-V4-Pro',
  'deepseek-v4-pro ',
]

/** 真实输入来自 localStorage，类型未经校验；这里按 unknown 送到函数口上 */
const NASTY: readonly unknown[] = [
  NaN,
  Infinity,
  -Infinity,
  '0.5',
  '1',
  '',
  null,
  undefined,
  true,
  {},
  [],
  -1,
  0,
  2.01,
]

/** 一半取落在区间内的真值、一半取垃圾，好让合法与非法两侧都被走到 */
const anySamplingValue = (random: () => number): unknown =>
  random() < 0.5 ? Math.round((random() * 6 - 3) * 1000) / 1000 : pick(random, NASTY)

test('边界：温度闭区间 0–2，Top P 开区间 (0,1]', () => {
  for (const value of [0, 0.3, 1, 1.7, 2, Number.MIN_VALUE]) {
    assert.equal(isValidTemperature(value), true, `温度 ${value} 应合法`)
  }
  for (const value of [-0.01, 2.01, -1, 3, NaN, Infinity, -Infinity]) {
    assert.equal(isValidTemperature(value), false, `温度 ${value} 应非法`)
  }
  for (const value of [1, 0.5, 0.001, Number.MIN_VALUE]) {
    assert.equal(isValidTopP(value), true, `Top P ${value} 应合法`)
  }
  for (const value of [0, -0.01, 1.01, 2, NaN, Infinity, -Infinity]) {
    assert.equal(isValidTopP(value), false, `Top P ${value} 应非法`)
  }
})

test('边界：只认有限 number，字符串与布尔一律不认', () => {
  for (const value of ['1', '0.5', '', true, false, null, undefined, {}, [], () => 1]) {
    assert.equal(isValidTemperature(value), false, `温度收到 ${typeof value}`)
    assert.equal(isValidTopP(value), false, `Top P 收到 ${typeof value}`)
  }
})

test('属性：任意有限数的温度合法当且仅当落在 0–2', () => {
  const random = makeRandom(20261212)
  for (let index = 0; index < CASES; index += 1) {
    const value = Math.round((random() * 6 - 3) * 1000) / 1000
    assert.equal(isValidTemperature(value), value >= 0 && value <= 2, `温度 ${value}`)
  }
  assert.equal(isValidTemperature(0), true)
  assert.equal(isValidTemperature(2), true)
  assert.equal(isValidTemperature(-0.01), false)
  assert.equal(isValidTemperature(2.01), false)
})

test('属性：任意有限数的 Top P 合法当且仅当落在 (0,1]', () => {
  const random = makeRandom(20261213)
  for (let index = 0; index < CASES; index += 1) {
    const value = Math.round((random() * 2.4 - 0.2) * 1000) / 1000
    assert.equal(isValidTopP(value), value > 0 && value <= 1, `Top P ${value}`)
  }
  assert.equal(isValidTopP(1), true)
  assert.equal(isValidTopP(0), false)
  assert.equal(isValidTopP(1.01), false)
})

test('samplingRequestFields：默认模式与非法值都发空对象', () => {
  assert.deepEqual(samplingRequestFields('default', 0.5, 0.5), {})
  assert.deepEqual(samplingRequestFields('default', NaN, NaN), {})
  assert.deepEqual(samplingRequestFields('temperature', 2.01, 0.5), {})
  assert.deepEqual(samplingRequestFields('temperature', NaN, 0.5), {})
  assert.deepEqual(samplingRequestFields('topP', 0.5, 0), {})
  assert.deepEqual(samplingRequestFields('topP', 0.5, 1.01), {})
  assert.deepEqual(samplingRequestFields('temperature', 0, 0.5), { temperature: 0 })
  assert.deepEqual(samplingRequestFields('temperature', 2, 0.5), { temperature: 2 })
  assert.deepEqual(samplingRequestFields('topP', 0.5, 1), { top_p: 1 })
})

test('属性：请求里最多带一个采样参数，且与模式一致、值一定合法', () => {
  const random = makeRandom(20261214)
  for (let index = 0; index < CASES; index += 1) {
    const mode = pick(random, MODES)
    const temperature = anySamplingValue(random) as number
    const topP = anySamplingValue(random) as number
    const fields = samplingRequestFields(mode, temperature, topP)
    const keys = Object.keys(fields)

    assert.ok(keys.length <= 1, `同时带了 ${keys.join('+')}`)
    if (keys[0] === 'temperature') {
      assert.equal(mode, 'temperature', '只有温度模式才带 temperature')
      assert.equal(fields.temperature, temperature, '值必须原样透传，不夹不 rounding')
      assert.equal(isValidTemperature(temperature), true, '非法值不该发出去')
    } else if (keys[0] === 'top_p') {
      assert.equal(mode, 'topP', '只有 Top P 模式才带 top_p')
      assert.equal(fields.top_p, topP, '值必须原样透传，不夹不 rounding')
      assert.equal(isValidTopP(topP), true, '非法值不该发出去')
    } else {
      assert.deepEqual(fields, {}, `模式 ${mode} / 温度 ${String(temperature)} / Top P ${String(topP)}`)
    }
  }
})

test('samplingApplies：只有 pro + 关闭思考 + 非扩展模式才生效', () => {
  assert.equal(samplingApplies('deepseek-v4-pro', false, false), true)
  assert.equal(samplingApplies('deepseek-v4-pro', true, false), false)
  assert.equal(samplingApplies('deepseek-v4-pro', false, true), false)
  assert.equal(samplingApplies('deepseek-v4-pro', true, true), false)
  assert.equal(samplingApplies('deepseek-flash', false, false), false)
  assert.equal(samplingApplies('deepseek-flash', true, true), false)
  assert.equal(samplingApplies('ghost-model', false, false), false)
  assert.equal(samplingApplies('', false, false), false)
  assert.equal(samplingApplies('DeepSeek-V4-Pro', false, false), false)
})

test('属性：采样的生效条件恰是三个条件同时成立', () => {
  const random = makeRandom(20261215)
  for (let index = 0; index < CASES; index += 1) {
    const model = pick(random, MODELS)
    const thinking = random() < 0.5
    const extendedMode = random() < 0.5
    assert.equal(
      samplingApplies(model, thinking, extendedMode),
      !thinking && !extendedMode && model === 'deepseek-v4-pro',
      `模型 ${JSON.stringify(model)} 思考 ${thinking} 扩展 ${extendedMode}`
    )
  }
})

test('normalizeSampling：坏数据逐字段回默认', () => {
  for (const value of [null, undefined, 'sampling', 42, [], [1, 2, 3], true, () => 1]) {
    assert.deepEqual(normalizeSampling(value), DEFAULT_SAMPLING, `整份坏数据 ${typeof value}`)
  }
  assert.deepEqual(normalizeSampling({}), DEFAULT_SAMPLING, '缺字段全回默认')
  assert.deepEqual(normalizeSampling({ mode: 'top_k', temperature: 0.3, topP: 0.8 }), {
    mode: 'default',
    temperature: 0.3,
    topP: 0.8,
  })
  assert.deepEqual(normalizeSampling({ mode: 'temperature', temperature: 2.5, topP: 0.8 }), {
    mode: 'default',
    temperature: 1,
    topP: 0.8,
  })
  assert.deepEqual(normalizeSampling({ mode: 'topP', temperature: 0, topP: 0 }), {
    mode: 'default',
    temperature: 0,
    topP: 1,
  })
  assert.deepEqual(normalizeSampling({ mode: 'topP', temperature: '0.5', topP: '0.9' }), {
    mode: 'default',
    temperature: 1,
    topP: 1,
  })
  assert.deepEqual(normalizeSampling({ mode: 'temperature', temperature: NaN, topP: Infinity }), {
    mode: 'default',
    temperature: 1,
    topP: 1,
  })
  assert.deepEqual(normalizeSampling({ top_k: 40 }), DEFAULT_SAMPLING, '多余字段不跟着留下')
})

test('normalizeSampling：返回的是新对象，改它不会污染 DEFAULT_SAMPLING', () => {
  const settings = normalizeSampling(null)
  settings.mode = 'temperature'
  settings.temperature = 2
  settings.topP = 0.1
  assert.equal(DEFAULT_SAMPLING.mode, 'default')
  assert.equal(DEFAULT_SAMPLING.temperature, 1)
  assert.equal(DEFAULT_SAMPLING.topP, 1)
})

test('属性：归一化逐字段独立回落，合法字段原样保留、输出只留三个字段', () => {
  const random = makeRandom(20261216)
  for (let index = 0; index < CASES; index += 1) {
    const raw: Record<string, unknown> = {
      mode: random() < 0.5 ? pick(random, MODES) : pick(random, NASTY),
      temperature: anySamplingValue(random),
      topP: anySamplingValue(random),
    }
    if (random() < 0.15) {
      delete raw.temperature
    }
    if (random() < 0.15) {
      delete raw.topP
    }
    if (random() < 0.1) {
      delete raw.mode
    }

    const settings = normalizeSampling(raw)
    const rawMode = MODES.includes(raw.mode as SamplingMode)
      ? (raw.mode as SamplingMode)
      : 'default'
    // 模式指向的那一项本身非法时，模式回落 default；坏存储不能变成一次会发送的请求
    const expectedMode =
      (rawMode === 'temperature' && !isValidTemperature(raw.temperature)) ||
      (rawMode === 'topP' && !isValidTopP(raw.topP))
        ? 'default'
        : rawMode

    assert.equal(settings.mode, expectedMode, `模式 ${String(raw.mode)}`)
    assert.equal(
      settings.temperature,
      isValidTemperature(raw.temperature) ? raw.temperature : 1,
      `温度 ${String(raw.temperature)}`
    )
    assert.equal(settings.topP, isValidTopP(raw.topP) ? raw.topP : 1, `Top P ${String(raw.topP)}`)
    assert.deepEqual(
      Object.keys(settings).sort(),
      ['mode', 'temperature', 'topP'],
      '归一化后只留这三个字段'
    )
  }
})

test('属性：归一化后的设置喂进请求，永远最多带一个合法参数', () => {
  const random = makeRandom(20261217)
  for (let index = 0; index < CASES; index += 1) {
    const settings = {
      mode: pick(random, MODES),
      temperature: anySamplingValue(random) as number,
      topP: anySamplingValue(random) as number,
    }
    const normalized = normalizeSampling(settings)
    const fields = samplingRequestFields(
      normalized.mode,
      normalized.temperature,
      normalized.topP
    )
    const keys = Object.keys(fields)

    assert.ok(keys.length <= 1, `同时带了 ${keys.join('+')}`)
    if (normalized.mode === 'default') {
      assert.deepEqual(fields, {}, '默认模式不带采样参数')
    }
    if (keys[0] === 'temperature') {
      assert.equal(isValidTemperature(normalized.temperature), true)
    }
    if (keys[0] === 'topP') {
      assert.equal(isValidTopP(normalized.topP), true)
    }
  }
})
