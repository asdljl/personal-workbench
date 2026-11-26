import { reactive } from 'vue'

export type ToastKind = 'success' | 'error' | 'warning' | 'info'

export interface ToastItem {
  id: number
  kind: ToastKind
  title: string
  description?: string
}

export const toasts = reactive<ToastItem[]>([])

let seq = 0

export function toast(kind: ToastKind, title: string, description?: string) {
  const id = ++seq
  toasts.push({ id, kind, title, description })
  window.setTimeout(() => dismiss(id), kind === 'error' ? 4200 : 2800)
  return id
}

export function dismiss(id: number) {
  const index = toasts.findIndex((t) => t.id === id)
  if (index >= 0) toasts.splice(index, 1)
}

export const toastSuccess = (title: string, description?: string) => toast('success', title, description)
export const toastError = (title: string, description?: string) => toast('error', title, description)
export const toastWarning = (title: string, description?: string) => toast('warning', title, description)
