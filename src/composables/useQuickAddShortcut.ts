import { ref } from 'vue'

/**
 * 「快速添加任务」全局快捷键：前端保存偏好，Rust 侧负责真正注册。
 * 改键流程：先把新组合发给 Rust 注册（失败则保留旧键），成功后再落本地。
 */

const STORAGE_KEY = 'pgow.quickAddShortcut'
export const DEFAULT_SHORTCUT = 'Ctrl+Alt+N'

const isDesktop = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window

function readStored(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) || DEFAULT_SHORTCUT
  } catch {
    return DEFAULT_SHORTCUT
  }
}

export const quickAddShortcut = ref(readStored())

async function register(shortcut: string) {
  if (!isDesktop()) return
  const { invoke } = await import('@tauri-apps/api/core')
  await invoke('register_quick_add_shortcut', { shortcut })
}

/** 启动时按已保存的偏好注册；失败只记日志，不影响使用 */
export async function initQuickAddShortcut() {
  try {
    await register(quickAddShortcut.value)
  } catch (err) {
    console.warn('[shortcut] 注册失败', err)
  }
}

/** 保存新快捷键：注册成功才生效，失败会抛出原因（被占用/格式不对） */
export async function saveQuickAddShortcut(shortcut: string) {
  await register(shortcut)
  quickAddShortcut.value = shortcut
  try {
    localStorage.setItem(STORAGE_KEY, shortcut)
  } catch {
    /* 忽略写入失败 */
  }
}

/** 规范化按键显示：Ctrl / Alt / Shift + 主键 */
export function formatShortcut(mods: { ctrl: boolean; alt: boolean; shift: boolean }, key: string) {
  const parts: string[] = []
  if (mods.ctrl) parts.push('Ctrl')
  if (mods.alt) parts.push('Alt')
  if (mods.shift) parts.push('Shift')
  parts.push(key.toUpperCase())
  return parts.join('+')
}

/** 录制时可接受的主键：字母、数字、F1–F12、空格 */
export function keyFromEvent(e: KeyboardEvent): string | null {
  if (/^[a-z]$/i.test(e.key)) return e.key
  if (/^[0-9]$/.test(e.key)) return e.key
  const fn = /^F([1-9]|1[0-2])$/i.exec(e.key)
  if (fn) return `F${Number(fn[1])}`
  if (e.code === 'Space') return 'Space'
  return null
}
