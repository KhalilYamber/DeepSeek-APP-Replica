import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  acceptsImages,
  clampEffort,
  effortChipActive,
  effectivePrefs,
  extendedRequestFields,
  migrateEffort,
  normalizeLevel,
  parseModelsResponse,
  pickEffortLevels,
  resolveEffortOnModelSwitch,
  supportsExtendedMode,
} from '../src/services/models/parse.ts'

test('扩展模式：只有已知 flash 带工具、审核和自动标题，pro 与未知模型均为普通请求', () => {
  for (const model of ['deepseek-v4-pro', 'other-model', '', 'flash', 'deepseek-flash-v2']) {
    for (const search of [false, true]) {
      assert.equal(supportsExtendedMode(model), false)
      assert.deepEqual(extendedRequestFields(model, search, true), {})
    }
  }
  assert.deepEqual(extendedRequestFields('deepseek-flash', false, false), {
    tools: [{ type: 'deepseek_read_url', name: 'deepseek_read_url' }],
    safety_check: { level: 'high' },
  })
  assert.deepEqual(extendedRequestFields('deepseek-flash', true, true), {
    tools: [
      { type: 'deepseek_read_url', name: 'deepseek_read_url' },
      { type: 'deepseek_web_search', name: 'deepseek_web_search' },
    ],
    safety_check: { level: 'high' },
    title: { enabled: true },
  })
})

test('normalizeLevel：关闭类写法统一归到 off', () => {
  // 漏一种写法，用户存过的旧档位就会被当成「认不出」，界面上直接掉回默认档
  assert.equal(normalizeLevel('none'), 'off')
  assert.equal(normalizeLevel('no_think'), 'off')
  assert.equal(normalizeLevel('no-think'), 'off')
  assert.equal(normalizeLevel('off'), 'off')
  assert.equal(normalizeLevel('disabled'), 'off')
  // 接口给大小写混写时也得认，否则 OFf 这种值会让整条 effort 信息被丢掉
  assert.equal(normalizeLevel('OFF'), 'off')
  assert.equal(normalizeLevel(' Disabled '), 'off')
})

test('normalizeLevel：低档两种写法归到 low', () => {
  // 归错档位，请求里带出去的 effort 就和用户选的不一致，白花 token
  assert.equal(normalizeLevel('minimal'), 'low')
  assert.equal(normalizeLevel('low'), 'low')
})

test('normalizeLevel：中高档三种写法归到 high', () => {
  // medium 掉成 low 会悄悄削弱推理强度，用户以为选的是中/高
  assert.equal(normalizeLevel('medium'), 'high')
  assert.equal(normalizeLevel('high'), 'high')
  assert.equal(normalizeLevel('xhigh'), 'high')
})

test('normalizeLevel：最高档两种写法归到 max', () => {
  // ultra 认不出就会被夹回默认档，用户以为开了最强档位
  assert.equal(normalizeLevel('ultra'), 'max')
  assert.equal(normalizeLevel('max'), 'max')
})

test('normalizeLevel：认不出的返回 null，不猜新档位', () => {
  // 猜错会把接口新增的未知档位映射成某个存在的档位，请求参数就错了
  assert.equal(normalizeLevel('turbo'), null)
  assert.equal(normalizeLevel(''), null)
  assert.equal(normalizeLevel('   '), null)
  assert.equal(normalizeLevel(null), null)
  assert.equal(normalizeLevel(undefined), null)
  assert.equal(normalizeLevel(42), null)
  assert.equal(normalizeLevel(true), null)
  assert.equal(normalizeLevel(['high']), null)
  assert.equal(normalizeLevel({ level: 'high' }), null)
})

test('parseModelsResponse：顶层不是对象或 data 不是数组时返回空清单', () => {
  // 返回垃圾会让设置页列出空条目，点一下就用空模型 id 发请求，直接 400
  assert.deepEqual(parseModelsResponse(null), [])
  assert.deepEqual(parseModelsResponse('ok'), [])
  assert.deepEqual(parseModelsResponse(42), [])
  assert.deepEqual(parseModelsResponse([]), [])
  assert.deepEqual(parseModelsResponse({}), [])
  assert.deepEqual(parseModelsResponse({ data: 'nope' }), [])
  assert.deepEqual(parseModelsResponse({ data: {} }), [])
  assert.deepEqual(parseModelsResponse({ data: null }), [])
})

test('parseModelsResponse：缺 id、id 非字符串、空串、纯空白的条目跳过', () => {
  // 空 id 进了清单，会话保存的就是空模型名，历史记录再也对不回模型
  const models = parseModelsResponse({
    data: [
      { name: '没有 id' },
      { id: 1234, name: '数字 id' },
      { id: '', name: '空串 id' },
      { id: '   ', name: '纯空白 id' },
      { id: null },
      { id: 'ok-1', name: '留下' },
    ],
  })
  assert.deepEqual(
    models.map((m) => m.id),
    ['ok-1']
  )
})

test('parseModelsResponse：重复 id 只留第一个', () => {
  // 留后一个会让列表顺序和接口顺序错位，设置里选中的那项和实际用上的不是同一个
  const models = parseModelsResponse({
    data: [
      { id: 'dup', name: '第一个' },
      { id: 'dup', name: '第二个' },
      { id: 'uniq', name: '唯一' },
    ],
  })
  assert.deepEqual(
    models.map((m) => m.id),
    ['dup', 'uniq']
  )
  assert.equal(models[0].name, '第一个')
})

test('parseModelsResponse：context_window 非正或非有限数时省略该字段', () => {
  // 0 或负数被当成真上限，界面会显示「剩余 -5%」这种自相矛盾的数
  const models = parseModelsResponse({
    data: [
      { id: 'zero', context_window: 0 },
      { id: 'neg', context_window: -1 },
      { id: 'nan', context_window: Number.NaN },
      { id: 'inf', context_window: Number.POSITIVE_INFINITY },
      { id: 'str', context_window: '128000' },
      { id: 'ok', context_window: 128000 },
    ],
  })
  const byId = new Map(models.map((m) => [m.id, m]))
  assert.equal('contextWindow' in byId.get('zero')!, false)
  assert.equal('contextWindow' in byId.get('neg')!, false)
  assert.equal('contextWindow' in byId.get('nan')!, false)
  assert.equal('contextWindow' in byId.get('inf')!, false)
  assert.equal('contextWindow' in byId.get('str')!, false)
  assert.equal(byId.get('ok')!.contextWindow, 128000)
})

test('parseModelsResponse：input_modalities 转小写并去重', () => {
  // 大小写不归一，acceptsImages 判断 'Image' 就落空，图片被误拦或误放
  const [model] = parseModelsResponse({
    data: [{ id: 'm', input_modalities: ['IMAGE', 'image', 'Text', 'text', 7, '  Video  '] }],
  })
  assert.deepEqual(model.inputModalities, ['image', 'text', 'video'])
})

test('parseModelsResponse：未识别档位丢弃，但原样留在 rawEffortLevels', () => {
  // 两边都丢的话，设置页没法提示「接口给了个我们不认识的档」，用户只看到档位凭空少了
  const [model] = parseModelsResponse({
    data: [{ id: 'm', effort: { supported_levels: ['low', 'turbo', 'MAX', 'none'] } }],
  })
  assert.deepEqual(model.effortLevels, ['low', 'max'])
  assert.deepEqual(model.rawEffortLevels, ['low', 'turbo', 'MAX', 'none'])
})

test('parseModelsResponse：default_level 不在支持档位里时省略 effortDefault', () => {
  // 留一个不在档位表里的默认值，clamp 会拿到一个假默认，回落后再被当合法档位用
  const [model] = parseModelsResponse({
    data: [{ id: 'm', effort: { supported_levels: ['low', 'high'], default_level: 'max' } }],
  })
  assert.deepEqual(model.effortLevels, ['low', 'high'])
  assert.equal('effortDefault' in model, false)

  const [matched] = parseModelsResponse({
    data: [{ id: 'm', effort: { supported_levels: ['low', 'high'], default_level: 'HIGH' } }],
  })
  assert.equal(matched.effortDefault, 'high')
})

test('parseModelsResponse：没有 effort 时连 effortLevels 字段都不出现', () => {
  // 给个空数组会让「有 effort 但全不认」和「压根没有 effort」分不开，界面提示就错了
  const [model] = parseModelsResponse({ data: [{ id: 'm' }] })
  assert.equal('effortLevels' in model, false)
  assert.equal('rawEffortLevels' in model, false)
  assert.equal('effortDefault' in model, false)

  const [effortNotObject] = parseModelsResponse({ data: [{ id: 'm', effort: 'high' }] })
  assert.equal('effortLevels' in effortNotObject, false)
})

test('pickEffortLevels：模型没有 effort 时为空数组', () => {
  // 返回 undefined 而不是 []，调用方一 .length 就抛，整个设置页白屏
  assert.deepEqual(pickEffortLevels({ id: 'm' }), [])
  assert.deepEqual(pickEffortLevels(undefined), [])
  assert.deepEqual(pickEffortLevels({ id: 'm', effortLevels: ['low'] }), ['low'])
})

test('clampEffort：模型没有 effort 时恒为 off，传 max 也一样', () => {
  // 放行 max 会让请求带上模型不认的 effort，接口报错或者静默忽略，用户白等
  assert.equal(clampEffort('max', { id: 'm' }), 'off')
  assert.equal(clampEffort('high', { id: 'm' }), 'off')
  assert.equal(clampEffort('low', { id: 'm' }), 'off')
  assert.equal(clampEffort('off', { id: 'm' }), 'off')
  assert.equal(clampEffort('max', undefined), 'off')
  assert.equal(clampEffort('max', { id: 'm', effortLevels: [] }), 'off')
})

test('clampEffort：off 恒为 off，即使模型支持其他档位', () => {
  // off 被夹成 low 等于用户关了思考却还在发 effort，白花钱
  assert.equal(clampEffort('off', { id: 'm', effortLevels: ['low', 'high'], effortDefault: 'high' }), 'off')
})

test('clampEffort：不支持的档位回落到模型默认档', () => {
  // 回落错方向会悄悄降级（max → low），用户以为还是最强
  assert.equal(
    clampEffort('max', { id: 'm', effortLevels: ['low', 'high'], effortDefault: 'high' }),
    'high'
  )
})

test('clampEffort：没有默认档时回落到支持档位第一项', () => {
  // 这里返回 undefined 会让请求里出现空 effort，接口按格式错误整条拒
  assert.equal(clampEffort('max', { id: 'm', effortLevels: ['low', 'high'] }), 'low')
})

test('clampEffort：受支持的档位原样返回', () => {
  // 明明支持却被改写，用户每次选完都弹回默认，等于选不了
  const model = { id: 'm', effortLevels: ['low', 'high', 'max'], effortDefault: 'high' }
  assert.equal(clampEffort('low', model), 'low')
  assert.equal(clampEffort('high', model), 'high')
  assert.equal(clampEffort('max', model), 'max')
})

test('effectivePrefs：sessionPrefs 为空时用 settings.model', () => {
  // 会话覆盖读成空，切模型后还在用旧模型发请求
  const settings = { model: 'deepseek-flash', effort: 'low' }
  const model = { id: 'deepseek-flash', effortLevels: ['low', 'high'], effortDefault: 'high' }
  assert.deepEqual(effectivePrefs(undefined, settings, model), { model: 'deepseek-flash', effort: 'low' })
  assert.deepEqual(effectivePrefs({}, settings, model), { model: 'deepseek-flash', effort: 'low' })
  // 会话里写了纯空白模型名，等于没写，不能当成模型 id 发出去
  assert.deepEqual(effectivePrefs({ model: '   ' }, settings, model), {
    model: 'deepseek-flash',
    effort: 'low',
  })
})

test('effectivePrefs：模型记过的档位优先于全局默认档', () => {
  // 顺序颠倒过来，用户为某个模型单独调的档位每次开新会话都被全局值盖掉
  const settings = { model: 'm', effort: 'low', effortByModel: { m: 'high' } }
  const model = { id: 'm', effortLevels: ['low', 'high'], effortDefault: 'low' }
  assert.deepEqual(effectivePrefs(undefined, settings, model), { model: 'm', effort: 'high' })
})

test('effectivePrefs：没有记住的档位时回落到 settings.effort', () => {
  // 回落断在这里，effort 就成了 undefined，clamp 拿到非字符串，行为不可预期
  const settings = { model: 'm', effort: 'high', effortByModel: { other: 'max' } }
  const model = { id: 'm', effortLevels: ['low', 'high'], effortDefault: 'low' }
  assert.deepEqual(effectivePrefs(undefined, settings, model), { model: 'm', effort: 'high' })
})

test('effectivePrefs：sessionPrefs.model 覆盖模型，并按新模型记住的档位取值', () => {
  // 拿旧模型的记住值去夹新模型，档位和模型对不上，请求参数就是错的
  const settings = { model: 'main', effort: 'low', effortByModel: { alt: 'max' } }
  const altModel = { id: 'alt', effortLevels: ['low', 'high', 'max'], effortDefault: 'high' }
  assert.deepEqual(effectivePrefs({ model: 'alt' }, settings, altModel), { model: 'alt', effort: 'max' })
})

test('effectivePrefs：sessionPrefs.effort 优先于记住的档位与全局默认', () => {
  // 优先级错了，用户在会话里临时选的高档永远生效不了
  const settings = { model: 'm', effort: 'low', effortByModel: { m: 'low' } }
  const model = { id: 'm', effortLevels: ['low', 'high'], effortDefault: 'low' }
  assert.deepEqual(effectivePrefs({ model: 'm', effort: 'high' }, settings, model), {
    model: 'm',
    effort: 'high',
  })
})

test('effectivePrefs：结果一定被模型夹住', () => {
  // 不夹的话，历史里残留的旧档位会原样发给接口，模型不认就报错或被静默忽略
  const noEffort = { id: 'plain' }
  const settings = { model: 'plain', effort: 'max' }
  assert.deepEqual(effectivePrefs(undefined, settings, noEffort), { model: 'plain', effort: 'off' })
  assert.deepEqual(effectivePrefs({ effort: 'max' }, settings, noEffort), {
    model: 'plain',
    effort: 'off',
  })

  const limited = { id: 'limited', effortLevels: ['low', 'high'], effortDefault: 'high' }
  assert.deepEqual(
    effectivePrefs({ effort: 'max' }, { model: 'limited', effort: 'max' }, limited),
    { model: 'limited', effort: 'high' }
  )
})

test('migrateEffort：旧版布尔开关换算成档位', () => {
  // 迁移反了，老用户升级后开着的思考被当成关掉，回答质量突然掉一档
  assert.equal(migrateEffort(true), 'high')
  assert.equal(migrateEffort(false), 'off')
  assert.equal(migrateEffort(undefined), 'off')
})

test('resolveEffortOnModelSwitch：有记忆时取该模型记住的档位', () => {
  // 取成默认值，用户给每个模型单独调好的档位在切模型时全部丢失
  const model = { id: 'm', effortLevels: ['low', 'high'], effortDefault: 'low' }
  assert.equal(resolveEffortOnModelSwitch(model, { m: 'high' }, 'low'), 'high')
})

test('resolveEffortOnModelSwitch：没有记忆时取全局默认档', () => {
  // 这里落成 off，用户明明开着思考，换个新模型就悄悄关了
  const model = { id: 'm', effortLevels: ['low', 'high'], effortDefault: 'low' }
  assert.equal(resolveEffortOnModelSwitch(model, undefined, 'high'), 'high')
  assert.equal(resolveEffortOnModelSwitch(model, { other: 'max' }, 'high'), 'high')
})

test('resolveEffortOnModelSwitch：最后的夹取按新模型来', () => {
  // 记忆里的 max 直接透给不支持它的新模型，请求参数就是超范围值
  const narrow = { id: 'narrow', effortLevels: ['low', 'high'], effortDefault: 'high' }
  assert.equal(resolveEffortOnModelSwitch(narrow, { narrow: 'max' }, 'low'), 'high')
  assert.equal(resolveEffortOnModelSwitch({ id: 'plain' }, { plain: 'max' }, 'max'), 'off')
  assert.equal(resolveEffortOnModelSwitch(undefined, undefined, 'max'), 'off')
})

test('effortChipActive：只有关闭不亮，低 / 高 / 最高都亮', () => {
  for (const mode of ['off', 'low', 'high', 'max'] as const) {
    assert.equal(effortChipActive(mode), mode !== 'off')
  }
})

test('acceptsImages：接口没给模态时按支持图片处理', () => {
  // 缺省判成不支持，所有没有该字段的老接口一律传不了图片，用户以为功能坏了
  assert.equal(acceptsImages(undefined), true)
  assert.equal(acceptsImages({ id: 'm' }), true)
})

test('acceptsImages：按归一化后的模态列表判断图片', () => {
  // 判断反了，纯文本模型也把图片塞进请求，接口直接拒；或图片模型被拦住
  assert.equal(acceptsImages({ id: 'm', inputModalities: ['image', 'text'] }), true)
  assert.equal(acceptsImages({ id: 'm', inputModalities: ['image'] }), true)
  assert.equal(acceptsImages({ id: 'm', inputModalities: ['text'] }), false)
  assert.equal(acceptsImages({ id: 'm', inputModalities: ['text', 'audio'] }), false)
})

test('模型不在清单里时不夹档位：拿不到能力信息不等于不支持', () => {
  const prefs = { model: 'not-in-list', effort: 'max' as const }
  const settings = { model: 'deepseek-flash', effort: 'low' as const }
  assert.deepEqual(effectivePrefs(prefs, settings, undefined), { model: 'not-in-list', effort: 'max' })
})
