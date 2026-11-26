import { readonly, ref } from 'vue'

/**
 * 桌面通知能力探测。
 * Tauri 环境使用官方 notification 插件；浏览器预览环境退化到 Web Notification。
 * 任何情况下都如实返回授权状态，不谎报已启用（PRD 2.1 / 7）。
 */

export type PermissionState = 'granted' | 'denied' | 'default' | 'unsupported'

const permission = ref<PermissionState>('default')
const channel = ref<'tauri' | 'web' | 'none'>('none')
const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window

export const notificationPermission = readonly(permission)
export const notificationChannel = readonly(channel)

async function loadTauriApi() {
  const mod = await import('@tauri-apps/plugin-notification')
  return mod
}

export async function refreshPermission() {
  if (isTauri) {
    try {
      const { isPermissionGranted } = await loadTauriApi()
      const granted = await isPermissionGranted()
      channel.value = 'tauri'
      permission.value = granted ? 'granted' : 'default'
      return permission.value
    } catch {
      channel.value = 'none'
      permission.value = 'unsupported'
      return permission.value
    }
  }

  if (typeof Notification === 'undefined') {
    channel.value = 'none'
    permission.value = 'unsupported'
    return permission.value
  }
  channel.value = 'web'
  permission.value = Notification.permission as PermissionState
  return permission.value
}

export async function requestPermission(): Promise<PermissionState> {
  if (isTauri) {
    try {
      const { isPermissionGranted, requestPermission: request } = await loadTauriApi()
      if (await isPermissionGranted()) {
        channel.value = 'tauri'
        permission.value = 'granted'
        return 'granted'
      }
      const result = await request()
      channel.value = 'tauri'
      permission.value = result === 'granted' ? 'granted' : 'denied'
      return permission.value
    } catch {
      channel.value = 'none'
      permission.value = 'unsupported'
      return 'unsupported'
    }
  }

  if (typeof Notification === 'undefined') return 'unsupported'
  channel.value = 'web'
  const result = await Notification.requestPermission()
  permission.value = result as PermissionState
  return permission.value
}

export async function sendDesktopNotification(title: string, body: string) {
  if (permission.value !== 'granted') return false
  try {
    if (isTauri) {
      const { sendNotification } = await loadTauriApi()
      await sendNotification({ title, body })
      return true
    }
    new Notification(title, { body })
    return true
  } catch (err) {
    console.warn('[notification] 发送失败', err)
    return false
  }
}

export const notificationSupported = computedSupport()

function computedSupport() {
  return isTauri || typeof Notification !== 'undefined'
}
