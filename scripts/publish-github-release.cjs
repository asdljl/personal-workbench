#!/usr/bin/env node
/**
 * 手动发布到 GitHub Releases（GitHub Actions 不可用时的备用通道）。
 *
 * 用法：
 *   GITHUB_TOKEN=<有 repo 权限的 token> npm run release:publish -- --repo owner/repo
 *   （省略 --repo 时读取 git remote origin）
 *
 * 前提：已经用 `npm run build:github -- --repo owner/repo` 构建过，产物在
 *       src-tauri/target/release/bundle/nsis/ 下。
 *
 * 做的事：创建/复用 tag 对应 release → 上传安装包、.sig、latest.json → 发布。
 * 重复执行是安全的：同名资产已存在会跳过。
 */
const fs = require('node:fs')
const path = require('node:path')
const { execSync } = require('node:child_process')

const root = path.resolve(__dirname, '..')
const API = 'https://api.github.com'

function readArg(name) {
  const index = process.argv.indexOf(name)
  return index !== -1 ? process.argv[index + 1] : null
}

function resolveRepo() {
  const fromArg = readArg('--repo') || process.env.GITHUB_REPOSITORY
  if (fromArg) return fromArg
  try {
    const url = execSync('git remote get-url origin', { cwd: root, encoding: 'utf8' }).trim()
    const match = url.match(/github\.com[:/]([^/]+)\/(.+?)(?:\.git)?$/)
    if (match) return `${match[1]}/${match[2]}`
  } catch {
    /* 没有 remote */
  }
  return null
}

const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN
if (!token) {
  console.error('[release] 需要 GITHUB_TOKEN（具备 repo 权限的 PAT）')
  process.exit(2)
}

const repo = resolveRepo()
if (!repo) {
  console.error('[release] 无法确定仓库，请用 --repo owner/repo 指定')
  process.exit(2)
}

const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version
const tag = `v${version}`
const nsisDir = path.join(root, 'src-tauri/target/release/bundle/nsis')

const assetNames = [
  `PersonalWorkbench_${version}_x64-setup.exe`,
  `PersonalWorkbench_${version}_x64-setup.exe.sig`,
  'latest.json',
]
for (const name of assetNames) {
  if (!fs.existsSync(path.join(nsisDir, name))) {
    console.error(`[release] 缺少产物 ${name}，请先执行 npm run build:github`)
    process.exit(2)
  }
}

async function api(pathname, init = {}) {
  const response = await fetch(`${API}${pathname}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'personal-workbench-release',
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  })
  const text = await response.text()
  const data = text ? JSON.parse(text) : {}
  if (!response.ok) throw new Error(`${response.status} ${JSON.stringify(data).slice(0, 200)}`)
  return data
}

async function main() {
  console.log(`[release] 仓库 ${repo} · 版本 ${version} · tag ${tag}`)

  let release
  try {
    release = await api(`/repos/${repo}/releases/tags/${tag}`)
    console.log('[release] 复用已有 release')
  } catch {
    release = await api(`/repos/${repo}/releases`, {
      method: 'POST',
      body: JSON.stringify({
        tag_name: tag,
        name: `个人工作台 ${tag}`,
        body: process.env.RELEASE_NOTES || `个人工作台 ${tag}`,
        draft: true,
        prerelease: false,
      }),
    })
    console.log('[release] 已创建草稿 release')
  }

  const existing = new Set((release.assets || []).map((asset) => asset.name))
  for (const name of assetNames) {
    if (existing.has(name)) {
      console.log(`[release] 跳过已存在资产 ${name}`)
      continue
    }
    const body = fs.readFileSync(path.join(nsisDir, name))
    const response = await fetch(
      `https://uploads.github.com/repos/${repo}/releases/${release.id}/assets?name=${encodeURIComponent(name)}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/octet-stream',
          'User-Agent': 'personal-workbench-release',
        },
        body,
      },
    )
    if (!response.ok) {
      throw new Error(`上传 ${name} 失败：${response.status} ${(await response.text()).slice(0, 200)}`)
    }
    console.log(`[release] 已上传 ${name}`)
  }

  if (release.draft) {
    await api(`/repos/${repo}/releases/${release.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ draft: false }),
    })
    console.log('[release] 已发布（非草稿）')
  }

  console.log(`[release] 完成：https://github.com/${repo}/releases/tag/${tag}`)
  console.log(`[release] 更新地址：https://github.com/${repo}/releases/latest/download/latest.json`)
}

main().catch((err) => {
  console.error('[release] 失败：', err.message)
  process.exit(1)
})
