#!/usr/bin/env node
/**
 * 生成自动更新清单 latest.json（Tauri 不会自动产出，需要发布方生成并上传）。
 *
 * 用法：
 *   UPDATE_BASE_URL=https://releases.example.com/personal-workbench \
 *   UPDATE_NOTES="本次更新内容..." \
 *   node scripts/make-latest-json.cjs
 *
 * 产物：src-tauri/target/release/bundle/nsis/latest.json
 * 上传时把同目录的 *-setup.exe 与 latest.json 一起放到 UPDATE_BASE_URL 下即可。
 */
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..')
const conf = JSON.parse(fs.readFileSync(path.join(root, 'src-tauri/tauri.conf.json'), 'utf8'))
const version = conf.version

const nsisDir = path.join(root, 'src-tauri/target/release/bundle/nsis')
if (!fs.existsSync(nsisDir)) {
  console.error('[latest] 找不到 NSIS 产物目录，请先执行带 createUpdaterArtifacts 的构建。')
  process.exit(1)
}

const productName = conf.productName
const installers = fs.readdirSync(nsisDir).filter((file) => /-setup\.exe$/i.test(file))

// 必须取与当前版本对应的安装包：同名不同版本混在一起时取错会让签名与包不匹配
const setup = installers.find((file) => file.startsWith(`${productName}_${version}`))
if (!setup) {
  console.error(`[latest] 找不到 ${productName}_${version}_*-setup.exe，现有：${installers.join(', ') || '无'}`)
  process.exit(1)
}

const sigPath = path.join(nsisDir, `${setup}.sig`)
if (!fs.existsSync(sigPath)) {
  console.error('[latest] 找不到安装包签名 .sig，请确认构建时已注入 TAURI_SIGNING_PRIVATE_KEY。')
  process.exit(1)
}

const base = (process.env.UPDATE_BASE_URL || 'https://releases.example.com/personal-workbench').replace(/\/$/, '')
const signature = fs.readFileSync(sigPath, 'utf8').trim()

const manifest = {
  version,
  notes: process.env.UPDATE_NOTES || `个人工作台 v${version}`,
  pub_date: new Date().toISOString(),
  platforms: {
    'windows-x86_64': {
      signature,
      url: `${base}/${setup}`,
    },
  },
}

const outPath = path.join(nsisDir, 'latest.json')
fs.writeFileSync(outPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')

console.log(`[latest] ${path.relative(root, outPath)}`)
console.log(`[latest] version=${version}`)
console.log(`[latest] url=${manifest.platforms['windows-x86_64'].url}`)
