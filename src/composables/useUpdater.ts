import { reactive } from 'vue'
import type { Update } from '@tauri-apps/plugin-updater'
import { nowISO } from '../utils/date'

/**
 * 自动更新：检查 → 下载 → 安装 → 重启。
 * 仅在 Tauri 桌面环境可用；浏览器预览如实标记为 unsupported，不做假按钮。
 */

export type UpdatePhase =
  | 'idle'
  | 'checking'
  | 'available'
  | 'uptodate'
  | 'downloading'
  | 'ready'
  | 'error'
  | 'unsupported'

export const updateState = reactive({
  phase: 'idle' as UpdatePhase,
  currentVersion: '',
  latestVersion: '',
  notes: '',
  progress: 0,
  downloaded: 0,
  total: 0,
  error: '',
  checkedAt: null as string | null,
})

let pending: Update | null = null

export const isDesktopRuntime = () =>
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window

export async function loadCurrentVersion() {
  if (!isDesktopRuntime()) {
    updateState.phase = 'unsupported'
    updateState.currentVersion = '浏览器预览'
    return
  }
  try {
    const { getVersion } = await import('@tauri-apps/api/app')
    updateState.currentVersion = await getVersion()
  } catch (err) {
    console.warn('[updater] 读取版本失败', err)
    updateState.currentVersion = '未知'
  }
}

export async function checkForUpdate() {
  if (!isDesktopRuntime()) {
    updateState.phase = 'unsupported'
    return
  }
  if (updateState.phase === 'checking' || updateState.phase === 'downloading') return

  updateState.phase = 'checking'
  updateState.error = ''

  try {
    const { check } = await import('@tauri-apps/plugin-updater')
    const update = await check()
    updateState.checkedAt = nowISO()

    if (!update) {
      pending = null
      updateState.latestVersion = ''
      updateState.notes = ''
      updateState.phase = 'uptodate'
      return
    }

    pending = update
    updateState.latestVersion = update.version
    updateState.notes = update.body ?? ''
    updateState.phase = 'available'
  } catch (err) {
    updateState.phase = 'error'
    updateState.error = err instanceof Error ? err.message : String(err)
  }
}

export async function downloadAndInstall() {
  if (!pending) return

  updateState.phase = 'downloading'
  updateState.progress = 0
  updateState.downloaded = 0
  updateState.total = 0
  updateState.error = ''

  try {
    await pending.downloadAndInstall((event) => {
      switch (event.event) {
        case 'Started':
          updateState.total = event.data.contentLength ?? 0
          break
        case 'Progress':
          updateState.downloaded += event.data.chunkLength
          updateState.progress = updateState.total
            ? Math.min(99, Math.round((updateState.downloaded / updateState.total) * 100))
            : Math.min(95, updateState.progress + 1)
          break
        case 'Finished':
          updateState.progress = 100
          break
      }
    })

    updateState.phase = 'ready'
    const { relaunch } = await import('@tauri-apps/plugin-process')
    await relaunch()
  } catch (err) {
    updateState.phase = 'error'
    updateState.error = err instanceof Error ? err.message : String(err)
  }
}

export function resetUpdateState() {
  pending = null
  updateState.phase = 'idle'
  updateState.latestVersion = ''
  updateState.notes = ''
  updateState.error = ''
  updateState.progress = 0
}
