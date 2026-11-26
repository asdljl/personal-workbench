import { open } from '@tauri-apps/plugin-shell'
import { isTauriRuntime } from '../data/sqlite'

/** 没写协议的地址默认按 https 处理 */
export function normalizeExternalUrl(raw: string): string {
  return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
}

/** 桌面端用系统默认浏览器打开外链，浏览器预览时退回新标签页 */
export async function openExternal(raw: string): Promise<boolean> {
  const url = normalizeExternalUrl(raw.trim())
  if (!/^https?:\/\//i.test(url)) return false
  try {
    if (isTauriRuntime()) {
      await open(url)
    } else {
      const win = window.open(url, '_blank', 'noopener,noreferrer')
      if (!win) return false
    }
    return true
  } catch {
    return false
  }
}
