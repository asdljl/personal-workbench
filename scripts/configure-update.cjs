#!/usr/bin/env node
/**
 * 生成 GitHub Releases 版更新配置（tauri CLI 的 --config 覆盖文件）。
 *
 * 用法：
 *   node scripts/configure-update.cjs --repo owner/repo
 *   GITHUB_REPOSITORY=owner/repo node scripts/configure-update.cjs
 *
 * 产物：src-tauri/tauri.github.conf.json
 *   - plugins.updater.endpoints 指向 releases/latest/download/latest.json
 *   - bundle.createUpdaterArtifacts 打开（生成 .sig，供 latest.json 使用）
 *
 * 说明：GitHub 的 latest 只指向「已发布 + 非预发布」的 release，
 * 仓库必须是公开的（私有仓库下载资产需要 token，updater 不带鉴权）。
 */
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
  console.error('[update] 需要仓库标识：--repo <owner>/<repo> 或 GITHUB_REPOSITORY 环境变量')
  process.exit(2)
}

const out = readArg('--out') || path.join(root, 'src-tauri/tauri.github.conf.json')
const endpoint = `https://github.com/${repo}/releases/latest/download/latest.json`

const baseConf = JSON.parse(fs.readFileSync(path.join(root, 'src-tauri/tauri.conf.json'), 'utf8'))
if (!baseConf.plugins?.updater?.pubkey) {
  console.error('[update] tauri.conf.json 缺少 plugins.updater.pubkey，无法生成更新配置')
  process.exit(2)
}

const config = {
  bundle: {
    createUpdaterArtifacts: true,
  },
  plugins: {
    updater: {
      endpoints: [endpoint],
    },
  },
}

fs.writeFileSync(out, `${JSON.stringify(config, null, 2)}\n`, 'utf8')
console.log(`[update] 写入 ${path.relative(root, out)}`)
console.log(`[update] endpoint = ${endpoint}`)
console.log('[update] pubkey 沿用 tauri.conf.json（--config 会与基础配置深合并）')
