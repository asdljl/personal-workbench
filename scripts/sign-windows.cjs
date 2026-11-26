#!/usr/bin/env node
/**
 * Windows Authenticode 签名脚本（在 tauri build 之后运行）。
 *
 * 用法：
 *   WINDOWS_SIGN_CERT=C:\path\to\codesign.pfx \
 *   WINDOWS_SIGN_PASSWORD=*** \
 *   node scripts/sign-windows.cjs
 *
 * 可选：
 *   WINDOWS_SIGN_TIMESTAMP  时间戳服务，默认 http://timestamp.digicert.com
 *   SIGNTOOL_PATH           指定 signtool.exe（默认在 Windows Kits 下找最高版本）
 *
 * 说明：
 * - 没有证书时脚本以退出码 2 结束并给出提示，不会破坏已构建产物。
 * - 自签名证书（仅用于验证流程）能被成功签名，但签名链不受系统信任，
 *   校验会显示 NotTrusted；要消除 SmartScreen 提示必须使用受信任的 OV/EV 证书。
 */
const { spawnSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..')
const isWin = process.platform === 'win32'

function findSigntool() {
  if (process.env.SIGNTOOL_PATH) return process.env.SIGNTOOL_PATH

  if (isWin) {
    const kits = 'C:/Program Files (x86)/Windows Kits/10/bin'
    if (fs.existsSync(kits)) {
      const versions = fs
        .readdirSync(kits)
        .filter((v) => /^\d+\./.test(v))
        .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
      for (const version of versions) {
        const candidate = path.join(kits, version, 'x64', 'signtool.exe')
        if (fs.existsSync(candidate)) return candidate
      }
    }
  }

  const which = spawnSync('where', ['signtool'], { encoding: 'utf8' })
  if (which.status === 0) return which.stdout.split(/\r?\n/)[0].trim()
  return null
}

function collectTargets() {
  const explicit = process.argv.slice(2)
  if (explicit.length) return explicit.map((p) => path.resolve(p))

  const candidates = [
    path.join(root, 'src-tauri/target/release/personal-workbench.exe'),
    path.join(root, 'src-tauri/target/release/bundle/nsis'),
    path.join(root, 'src-tauri/target/release/bundle/msi'),
  ]

  const targets = []
  for (const candidate of candidates) {
    if (!fs.existsSync(candidate)) continue
    const stat = fs.statSync(candidate)
    if (stat.isDirectory()) {
      for (const file of fs.readdirSync(candidate)) {
        if (/\.(exe|msi)$/i.test(file)) targets.push(path.join(candidate, file))
      }
    } else if (/\.exe$/i.test(candidate)) {
      targets.push(candidate)
    }
  }
  return targets
}

function main() {
  const cert = process.env.WINDOWS_SIGN_CERT
  const password = process.env.WINDOWS_SIGN_PASSWORD
  const timestamp = process.env.WINDOWS_SIGN_TIMESTAMP || 'http://timestamp.digicert.com'

  if (!cert || !fs.existsSync(cert)) {
    console.error('[sign] 未找到代码签名证书。')
    console.error('       请设置 WINDOWS_SIGN_CERT=<pfx 路径> 与 WINDOWS_SIGN_PASSWORD。')
    console.error('       受信任的签名需要 OV/EV 代码签名证书；没有证书时产物仍可使用，但会触发 SmartScreen 提示。')
    process.exit(2)
  }

  const signtool = findSigntool()
  if (!signtool) {
    console.error('[sign] 未找到 signtool.exe，请安装 Windows SDK 或设置 SIGNTOOL_PATH。')
    process.exit(2)
  }

  const targets = collectTargets()
  if (!targets.length) {
    console.error('[sign] 没有找到可签名的产物，请先执行 npm run tauri:build。')
    process.exit(2)
  }

  console.log(`[sign] signtool: ${signtool}`)
  let failed = 0

  for (const file of targets) {
    console.log(`\n[sign] 签名 ${path.relative(root, file)}`)
    const sign = spawnSync(
      signtool,
      [
        'sign',
        '/fd', 'sha256',
        '/f', cert,
        ...(password ? ['/p', password] : []),
        '/tr', timestamp,
        '/td', 'sha256',
        '/d', 'Personal Workbench',
        file,
      ],
      { encoding: 'utf8' },
    )
    if (sign.status !== 0) {
      failed++
      console.error(sign.stdout || '', sign.stderr || '')
      continue
    }
    console.log(sign.stdout.trim())

    // /pa 会校验受信任链：自签名证书在这里失败属于预期，仅作为提示
    const verify = spawnSync(signtool, ['verify', '/pa', file], { encoding: 'utf8' })
    if (verify.status === 0) {
      console.log('[sign] 签名校验通过（证书链受信任）')
    } else {
      console.warn('[sign] 签名已写入，但证书链不受信任（自签名证书的正常表现）')
    }
  }

  if (failed) {
    console.error(`\n[sign] ${failed} 个文件签名失败`)
    process.exit(1)
  }
  console.log('\n[sign] 全部完成')
}

main()
