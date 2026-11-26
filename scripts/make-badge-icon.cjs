#!/usr/bin/env node
/**
 * 生成托盘「有未读」角标图标（32x32 RGBA PNG）。
 * 只在构建前跑一次，产物提交到 src-tauri/icons/tray-badged.png。
 *
 * 用法：node scripts/make-badge-icon.cjs
 */
const fs = require('node:fs')
const path = require('node:path')
const zlib = require('node:zlib')

const SIZE = 32
const buf = Buffer.alloc(SIZE * SIZE * 4)

const lerp = (a, b, t) => Math.round(a + (b - a) * t)

function inRoundRect(x, y, x0, y0, x1, y1, r) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false
  const cx = Math.min(Math.max(x, x0 + r), x1 - r)
  const cy = Math.min(Math.max(y, y0 + r), y1 - r)
  const dx = x - cx
  const dy = y - cy
  return dx * dx + dy * dy <= r * r || (x >= x0 + r && x <= x1 - r) || (y >= y0 + r && y <= y1 - r)
}

const badgeCx = 23.5
const badgeCy = 8.5
const badgeR = 7.5

for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    const i = (y * SIZE + x) * 4
    let r = 0
    let g = 0
    let b = 0
    let a = 0

    // 底色：圆角方块渐变
    if (inRoundRect(x, y, 1, 1, 30, 30, 9)) {
      const t = (x / SIZE) * 0.55 + (y / SIZE) * 0.45
      r = lerp(122, 112, t)
      g = lerp(178, 92, t)
      b = lerp(255, 235, t)
      a = 255

      // 白色加号（在 16px 下也能读出“应用”轮廓）
      const plusV = x >= 14 && x <= 17 && y >= 8 && y <= 23
      const plusH = x >= 8 && x <= 23 && y >= 14 && y <= 17
      if (plusV || plusH) {
        r = 255
        g = 255
        b = 255
      }
    }

    // 红色未读点 + 白色描边
    const dx = x - badgeCx
    const dy = y - badgeCy
    const dist = Math.sqrt(dx * dx + dy * dy)
    if (dist <= badgeR) {
      r = 240
      g = 100
      b = 100
      a = 255
    } else if (dist <= badgeR + 1.4) {
      r = 255
      g = 255
      b = 255
      a = 255
    }

    buf[i] = r
    buf[i + 1] = g
    buf[i + 2] = b
    buf[i + 3] = a
  }
}

const table = (() => {
  const t = new Int32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c
  }
  return t
})()

function crc32(bytes) {
  let c = 0xffffffff
  for (let i = 0; i < bytes.length; i++) c = table[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}

const ihdr = Buffer.alloc(13)
ihdr.writeUInt32BE(SIZE, 0)
ihdr.writeUInt32BE(SIZE, 4)
ihdr[8] = 8
ihdr[9] = 6

const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE)
for (let y = 0; y < SIZE; y++) {
  raw[y * (SIZE * 4 + 1)] = 0
  buf.copy(raw, y * (SIZE * 4 + 1) + 1, y * SIZE * 4, (y + 1) * SIZE * 4)
}

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
])

const out = path.resolve(__dirname, '../src-tauri/icons/tray-badged.png')
fs.writeFileSync(out, png)
console.log('[badge] 写入', out, png.length, 'bytes')
