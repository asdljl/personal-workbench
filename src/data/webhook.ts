import { isTauriRuntime } from './sqlite'

/**
 * 提醒 Webhook 推送。
 * 桌面端走 tauri-plugin-http（不受 CORS 限制，可推到内网/自建服务），
 * 浏览器预览退回 fetch（要求目标服务允许跨域）。
 */

export interface WebhookTaskInfo {
  id: string
  name: string
  dueAt: string | null
  status: string
}

export interface WebhookActivityInfo {
  id: string
  name: string
}

export interface WebhookReminderInfo {
  id: string
  type: string
  remindAt: string
}

export interface WebhookPayload {
  event: 'reminder.triggered' | 'test'
  sentAt: string
  app: { name: string; version: string }
  task?: WebhookTaskInfo | null
  activity?: WebhookActivityInfo | null
  reminder?: WebhookReminderInfo | null
  message: string
}

export class WebhookError extends Error {}

export async function postWebhook(url: string, payload: WebhookPayload): Promise<void> {
  const target = url.trim()
  if (!/^https?:\/\/[^\s]+$/i.test(target)) {
    throw new WebhookError('Webhook 地址需要以 http:// 或 https:// 开头')
  }

  const body = JSON.stringify(payload)
  const init: RequestInit = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
  }

  try {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core')
      await invoke('post_webhook', { url: target, payload })
      return
    }
    const response = await fetch(target, init)
    if (!response.ok) throw new WebhookError(`对方返回 HTTP ${response.status}`)
  } catch (err) {
    if (err instanceof WebhookError) throw err
    const message =
      err instanceof Error
        ? err.message
        : typeof err === 'string'
          ? err
          : (() => {
              try {
                return JSON.stringify(err)
              } catch {
                return '请求失败'
              }
            })()
    console.warn('[webhook] 请求失败', err)
    throw new WebhookError(message)
  }
}

export function buildTestPayload(): WebhookPayload {
  return {
    event: 'test',
    sentAt: new Date().toISOString(),
    app: { name: '个人工作台', version: 'test' },
    task: { id: 'task_demo', name: '预约页配置', dueAt: new Date(Date.now() + 3600000).toISOString(), status: 'todo' },
    activity: { id: 'act_demo', name: '春日狂欢活动' },
    reminder: { id: 'rem_demo', type: 'due', remindAt: new Date().toISOString() },
    message: '这是一条来自个人工作台的测试消息',
  }
}
