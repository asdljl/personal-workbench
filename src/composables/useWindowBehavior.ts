import { ref } from 'vue'

/**
 * 关闭窗口的行为偏好。
 * 前端存 localStorage 并同步给 Rust（原生关闭事件需要同步读取），
 * 选择「每次询问」时由 Rust 发事件，前端弹窗让用户选。
 */

export type CloseBehavior = 'ask' | 'tray' | 'quit'

const STORAGE_KEY = 'pgow.closeBehavior'

const isDesktop = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window

function readStored(): CloseBehavior {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw === 'tray' || raw === 'quit' || raw === 'ask') return raw
  } catch {
    /* 忽略读取失败 */
  }
  return 'ask'
}

export const closeBehavior = ref<CloseBehavior>(readStored())
export const closePromptVisible = ref(false)

let listening = false

export function setCloseBehavior(mode: CloseBehavior) {
  closeBehavior.value = mode
  try {
    localStorage.setItem(STORAGE_KEY, mode)
  } catch {
    /* 忽略写入失败 */
  }
  if (isDesktop()) {
    void import('@tauri-apps/api/core')
      .then(({ invoke }) => invoke('set_close_behavior', { mode }))
      .catch((err) => console.warn('[window] 同步关闭行为失败', err))
  }
}

export async function initWindowBehavior() {
  if (!isDesktop()) return

  try {
    const { invoke } = await import('@tauri-apps/api/core')
    await invoke('set_close_behavior', { mode: closeBehavior.value })
  } catch (err) {
    console.warn('[window] 初始化关闭行为失败', err)
  }

  if (listening) return
  listening = true

  try {
    const { listen } = await import('@tauri-apps/api/event')
    await listen('app://close-requested', () => {
      closePromptVisible.value = true
    })
  } catch (err) {
    console.warn('[window] 监听关闭事件失败', err)
  }
}

/** 用户在关闭确认里做出选择；remember 表示同时记住偏好 */
export async function resolveClose(choice: 'tray' | 'quit', remember: boolean) {
  closePromptVisible.value = false
  if (remember) setCloseBehavior(choice)

  if (!isDesktop()) return
  try {
    const { invoke } = await import('@tauri-apps/api/core')
    await invoke('apply_close_choice', { choice })
  } catch (err) {
    console.error('[window] 应用关闭选择失败', err)
  }
}

export function cancelClosePrompt() {
  closePromptVisible.value = false
}
