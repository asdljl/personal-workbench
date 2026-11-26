#!/usr/bin/env node
/**
 * 以 GitHub Releases 为更新源，本地打一个可发布的安装包。
 *
 * 用法：
 *   npm run build:github -- --repo owner/repo
 *
 * 做的事：
 *   1. 生成 src-tauri/tauri.github.conf.json（endpoint 指向该仓库的 latest.json）
 *   2. 调用 tauri build（需要 TAURI_SIGNING_PRIVATE_KEY / _PASSWORD 环境变量）
 *   3. 生成 latest.json（下载地址指向该仓库对应 tag 的资产）
 *
 * CI 里不需要这个脚本：.github/workflows/release.yml 用 tauri-action 直接产出。
 */
const { spawnSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..')

function readArg(name) {
  const index = process.argv.indexOf(name)
  if (index !== -1 && process.argv[index + 1]) return process.argv[index + 1]
  return null
}

const repo = readArg('--repo') || process.env.GITHUB_REPOSITORY || process.env.UPDATE_REPO
if (!repo || !/^[^/]+\/[^/]+$/.test(repo)) {
  console.error('[build] 用法：npm run build:github -- --repo owner/repo')
  process.exit(2)
}

if (!process.env.TAURI_SIGNING_PRIVATE_KEY) {
  console.error('[build] 缺少 TAURI_SIGNING_PRIVATE_KEY，无法生成更新签名')
  console.error('        例：TAURI_SIGNING_PRIVATE_KEY=$(cat ~/.tauri/workbench.key)')
  process.exit(2)
}

const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version
const tag = `v${version}`

const run = (command, args, options = {}) => {
  const result = spawnSync(command, args, { stdio: 'inherit', cwd: root, ...options })
  if (result.status !== 0) process.exit(result.status ?? 1)
}

run(process.execPath, [path.join(root, 'scripts/configure-update.cjs'), '--repo', repo])

run(
  process.platform === 'win32' ? 'npx.cmd' : 'npx',
  ['tauri', 'build', '--bundles', 'nsis', '--config', 'src-tauri/tauri.github.conf.json'],
  { shell: process.platform === 'win32' },
)

if (!process.argv.includes('--no-manifest')) {
  run(process.execPath, [path.join(root, 'scripts/make-latest-json.cjs')], {
    env: {
      ...process.env,
      UPDATE_BASE_URL: `https://github.com/${repo}/releases/download/${tag}`,
      UPDATE_NOTES: process.env.UPDATE_NOTES || `个人工作台 ${tag}`,
    },
  })
}

console.log(`\n[build] 完成。发布方式：把 tag ${tag} 推到 GitHub，CI 会自动构建并上传（见 .github/workflows/release.yml）。`)
console.log(`[build] 当前构建的更新源：https://github.com/${repo}/releases/latest/download/latest.json`)
