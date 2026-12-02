import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

import { continuationEffort, keyFingerprint, modelLabel } from '../src/services/models/parse.ts'
import type { EffortLevel, EffortMode, ModelInfo } from '../src/services/models/types.ts'

/**
 * 2026-12-02 复审修掉的两个 bug，各配一条属性。
 *
 * bug 1：续写导入的旧回复（只有 thinking 布尔值、没有 effort）时，档位取的是「会话当前选择」，
 * 而不是回复自己的开关。用户在会话里把思考关掉后点「继续」，一条开着思考的旧回复会被续成关闭。
 * bug 2：芯片上的模型名只在清单里查得到时才显示；会话里记着一个清单里没有的模型 id（换过 Key、
 * 或模型下线）时，芯片永远停在「正在获取模型清单…」，而清单其实早就到了。
 *
 * 固定种子，300 组随机输入；失败时能原样复现同一条样例。
 */

const makeRandom = (seed: number) => (): number => {
  seed = (seed * 1664525 + 1013904223) >>> 0
  return seed / 0x1_0000_0000
}

const EFFORTS: EffortMode[] = ['off', 'low', 'high', 'max']
const LEVELS: EffortLevel[] = ['low', 'high', 'max']

const pick = <T,>(random: () => number, list: T[]): T => list[Math.floor(random() * list.length)]

test('属性：原回复记了档位，续写必须原样沿用（不受会话当前选择影响）', () => {
  const random = makeRandom(20261202)
  for (let index = 0; index < 300; index += 1) {
    const recorded = pick(random, LEVELS)
    const current = pick(random, EFFORTS)
    const thinking = random() < 0.5 ? true : random() < 0.5 ? false : undefined
    assert.equal(
      continuationEffort({ effort: recorded, thinking }, current),
      recorded,
      `原档位 ${recorded} / 当前 ${current} / thinking ${String(thinking)}`
    )
  }
})

test('属性：只有布尔开关的旧回复按迁移口径还原，当前选关闭也不能把它续成关闭', () => {
  const random = makeRandom(20261203)
  for (let index = 0; index < 300; index += 1) {
    const current = pick(random, EFFORTS)
    // 这就是 bug 的形状：关闭思考后继续一条旧回复，结果必须是「高」而不是「关闭」
    assert.equal(continuationEffort({ thinking: true }, current), 'high', `当前 ${current}`)
    assert.equal(continuationEffort({ thinking: false }, current), 'off', `当前 ${current}`)
    assert.equal(continuationEffort({ thinking: true }, 'off'), 'high')
  }
})

test('属性：原回复既没有档位也没有开关记录时，才使用会话当前选择', () => {
  const random = makeRandom(20261204)
  for (let index = 0; index < 300; index += 1) {
    const current = pick(random, EFFORTS)
    assert.equal(continuationEffort({}, current), current)
    assert.equal(continuationEffort({ effort: undefined, thinking: undefined }, current), current)
  }
})

test('属性：续写档位恒为四档之一', () => {
  const random = makeRandom(20261205)
  for (let index = 0; index < 300; index += 1) {
    const previous = {
      ...(random() < 0.5 ? { effort: pick(random, LEVELS) } : {}),
      ...(random() < 0.5 ? { thinking: random() < 0.5 } : {}),
    }
    const result = continuationEffort(previous, pick(random, EFFORTS))
    assert.ok(EFFORTS.includes(result), `越界档位：${result}`)
  }
})


/** 组件与 store 带运行时依赖，node 直跑不了；这里只钉住「修好的那行接线还在」 */
const sourceOf = (path: string): string =>
  readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8')

test('属性：续写入口必须调用 continuationEffort，别再拿会话当前选择覆盖旧开关', () => {
  const source = sourceOf('services/chat/store.ts')
  const start = source.indexOf('export const continueReply')
  assert.ok(start >= 0, 'store.ts 里找不到 continueReply')
  const body = source.slice(start, source.indexOf('export const retryUpload'))
  assert.match(body, /continuationEffort\(previous,/)
  assert.doesNotMatch(body, /previous\.thinking === false/)
  // bug 1 的原始形状：档位只由会话当前选择决定，旧回复的 thinking 被忽略
  assert.doesNotMatch(body, /inheritedEffort/)
})

test('属性：芯片文案必须走 modelLabel，清单里查不到模型时也要显示得出 id', () => {
  const source = sourceOf('components/chatInput/ModelPicker.tsx')
  assert.match(source, /modelLabel\(current, wantedModel\)/)
  assert.doesNotMatch(source, /modelName\(current\) \|\|/)
})


test('属性：Key 指纹稳定、是短十六进制、读不出原文；换一把 Key 必须换一个指纹', () => {
  const random = makeRandom(20261207)
  const seen = new Map<string, string>()
  for (let index = 0; index < 300; index += 1) {
    const key = `sk-${Math.floor(random() * 1e9).toString(36)}${index}`
    const fingerprint = keyFingerprint(key)
    assert.equal(fingerprint, keyFingerprint(key), '同一把 Key 两次指纹不同，缓存会反复失效')
    assert.match(fingerprint, /^[0-9a-f]{8}$/)
    assert.equal(fingerprint.includes(key), false)
    const previous = seen.get(fingerprint)
    assert.ok(previous === undefined || previous === key, `指纹撞车：${previous} / ${key}`)
    seen.set(fingerprint, key)
  }
})

test('属性：ensureModels 的缓存判断必须带 Key 指纹（换 Key 不重拉会拿旧账号的模型发请求）', () => {
  const source = sourceOf('services/models/store.ts')
  const start = source.indexOf('export const ensureModels')
  const body = source.slice(start, source.indexOf('export const findModel'))
  assert.match(body, /keyId === keyFingerprint\(apiKey\)/)
  assert.match(source, /writeCache\(models, fetchedAt, keyId\)/)
})

test('属性：模型名永远显示得出来，优先 name、退回 id；清单里没有该 id 也不为空', () => {
  const random = makeRandom(20261206)
  const idOf = (index: number) => `model-${index}-${Math.floor(random() * 1e6).toString(36)}`
  for (let index = 0; index < 300; index += 1) {
    const id = idOf(index)
    const shape = random()
    const model: ModelInfo | undefined =
      shape < 0.4
        ? undefined
        : shape < 0.7
          ? { id }
          : { id, name: random() < 0.3 ? '   ' : `名称-${index}` }
    const label = modelLabel(model, id)
    assert.ok(label.length > 0, `id=${id} 时显示成了空`)
    assert.equal(label, model?.name?.trim() || model?.id || id)
    if (!model) {
      assert.equal(label, id)
    } else if (model.name?.trim()) {
      assert.equal(label, model.name.trim())
    } else {
      assert.equal(label, model.id)
    }
  }
})
