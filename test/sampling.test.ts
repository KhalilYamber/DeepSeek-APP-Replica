import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  DEFAULT_SAMPLING,
  isValidTopP,
  isValidTemperature,
  migrateLegacySampling,
  normalizeSampling,
  resolveSampling,
  samplingApplies,
  samplingBothCustom,
  samplingRequestFields,
} from '../src/services/sampling.ts'
import type { SamplingSettings } from '../src/services/sampling.ts'

/**
 * 采样参数的边界与不变量。固定种子，每条属性 300 组随机输入，失败能原样重放。
 *
 * 温度与 Top P 是两项彼此独立的设置：null 表示服务端默认（请求里不发该字段），数字表示自定义。
 * 钉住这几件事：
 * 1. 温度合法区间是闭区间 [0,2]，Top P 是 (0,1]；字符串、NaN、Infinity 一律不认；
 * 2. 归一化逐项独立，坏掉一项不清掉另一项，整份坏数据才两项一起回默认；
 * 3. 旧键只有一个 mode，迁移时只能启用它指向的那一项，另一个数字即便合法也不启用；
 * 4. 会话覆盖里 undefined 是跟随默认、null 是覆盖成服务端默认，两者不能混；
 * 5. 请求字段两项都自定义就同时发 temperature 与 top_p，键名只可能是这两个。
 */

const CASES = 300

/** 固定种子的伪随机：同一批输入每次重放，失败可复现 */
const makeRandom = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 0x1_0000_0000
}

const pick = <T>(random: () => number, list: readonly T[]): T =>
  list[Math.floor(random() * list.length)]

/** -0 在 Object.is 下不等于 0，压成正零，免得属性测试被符号绊住 */
const toPositiveZero = (value: number): number => (value === 0 ? 0 : value)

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
  false,
  {},
  [],
]

/** 恒合法的温度：0–2 闭区间内的随机数 */
const anyValidTemperature = (random: () => number): number =>
  toPositiveZero(Math.round(random() * 200) / 100)

/** 恒合法的 Top P：区间不含 0，随机数从 0.01 起步 */
const anyValidTopP = (random: () => number): number => Math.round(random() * 99 + 1) / 100

/** 一项合法、一项可能是 null，用于请求字段与合并这类只吃合法设置的口子 */
const anyTemperature = (random: () => number): number | null =>
  random() < 0.5 ? null : anyValidTemperature(random)

const anyTopP = (random: () => number): number | null =>
  random() < 0.5 ? null : anyValidTopP(random)

/** 一半取合法值、一半取垃圾，好让合法与非法两侧分支都被走到 */
const anyRawValue = (random: () => number): unknown =>
  random() < 0.5
    ? toPositiveZero(Math.round((random() * 6 - 3) * 1000) / 1000)
    : pick(random, NASTY)

const LEGACY_MODES: readonly unknown[] = ['default', 'temperature', 'topP', 'top_k', '', null]

test('边界：温度的合法区间是闭区间 0–2', () => {
  for (const value of [0, 0.3, 1, 1.7, 2, Number.MIN_VALUE]) {
    assert.equal(isValidTemperature(value), true, `温度 ${value} 应合法`)
  }
  for (const value of [-0.01, 2.01, -1, 3, NaN, Infinity, -Infinity]) {
    assert.equal(isValidTemperature(value), false, `温度 ${value} 应非法`)
  }
  for (const value of ['0.5', '1', '', true, false, null, undefined, {}, []]) {
    assert.equal(isValidTemperature(value), false, `温度不该认 ${String(value)}`)
  }
})

test('边界：Top P 的合法区间是 (0,1]，1 合法而 0 非法', () => {
  for (const value of [1, 0.5, 0.001, Number.MIN_VALUE]) {
    assert.equal(isValidTopP(value), true, `Top P ${value} 应合法`)
  }
  for (const value of [0, -0.01, 1.01, 2, NaN, Infinity, -Infinity]) {
    assert.equal(isValidTopP(value), false, `Top P ${value} 应非法`)
  }
  for (const value of ['1', '0.9', '', true, false, null, undefined, {}, []]) {
    assert.equal(isValidTopP(value), false, `Top P 不该认 ${String(value)}`)
  }
})

test('normalizeSampling：温度坏掉不清掉合法的 Top P', () => {
  assert.deepEqual(normalizeSampling({ temperature: 2.01, topP: 0.8 }), {
    temperature: null,
    topP: 0.8,
  })
  assert.deepEqual(normalizeSampling({ temperature: NaN, topP: 1 }), {
    temperature: null,
    topP: 1,
  })
  assert.deepEqual(normalizeSampling({ temperature: '0.5', topP: 0.9 }), {
    temperature: null,
    topP: 0.9,
  })
  assert.deepEqual(normalizeSampling({ temperature: Infinity, topP: 0.001 }), {
    temperature: null,
    topP: 0.001,
  })
})

test('normalizeSampling：Top P 坏掉不清掉合法的温度', () => {
  assert.deepEqual(normalizeSampling({ temperature: 0.3, topP: 0 }), {
    temperature: 0.3,
    topP: null,
  })
  assert.deepEqual(normalizeSampling({ temperature: 0, topP: 1.01 }), {
    temperature: 0,
    topP: null,
  })
  assert.deepEqual(normalizeSampling({ temperature: 2, topP: NaN }), {
    temperature: 2,
    topP: null,
  })
  assert.deepEqual(normalizeSampling({ temperature: 1.7, topP: '0.8' }), {
    temperature: 1.7,
    topP: null,
  })
})

test('normalizeSampling：整份坏数据才两项回默认，且返回新对象', () => {
  for (const value of [null, undefined, 'sampling', 42, [], [1, 2, 3], true, () => 1]) {
    assert.deepEqual(normalizeSampling(value), DEFAULT_SAMPLING, `整份坏数据 ${typeof value}`)
  }
  assert.deepEqual(normalizeSampling({}), DEFAULT_SAMPLING, '缺字段两项都回默认')

  const settings = normalizeSampling(null)
  settings.temperature = 2
  settings.topP = 0.1
  assert.equal(DEFAULT_SAMPLING.temperature, null, '改动返回值不得污染默认值')
  assert.equal(DEFAULT_SAMPLING.topP, null, '改动返回值不得污染默认值')
})

test('normalizeSampling：旧 mode 与多余键不跟着留下', () => {
  assert.deepEqual(
    normalizeSampling({ mode: 'temperature', temperature: 0.3, topP: 0.8, top_k: 40 }),
    { temperature: 0.3, topP: 0.8 },
    '归一化只认两项，旧键与未知键都丢掉'
  )
  assert.deepEqual(Object.keys(normalizeSampling({ top_k: 40 })).sort(), ['temperature', 'topP'])
})

test('migrateLegacySampling：temperature 模式只启用温度', () => {
  assert.deepEqual(migrateLegacySampling({ mode: 'temperature', temperature: 0.3, topP: 0.8 }), {
    temperature: 0.3,
    topP: null,
  })
  assert.deepEqual(migrateLegacySampling({ mode: 'temperature', temperature: 0, topP: 1 }), {
    temperature: 0,
    topP: null,
  })
  assert.deepEqual(migrateLegacySampling({ mode: 'temperature', topP: 0.8 }), {
    temperature: null,
    topP: null,
  })
})

test('migrateLegacySampling：topP 模式只启用 Top P', () => {
  assert.deepEqual(migrateLegacySampling({ mode: 'topP', temperature: 0.5, topP: 0.9 }), {
    temperature: null,
    topP: 0.9,
  })
  assert.deepEqual(migrateLegacySampling({ mode: 'topP', temperature: 2, topP: 1 }), {
    temperature: null,
    topP: 1,
  })
  assert.deepEqual(migrateLegacySampling({ mode: 'topP', temperature: 0.5, topP: 0 }), {
    temperature: null,
    topP: null,
  })
})

test('migrateLegacySampling：default 模式与坏数据两项都不启用', () => {
  assert.deepEqual(
    migrateLegacySampling({ mode: 'default', temperature: 0.3, topP: 0.8 }),
    DEFAULT_SAMPLING,
    'default 模式两个数字都合法也不启用'
  )
  assert.deepEqual(
    migrateLegacySampling({ mode: 'top_k', temperature: 0.3, topP: 0.8 }),
    DEFAULT_SAMPLING
  )
  assert.deepEqual(
    migrateLegacySampling({ temperature: 0.3, topP: 0.8 }),
    DEFAULT_SAMPLING,
    '没有 mode 就无法判断当时启用的是哪一项'
  )
  assert.deepEqual(
    migrateLegacySampling({ mode: 'temperature', temperature: 2.01 }),
    DEFAULT_SAMPLING,
    '模式认得但数值越界，也不启用'
  )
  for (const value of [null, undefined, 'temperature', 42, [], [1], true]) {
    assert.deepEqual(migrateLegacySampling(value), DEFAULT_SAMPLING, `整份坏数据 ${typeof value}`)
  }
})

test('resolveSampling：undefined 跟随默认，null 覆盖成服务端默认，数字直接覆盖', () => {
  const defaults: SamplingSettings = { temperature: 0.7, topP: 0.9 }

  assert.deepEqual(resolveSampling(undefined, defaults), defaults, '整份没给就全跟随默认')
  assert.deepEqual(resolveSampling({}, defaults), defaults, '空对象两项都跟随默认')
  assert.deepEqual(resolveSampling({ temperature: undefined, topP: undefined }, defaults), defaults)
  assert.deepEqual(resolveSampling({ temperature: null, topP: undefined }, defaults), {
    temperature: null,
    topP: 0.9,
  })
  assert.deepEqual(resolveSampling({ temperature: undefined, topP: null }, defaults), {
    temperature: 0.7,
    topP: null,
  })
  assert.deepEqual(resolveSampling({ temperature: null, topP: null }, defaults), {
    temperature: null,
    topP: null,
  })
  assert.deepEqual(
    resolveSampling({ temperature: 0, topP: 1 }, defaults),
    { temperature: 0, topP: 1 },
    '0 是合法值，不能被当成缺席'
  )
})

test('resolveSampling：混合场景里每一项各自决定跟随还是覆盖', () => {
  const cases: Array<{
    name: string
    session: Partial<SamplingSettings> | undefined
    defaults: SamplingSettings
    expected: SamplingSettings
  }> = [
    {
      name: '默认全空时只覆盖温度',
      session: { temperature: 0.5 },
      defaults: { temperature: null, topP: null },
      expected: { temperature: 0.5, topP: null },
    },
    {
      name: '默认全空时只覆盖 Top P',
      session: { topP: 0.4 },
      defaults: { temperature: null, topP: null },
      expected: { temperature: null, topP: 0.4 },
    },
    {
      name: '默认有温度时用 null 把它退回服务端默认，Top P 跟随默认',
      session: { temperature: null },
      defaults: { temperature: 0.7, topP: null },
      expected: { temperature: null, topP: null },
    },
    {
      name: '默认有 Top P 时用 null 把它退回服务端默认，温度跟随默认',
      session: { topP: null },
      defaults: { temperature: null, topP: 0.9 },
      expected: { temperature: null, topP: null },
    },
    {
      name: '只覆盖温度，Top P 保留默认',
      session: { temperature: 1.9 },
      defaults: { temperature: 0.2, topP: 0.8 },
      expected: { temperature: 1.9, topP: 0.8 },
    },
    {
      name: '只覆盖 Top P，温度保留默认',
      session: { topP: 0.05 },
      defaults: { temperature: 0.2, topP: 0.8 },
      expected: { temperature: 0.2, topP: 0.05 },
    },
    {
      name: '两项都覆盖到边界值',
      session: { temperature: 0, topP: 0.001 },
      defaults: { temperature: 2, topP: 1 },
      expected: { temperature: 0, topP: 0.001 },
    },
  ]

  for (const item of cases) {
    assert.deepEqual(resolveSampling(item.session, item.defaults), item.expected, item.name)
  }
})

test('samplingRequestFields：两项都自定义时同时发 temperature 与 top_p', () => {
  assert.deepEqual(samplingRequestFields({ temperature: 0.3, topP: 0.8 }), {
    temperature: 0.3,
    top_p: 0.8,
  })
  assert.deepEqual(Object.keys(samplingRequestFields({ temperature: 2, topP: 1 })).sort(), [
    'temperature',
    'top_p',
  ])
})

test('samplingRequestFields：只自定义一项时只发那一项', () => {
  assert.deepEqual(samplingRequestFields({ temperature: 0.3, topP: null }), {
    temperature: 0.3,
  })
  assert.deepEqual(samplingRequestFields({ temperature: null, topP: 0.8 }), { top_p: 0.8 })
  assert.deepEqual(
    Object.keys(samplingRequestFields({ temperature: 0, topP: null })),
    ['temperature'],
    '0 是合法温度，不能被当成没设'
  )
  assert.deepEqual(Object.keys(samplingRequestFields({ temperature: null, topP: 1 })), ['top_p'])
})

test('samplingRequestFields：两项都是服务端默认时一个字段都不带', () => {
  assert.deepEqual(samplingRequestFields({ temperature: null, topP: null }), {})
  assert.deepEqual(samplingRequestFields(DEFAULT_SAMPLING), {})
  assert.deepEqual(Object.keys(samplingRequestFields(DEFAULT_SAMPLING)), [])
})

test('samplingRequestFields：值原样透传，键名是 top_p 不是 topP', () => {
  const fields = samplingRequestFields({ temperature: 2, topP: Number.MIN_VALUE })
  assert.equal(fields.temperature, 2, '温度不夹不改')
  assert.equal(fields.top_p, Number.MIN_VALUE, 'Top P 不夹不改')
  assert.equal('topP' in fields, false, '请求字段里不该出现驼峰 topP')
  assert.deepEqual(Object.keys(fields).sort(), ['temperature', 'top_p'])
})

test('samplingBothCustom：只在两项都不是 null 时为真', () => {
  assert.equal(samplingBothCustom({ temperature: 0.3, topP: 0.8 }), true)
  assert.equal(samplingBothCustom({ temperature: 0, topP: 1 }), true, '0 与 1 都算自定义')
  assert.equal(samplingBothCustom({ temperature: 0.3, topP: null }), false)
  assert.equal(samplingBothCustom({ temperature: null, topP: 0.8 }), false)
  assert.equal(samplingBothCustom(DEFAULT_SAMPLING), false)
})

test('samplingApplies：pro 且关闭思考且非扩展模式才生效', () => {
  assert.equal(samplingApplies('deepseek-v4-pro', false, false), true)
  assert.equal(samplingApplies('deepseek-v4-pro', true, false), false, '开着思考采样由服务端掌握')
  assert.equal(samplingApplies('deepseek-v4-pro', false, true), false, '扩展模式没有落点')
  assert.equal(samplingApplies('deepseek-v4-pro', true, true), false)
})

test('samplingApplies：其余模型与非规范写法一律不生效', () => {
  for (const model of [
    'deepseek-flash',
    'ghost-model',
    '',
    'DeepSeek-V4-Pro',
    ' deepseek-v4-pro',
    'deepseek-v4-pro ',
  ]) {
    assert.equal(samplingApplies(model, false, false), false, `模型 ${JSON.stringify(model)}`)
  }
})

test('属性：任意两项输入，请求字段只含合法值且键名只可能是 temperature 与 top_p', () => {
  const random = makeRandom(20261212)
  for (let index = 0; index < CASES; index += 1) {
    const temperature = anyTemperature(random)
    const topP = anyTopP(random)
    const fields = samplingRequestFields({ temperature, topP })
    const keys = Object.keys(fields).sort()

    for (const key of keys) {
      assert.ok(key === 'temperature' || key === 'top_p', `键名 ${key} 不对`)
    }
    assert.equal('topP' in fields, false, '不得出现驼峰字段 topP')

    if (temperature !== null) {
      assert.equal(isValidTemperature(fields.temperature), true, `温度 ${temperature} 本该合法`)
      assert.equal(fields.temperature, temperature, '温度必须原样透传')
    } else {
      assert.equal('temperature' in fields, false, '默认温度不该出现在请求里')
    }
    if (topP !== null) {
      assert.equal(isValidTopP(fields.top_p), true, `Top P ${topP} 本该合法`)
      assert.equal(fields.top_p, topP, 'Top P 必须原样透传')
    } else {
      assert.equal('top_p' in fields, false, '默认 Top P 不该出现在请求里')
    }

    // 两项都自定义就必须同时出现，只有一项就只出现一项
    assert.equal(keys.length, Number(temperature !== null) + Number(topP !== null))
  }
})

test('属性：两项都自定义时请求里必同时出现 temperature 与 top_p', () => {
  const random = makeRandom(20261218)
  for (let index = 0; index < CASES; index += 1) {
    const settings = { temperature: anyValidTemperature(random), topP: anyValidTopP(random) }
    assert.equal(samplingBothCustom(settings), true)
    const fields = samplingRequestFields(settings)
    assert.deepEqual(Object.keys(fields).sort(), ['temperature', 'top_p'])
    assert.equal(fields.temperature, settings.temperature)
    assert.equal(fields.top_p, settings.topP)
  }
})

test('属性：归一化输出恒只有两个键，每项要么 null 要么合法', () => {
  const random = makeRandom(20261213)
  for (let index = 0; index < CASES; index += 1) {
    const raw: Record<string, unknown> = {
      temperature: anyRawValue(random),
      topP: anyRawValue(random),
    }
    if (random() < 0.2) {
      delete raw.temperature
    }
    if (random() < 0.2) {
      delete raw.topP
    }
    if (random() < 0.3) {
      raw.mode = pick(random, LEGACY_MODES)
    }
    if (random() < 0.2) {
      raw.top_k = 40
    }

    const settings = normalizeSampling(raw)
    const expected = {
      temperature: isValidTemperature(raw.temperature) ? raw.temperature : null,
      topP: isValidTopP(raw.topP) ? raw.topP : null,
    }

    assert.deepEqual(Object.keys(settings).sort(), ['temperature', 'topP'], '只留两个键')
    assert.ok(settings.temperature === null || isValidTemperature(settings.temperature))
    assert.ok(settings.topP === null || isValidTopP(settings.topP))
    assert.deepEqual(settings, expected, `原始数据 ${JSON.stringify(raw)}`)
  }
})

test('属性：归一化逐项独立，另一项合法与否都不改变这一项', () => {
  const random = makeRandom(20261214)
  for (let index = 0; index < CASES; index += 1) {
    const rawTemperature = anyRawValue(random)
    const rawTopP = anyRawValue(random)

    const brokenPartner = normalizeSampling({ temperature: rawTemperature, topP: NaN })
    const goodPartner = normalizeSampling({
      temperature: rawTemperature,
      topP: anyValidTopP(random),
    })
    assert.equal(brokenPartner.temperature, goodPartner.temperature, 'Top P 好坏不得改变温度这一项')

    const brokenTemperature = normalizeSampling({ temperature: 'nope', topP: rawTopP })
    const goodTemperature = normalizeSampling({
      temperature: anyValidTemperature(random),
      topP: rawTopP,
    })
    assert.equal(brokenTemperature.topP, goodTemperature.topP, '温度好坏不得改变 Top P 这一项')
  }
})

test('属性：旧键迁移最多启用一项，且由 mode 决定是哪一项', () => {
  const random = makeRandom(20261215)
  for (let index = 0; index < CASES; index += 1) {
    const mode = pick(random, LEGACY_MODES)
    const raw = {
      mode,
      temperature: anyRawValue(random),
      topP: anyRawValue(random),
    }
    const settings = migrateLegacySampling(raw)
    const enabled = Number(settings.temperature !== null) + Number(settings.topP !== null)

    assert.ok(enabled <= 1, `同时启用了两项：${JSON.stringify(settings)}`)
    if (mode === 'temperature') {
      assert.equal(settings.topP, null, 'temperature 模式不得启用 Top P')
      assert.equal(
        settings.temperature,
        isValidTemperature(raw.temperature) ? raw.temperature : null,
        '温度合法则原样启用，越界则回 null'
      )
    } else if (mode === 'topP') {
      assert.equal(settings.temperature, null, 'topP 模式不得启用温度')
      assert.equal(
        settings.topP,
        isValidTopP(raw.topP) ? raw.topP : null,
        'Top P 合法则原样启用，越界则回 null'
      )
    } else {
      assert.deepEqual(settings, DEFAULT_SAMPLING, `mode ${String(mode)} 一项都不该启用`)
    }
  }
})

test('属性：resolveSampling 只把 undefined 当跟随，null 与数字都算覆盖', () => {
  const random = makeRandom(20261216)
  for (let index = 0; index < CASES; index += 1) {
    const defaults: SamplingSettings = {
      temperature: anyTemperature(random),
      topP: anyTopP(random),
    }
    const session: Partial<SamplingSettings> = {}
    if (random() < 0.6) {
      session.temperature = random() < 0.5 ? null : anyTemperature(random)
    }
    if (random() < 0.6) {
      session.topP = random() < 0.5 ? null : anyTopP(random)
    }

    const override = random() < 0.1 ? undefined : session
    const resolved = resolveSampling(override, defaults)
    assert.deepEqual(Object.keys(resolved).sort(), ['temperature', 'topP'], '结果只含两项')

    if (override === undefined) {
      assert.deepEqual(resolved, defaults, '整份没给就整份跟随默认')
      continue
    }

    const expected = {
      temperature: session.temperature !== undefined ? session.temperature : defaults.temperature,
      topP: session.topP !== undefined ? session.topP : defaults.topP,
    }
    assert.deepEqual(resolved, expected)

    // null 是覆盖而不是缺席：默认值非 null 时不得把它顶掉
    if (session.temperature === null) {
      assert.equal(resolved.temperature, null, 'null 温度不能被默认值顶掉')
    }
    if (session.topP === null) {
      assert.equal(resolved.topP, null, 'null Top P 不能被默认值顶掉')
    }
  }
})

test('属性：非法原始数据经归一化后，请求字段里只可能出现合法值', () => {
  const random = makeRandom(20261217)
  for (let index = 0; index < CASES; index += 1) {
    const normalized = normalizeSampling({
      mode: pick(random, LEGACY_MODES),
      temperature: anyRawValue(random),
      topP: anyRawValue(random),
    })
    const fields = samplingRequestFields(normalized)

    for (const key of Object.keys(fields)) {
      assert.ok(key === 'temperature' || key === 'top_p', `键名 ${key} 不对`)
    }
    if ('temperature' in fields) {
      assert.equal(
        isValidTemperature(fields.temperature),
        true,
        `温度 ${String(fields.temperature)} 不该上线`
      )
    }
    if ('top_p' in fields) {
      assert.equal(isValidTopP(fields.top_p), true, `Top P ${String(fields.top_p)} 不该上线`)
    }
  }
})
