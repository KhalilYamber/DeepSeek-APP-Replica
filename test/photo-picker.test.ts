import { test } from 'node:test'
import assert from 'node:assert/strict'
import { imageExt, photoFileName } from '../src/services/native/photoName.ts'

test('jpeg 统一成 jpg：服务端按扩展名白名单收图', () => {
  assert.equal(imageExt('jpeg'), 'jpg')
  assert.equal(imageExt('JPEG'), 'jpg')
})

test('其它格式小写原样保留，不去猜服务端认不认', () => {
  assert.equal(imageExt('PNG'), 'png')
  assert.equal(imageExt('WebP'), 'webp')
  assert.equal(imageExt(' gif '), 'gif')
})

test('格式缺失时按 jpg 处理，交给内容校验去拦', () => {
  assert.equal(imageExt(''), 'jpg')
  assert.equal(imageExt('   '), 'jpg')
})

test('序号从 1 起，与用户眼里「第几张」一致', () => {
  assert.equal(photoFileName(1, 'jpeg'), 'photo-1.jpg')
  assert.equal(photoFileName(3, 'png'), 'photo-3.png')
})

test('坏序号退到 1，不生成 photo-0 或 photo-NaN', () => {
  assert.equal(photoFileName(0, 'png'), 'photo-1.png')
  assert.equal(photoFileName(-2, 'png'), 'photo-1.png')
  assert.equal(photoFileName(2.9, 'png'), 'photo-2.png')
  assert.equal(photoFileName(Number.NaN, 'png'), 'photo-1.png')
})
