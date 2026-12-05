// Release gate for the installable debug APK: identity, monotone version and signing certificate.
// node _probe/verify-apk.mjs release/DS-Echo-0.4.34-YYYYMMDD-debug.apk
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmdirSync,
  unlinkSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { unzipSync } from 'fflate'

const repo = resolve(fileURLToPath(new URL('.', import.meta.url)), '..')
const apk = process.argv[2]
if (!apk || apk === '--help') {
  console.log('用法：node _probe/verify-apk.mjs <APK 路径>')
  process.exit(apk === '--help' ? 0 : 2)
}
const version = JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8')).version
const [major, minor, patch] = version.split('.').map(Number)
const code = major * 10000 + minor * 100 + patch
const java = join(process.env.JAVA_HOME || 'D:/jdk21', 'bin', 'java.exe')
const buildTools = join(process.env.ANDROID_HOME || 'D:/android-sdk', 'build-tools', '36.0.0')
const certificate = execFileSync(
  java,
  ['-jar', join(buildTools, 'lib', 'apksigner.jar'), 'verify', '--print-certs', resolve(apk)],
  { encoding: 'utf8' }
)
const digest = certificate.match(/Signer #1 certificate SHA-256 digest: ([a-f0-9]+)/)?.[1]
assert.equal(
  digest,
  'b260ff66942b48c4c2a6e8ede02f5f4c4cd0c9a5335b4652c54d11d50f414db7',
  '签名证书与旧版不同'
)
// Windows 版 aapt 不能读取含中文的仓库路径；只读临时英文副本，最后删除。
const tempDir = mkdtempSync(join(process.env.DS_ECHO_ASCII_TMP || 'D:/android-sdk', 'ds-echo-apk-'))
const tempApk = join(tempDir, 'app.apk')
let badging = ''
try {
  copyFileSync(resolve(apk), tempApk)
  badging = execFileSync(join(buildTools, 'aapt.exe'), ['dump', 'badging', tempApk], {
    encoding: 'utf8',
  })
} finally {
  try {
    unlinkSync(tempApk)
  } catch {}
  rmdirSync(tempDir)
}
const pkg = badging.match(/^package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'/m)
assert.ok(pkg, '无法读取 APK 包信息')
assert.equal(pkg[1], 'com.yang.adeepseek', '包名变化')
assert.equal(Number(pkg[2]), code, 'versionCode 与 package.json 不一致')
assert.equal(pkg[3], version, 'versionName 与 package.json 不一致')
assert.ok(code > 433, 'versionCode 没有高于 0.4.33')
console.log(`PASS  ${pkg[1]} v${version} (${code})；证书 SHA-256 ${digest}`)

// 同步后的 APK 必须包含本机通过门禁的同一份 dist，而非旧版 assets。
const archive = unzipSync(readFileSync(resolve(apk)))
let checked = 0
const compareDist = (directory, prefix = '') => {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name
    const local = join(directory, entry.name)
    if (entry.isDirectory()) {
      compareDist(local, relative)
    } else {
      const embedded = archive[`assets/public/${relative}`]
      assert.ok(embedded, `APK 缺少网页产物：${relative}`)
      assert.equal(
        Buffer.compare(embedded, readFileSync(local)),
        0,
        `APK 网页产物不同：${relative}`
      )
      checked++
    }
  }
}
compareDist(join(repo, 'dist'))
console.log(`PASS  APK 内嵌 ${checked} 个 dist 文件与本机构建产物逐字节相同`)
