import { reactive } from 'vue'
import type { ActivityStatus, TaskStatus } from '../types'

export type PageKey = 'dashboard' | 'businesses' | 'activities' | 'tasks' | 'reminders' | 'settings'

export type DrawerType = 'activity' | 'task' | 'business' | 'template' | 'definition'

export interface DrawerRef {
  key: string
  type: DrawerType
  id: string | null
  mode: 'create' | 'edit' | 'view'
  /** 打开该抽屉的触发元素，关闭后归还焦点 */
  returnTo?: string
  payload?: Record<string, unknown>
}

export interface TaskFilterState {
  quick: 'all' | 'pending' | 'today' | 'upcoming' | 'overdue' | 'done'
  status: TaskStatus | 'all'
  activityId: string | null
  businessId: string | null
  keyword: string
}

export interface ActivityFilterState {
  keyword: string
  businessId: string | null
  status: ActivityStatus | 'all'
  range: 'all' | '7d' | '30d' | '90d'
  /** 只看某一天（YYYY-MM-DD），由首页日历点击带入 */
  date: string | null
}

export const nav = reactive({
  page: 'dashboard' as PageKey,
  drawerStack: [] as DrawerRef[],
  closingKey: null as string | null,
  taskFilter: {
    quick: 'all',
    status: 'all',
    activityId: null,
    businessId: null,
    keyword: '',
  } as TaskFilterState,
  activityFilter: {
    keyword: '',
    businessId: null,
    status: 'all',
    range: 'all',
    date: null,
  } as ActivityFilterState,
  reminderTab: 'today' as 'today' | 'upcoming' | 'overdue' | 'history',
  businessDetailId: null as string | null,
})

export function go(page: PageKey) {
  nav.page = page
}

export function goTasks(patch: Partial<TaskFilterState> = {}) {
  nav.taskFilter = { quick: 'all', status: 'all', activityId: null, businessId: null, keyword: '', ...patch }
  nav.page = 'tasks'
}

export function goActivities(patch: Partial<ActivityFilterState> = {}) {
  nav.activityFilter = {
    keyword: '',
    businessId: null,
    status: 'all',
    range: 'all',
    date: null,
    ...patch,
  }
  nav.page = 'activities'
}

export function goReminders(tab: 'today' | 'upcoming' | 'overdue' | 'history' = 'today') {
  nav.reminderTab = tab
  nav.page = 'reminders'
}

export function openDrawer(ref: Omit<DrawerRef, 'key'>) {
  const key = `${ref.type}-${ref.id ?? 'new'}-${Date.now()}-${nav.drawerStack.length}`
  nav.drawerStack.push({ ...ref, key })
}

/** 播放 200ms 退出动效后再出栈，保证关闭手感与 UI 规范一致 */
export function closeDrawer() {
  const top = nav.drawerStack[nav.drawerStack.length - 1]
  if (!top || nav.closingKey) return
  nav.closingKey = top.key
  window.setTimeout(() => {
    if (nav.drawerStack[nav.drawerStack.length - 1]?.key === top.key) {
      nav.drawerStack.pop()
    }
    nav.closingKey = null
    if (top.returnTo) {
      requestAnimationFrame(() => {
        document.querySelector<HTMLElement>(`[data-focus-key="${top.returnTo}"]`)?.focus()
      })
    }
  }, 200)
}

export function closeAllDrawers() {
  nav.closingKey = null
  nav.drawerStack = []
}

/** 创建成功后直接用详情替换创建抽屉，避免闪回列表 */
export function replaceTopDrawer(ref: Omit<DrawerRef, 'key'>) {
  nav.closingKey = null
  nav.drawerStack.pop()
  openDrawer(ref)
}

export const openActivity = (id: string, mode: 'view' | 'edit' = 'view') =>
  openDrawer({ type: 'activity', id, mode })

export const openTask = (id: string, mode: 'view' | 'edit' = 'view') =>
  openDrawer({ type: 'task', id, mode })

export const openBusiness = (id: string, mode: 'view' | 'edit' = 'view') =>
  openDrawer({ type: 'business', id, mode })

export const newActivity = (businessId: string | null = null) =>
  openDrawer({ type: 'activity', id: null, mode: 'create', payload: { businessId } })

export const newTask = (activityId: string | null = null) =>
  openDrawer({ type: 'task', id: null, mode: 'create', payload: { activityId } })

export const newBusiness = () => openDrawer({ type: 'business', id: null, mode: 'create' })

export const editTemplate = (id: string | null) => openDrawer({ type: 'template', id, mode: id ? 'edit' : 'create' })

export const editDefinition = (id: string | null) =>
  openDrawer({ type: 'definition', id, mode: id ? 'edit' : 'create' })
