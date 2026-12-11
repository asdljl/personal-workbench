import { computed, reactive, ref, watch } from 'vue'
import type {
  Activity,
  ActivityStatusDef,
  ActivityTask,
  AppNotification,
  AttributeDefinition,
  AttributeTemplate,
  BusinessField,
  BusinessFieldType,
  BusinessFieldValue,
  BusinessStatus,
  Database,
  GameBusiness,
  ReminderDraft,
  ReminderPreference,
  ReminderStatus,
  ReminderType,
  StatusTone,
  TaskReminder,
  TaskStatus,
  TaskTemplate,
} from '../types'
import { createEmptyDatabase, initDatabase, persistDatabase, resetDatabase } from '../data/db'
import { postWebhook } from '../data/webhook'
import { addDays, dateKey, endOfDay, startOfDay } from '../utils/date'

const db = reactive<Database>(createEmptyDatabase())

/** 数据是否已从 SQLite（或预览环境的本地存储）加载完成 */
export const databaseReady = ref(false)

/** 启动引导：先读库再挂载界面，保证首屏统计就是真实数据 */
export async function initWorkspace(): Promise<Database> {
  const loaded = await initDatabase()
  Object.assign(db, loaded)
  databaseReady.value = true
  return db
}

/** 用户主动载入示例数据（空库首次使用时的引导入口，不会自动执行） */
export async function loadExampleData(): Promise<Database> {
  const seed = await resetDatabase()
  Object.assign(db, seed)
  return db
}

watch(db, (value) => persistDatabase(value as Database), { deep: true })

const uid = (prefix: string) =>
  `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`

const stamp = () => new Date().toISOString()

/* ------------------------------------------------------------------ *
 * 时钟：让“按时间推导”的状态与倒计时随当前时间自动刷新
 * ------------------------------------------------------------------ */

/** 全局时间刻度；activityState / 统计 / 倒计时都读它，时间一到会自动重算 */
export const nowTick = ref(Date.now())

/** 手动校准时间刻度（供启动、回到前台、测试使用） */
export function refreshClock(value: number = Date.now()) {
  nowTick.value = value
}

let clockTimer: ReturnType<typeof setInterval> | null = null

/** 启动定时刷新；应用挂载后调用一次，重复调用无副作用 */
export function startClock(intervalMs = 30_000) {
  if (typeof window === 'undefined' || clockTimer !== null) return
  clockTimer = window.setInterval(() => refreshClock(), intervalMs)
  // 睡眠/切换标签页后定时器会被节流，回到前台时立即校准一次
  const sync = () => refreshClock()
  window.addEventListener('focus', sync)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') sync()
  })
}

/* ------------------------------------------------------------------ *
 * 基础查询
 * ------------------------------------------------------------------ */

export const state = db

export const activeBusinesses = computed(() =>
  db.businesses.filter((b) => b.status === 'active').sort((a, b) => a.name.localeCompare(b.name, 'zh')),
)

export const allBusinesses = computed(() =>
  [...db.businesses].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'active' ? -1 : 1
    return a.name.localeCompare(b.name, 'zh')
  }),
)

export const visibleActivities = computed(() => db.activities.filter((a) => a.status !== 'archived'))

export function businessById(id: string | null | undefined): GameBusiness | undefined {
  return id ? db.businesses.find((b) => b.id === id) : undefined
}

export function activityById(id: string | null | undefined): Activity | undefined {
  return id ? db.activities.find((a) => a.id === id) : undefined
}

export function taskById(id: string | null | undefined): ActivityTask | undefined {
  return id ? db.tasks.find((t) => t.id === id) : undefined
}

export function tasksOfActivity(activityId: string): ActivityTask[] {
  return db.tasks.filter((t) => t.activityId === activityId && !t.archivedAt)
}

export function remindersOfTask(taskId: string): TaskReminder[] {
  return db.reminders
    .filter((r) => r.taskId === taskId)
    .sort((a, b) => new Date(a.remindAt).getTime() - new Date(b.remindAt).getTime())
}

export function logsOfTask(taskId: string): typeof db.logs {
  return db.logs
    .filter((l) => l.taskId === taskId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
}

export function attributeValuesOf(activityId: string) {
  return db.activityAttributeValues.filter((v) => v.activityId === activityId)
}

export function definitionsOfTemplate(templateId: string | null): AttributeDefinition[] {
  if (!templateId) return []
  const tpl = db.attributeTemplates.find((t) => t.id === templateId)
  if (!tpl) return []
  return tpl.definitionIds
    .map((id) => db.attributeDefinitions.find((d) => d.id === id))
    .filter((d): d is AttributeDefinition => Boolean(d))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'zh'))
}

/** 多个属性模板按顺序组合字段，同 ID 的字段只保留一次 */
export function definitionsOfTemplates(templateIds: string[]): AttributeDefinition[] {
  if (!templateIds?.length) return []
  const seen = new Set<string>()
  const result: AttributeDefinition[] = []
  for (const id of templateIds) {
    for (const def of definitionsOfTemplate(id)) {
      if (seen.has(def.id)) continue
      seen.add(def.id)
      result.push(def)
    }
  }
  return result
}

export function templatesForBusiness(businessId: string | null): TaskTemplate[] {
  return db.taskTemplates.filter(
    (t) =>
      t.status === 'active' &&
      (t.scope === 'global' || (businessId ? t.businessId === businessId : false)),
  )
}

/* ------------------------------------------------------------------ *
 * 状态推导
 * ------------------------------------------------------------------ */

export function isOverdue(task: ActivityTask): boolean {
  if (task.status === 'done' || task.status === 'cancelled') return false
  // 读时间刻度：逾期状态也会随时间自动刷新
  return Boolean(task.dueAt && new Date(task.dueAt).getTime() < nowTick.value)
}

export type DisplayStatus = TaskStatus | 'overdue'

export function displayStatus(task: ActivityTask): DisplayStatus {
  return isOverdue(task) ? 'overdue' : task.status
}

export const TASK_STATUS_LABEL: Record<DisplayStatus, string> = {
  todo: '待开始',
  doing: '进行中',
  done: '已完成',
  cancelled: '已取消',
  overdue: '已逾期',
}

/* ---- 活动状态（可在配置中心增删改，内置项不可删） ---- */

export const activityStatuses = computed(() =>
  [...db.activityStatuses].sort((a, b) => a.sortOrder - b.sortOrder),
)

/** 可选状态（归档不参与手动选择） */
export const selectableActivityStatuses = computed(() =>
  activityStatuses.value.filter((s) => s.key !== 'archived'),
)

export function statusMeta(key: string): { label: string; tone: StatusTone } {
  const found = db.activityStatuses.find((s) => s.key === key)
  return found ? { label: found.label, tone: found.tone } : { label: key || '未设置', tone: 'gray' }
}

export function statusLabel(key: string) {
  return statusMeta(key).label
}

/** 活动各类时间窗口（总周期 + 开发 / 测试 / 上线阶段） */
export interface ActivityTimeWindows {
  startAt: string | null
  endAt: string | null
  devStartAt: string | null
  devEndAt: string | null
  testStartAt: string | null
  testEndAt: string | null
  onlineStartAt: string | null
  onlineEndAt: string | null
}

function toMs(v: string | null): number | null {
  if (!v) return null
  const t = new Date(v).getTime()
  return Number.isNaN(t) ? null : t
}

/** 判断时间点是否落在 [start, end] 内；null 表示该侧无边界 */
function inWindow(nowMs: number, start: number | null, end: number | null): boolean {
  if (start !== null && nowMs < start) return false
  if (end !== null && nowMs > end) return false
  return true
}

/**
 * 按时间窗口推导活动状态（纯函数，传入 now 便于测试）。
 * - 配置了阶段时间：筹备中 → 开发中 → 测试中 → 上线中 → 已下线
 *   - 阶段只填开始时间时，默认延续到下一阶段开始（开发→测试→上线），再以总周期结束时间兜底
 *   - 阶段之间存在空档时，保持已开启的最靠后阶段
 * - 仅配置总周期：筹备中 / 进行中 / 已结束
 */
export function deriveStatusFromTimes(w: ActivityTimeWindows, now: Date = new Date()): string {
  const nowMs = now.getTime()
  const hasPhases = !!(
    w.devStartAt ||
    w.devEndAt ||
    w.testStartAt ||
    w.testEndAt ||
    w.onlineStartAt ||
    w.onlineEndAt
  )

  if (hasPhases) {
    const totalEnd = toMs(w.endAt)
    const onlineStart = toMs(w.onlineStartAt)
    const onlineEnd = toMs(w.onlineEndAt) ?? totalEnd
    const testStart = toMs(w.testStartAt)
    const testEnd = toMs(w.testEndAt) ?? onlineStart
    const devStart = toMs(w.devStartAt)
    const devEnd = toMs(w.devEndAt) ?? testStart

    // 命中阶段窗口优先（窗口重叠时按 上线 > 测试 > 开发）
    if (inWindow(nowMs, onlineStart, onlineEnd)) return 'online'
    if (inWindow(nowMs, testStart, testEnd)) return 'testing'
    if (inWindow(nowMs, devStart, devEnd)) return 'developing'

    const phaseEnds = [onlineEnd, testEnd, devEnd].filter((v): v is number => v !== null)
    const lastPhaseEnd = phaseEnds.length ? Math.max(...phaseEnds) : null
    if (lastPhaseEnd !== null && nowMs > lastPhaseEnd) return 'offline'
    if (totalEnd !== null && nowMs > totalEnd) return 'offline'

    const phaseStarts = [devStart, testStart, onlineStart].filter((v): v is number => v !== null)
    const firstPhaseStart = phaseStarts.length ? Math.min(...phaseStarts) : null
    if (firstPhaseStart !== null && nowMs < firstPhaseStart) return 'planning'

    // 阶段间隙：展示已开启的最靠后阶段
    if (onlineStart !== null && nowMs >= onlineStart) return 'online'
    if (testStart !== null && nowMs >= testStart) return 'testing'
    if (devStart !== null && nowMs >= devStart) return 'developing'
    return 'planning'
  }

  const start = toMs(w.startAt)
  const end = toMs(w.endAt)
  if (start !== null && nowMs < start) return 'planning'
  if (end !== null && nowMs > end) return 'ended'
  if (start === null && end === null) return 'planning'
  return 'ongoing'
}

/**
 * 展示用状态：手动指定优先；自动模式按当前时间实时推导。
 * 读取全局时间刻度 nowTick，因此页面无需刷新即可在阶段切换时自动更新。
 */
export function activityState(activity: Activity): string {
  if (!activity.statusAuto) return activity.status
  if (activity.status === 'archived' || activity.status === 'cancelled') return activity.status
  return deriveStatusFromTimes(activity, new Date(nowTick.value))
}

export interface ActivityStatusInput {
  key: string
  label: string
  tone: StatusTone
}

export function createActivityStatus(input: ActivityStatusInput): ActivityStatusDef {
  const key = input.key.trim() || `custom_${Date.now().toString(36)}`
  const item: ActivityStatusDef = {
    id: uid('as'),
    key: db.activityStatuses.some((s) => s.key === key) ? `${key}_${Date.now().toString(36)}` : key,
    label: input.label.trim() || '新状态',
    tone: input.tone,
    system: false,
    sortOrder: Math.max(0, ...db.activityStatuses.map((s) => s.sortOrder)) + 1,
    createdAt: stamp(),
    updatedAt: stamp(),
  }
  db.activityStatuses.push(item)
  return item
}

export function updateActivityStatus(
  id: string,
  patch: Partial<Pick<ActivityStatusDef, 'label' | 'tone' | 'sortOrder'>>,
) {
  const item = db.activityStatuses.find((s) => s.id === id)
  if (!item) return
  Object.assign(item, patch)
  item.updatedAt = stamp()
}

/** 删除自定义状态；内置或仍被活动使用时拒绝 */
export function deleteActivityStatus(id: string): { ok: boolean; reason?: string } {
  const item = db.activityStatuses.find((s) => s.id === id)
  if (!item) return { ok: false, reason: '状态不存在' }
  if (item.system) return { ok: false, reason: '内置状态不能删除，可修改文案与颜色' }
  const used = db.activities.filter((a) => a.status === item.key).length
  if (used > 0) return { ok: false, reason: `还有 ${used} 个活动在用这个状态` }
  db.activityStatuses = db.activityStatuses.filter((s) => s.id !== id)
  return { ok: true }
}

/* ---- 业务自定义字段 ---- */

export const businessFields = computed(() =>
  [...db.businessFields].sort((a, b) => a.sortOrder - b.sortOrder),
)

export interface BusinessFieldInput {
  name: string
  key: string
  type: BusinessFieldType
  options: string[]
  required: boolean
}

function normalizeFieldKey(key: string) {
  return key
    .trim()
    .replace(/[^a-zA-Z0-9_]/g, '')
    .replace(/^[0-9]/, '')
}

export function createBusinessField(input: BusinessFieldInput): BusinessField {
  const baseKey = normalizeFieldKey(input.key) || `field${Date.now().toString(36)}`
  let key = baseKey
  let suffix = 1
  while (db.businessFields.some((f) => f.key === key)) key = `${baseKey}${suffix++}`
  const item: BusinessField = {
    id: uid('bf'),
    name: input.name.trim() || '新字段',
    key,
    type: input.type,
    options: input.options,
    required: input.required,
    sortOrder: Math.max(0, ...db.businessFields.map((f) => f.sortOrder)) + 1,
    createdAt: stamp(),
    updatedAt: stamp(),
  }
  db.businessFields.push(item)
  return item
}

export function updateBusinessField(id: string, input: BusinessFieldInput) {
  const item = db.businessFields.find((f) => f.id === id)
  if (!item) return
  item.name = input.name.trim() || item.name
  item.type = input.type
  item.options = input.options
  item.required = input.required
  item.updatedAt = stamp()
}

export function deleteBusinessField(id: string) {
  db.businessFields = db.businessFields.filter((f) => f.id !== id)
  db.businessFieldValues = db.businessFieldValues.filter((v) => v.fieldId !== id)
}

export function businessFieldValuesOf(businessId: string): Record<string, BusinessFieldValue['value']> {
  const result: Record<string, BusinessFieldValue['value']> = {}
  for (const value of db.businessFieldValues) {
    if (value.businessId === businessId) result[value.fieldId] = value.value
  }
  return result
}

function syncBusinessFieldValues(
  businessId: string,
  values: Record<string, BusinessFieldValue['value']> | undefined,
) {
  if (!values) return
  for (const [fieldId, value] of Object.entries(values)) {
    const existing = db.businessFieldValues.find(
      (v) => v.businessId === businessId && v.fieldId === fieldId,
    )
    const empty = value === null || value === '' || value === undefined
    if (existing) {
      if (empty) {
        db.businessFieldValues = db.businessFieldValues.filter((v) => v.id !== existing.id)
      } else {
        existing.value = value
        existing.updatedAt = stamp()
      }
      continue
    }
    if (empty) continue
    db.businessFieldValues.push({
      id: uid('bfv'),
      businessId,
      fieldId,
      value,
      createdAt: stamp(),
      updatedAt: stamp(),
    })
  }
}

export function nextReminder(taskId: string): TaskReminder | undefined {
  const now = Date.now()
  return remindersOfTask(taskId)
    .filter((r) => r.status === 'pending' && new Date(r.remindAt).getTime() >= now)
    .sort((a, b) => new Date(a.remindAt).getTime() - new Date(b.remindAt).getTime())[0]
}

export function activityProgress(activityId: string) {
  const tasks = tasksOfActivity(activityId).filter((t) => t.status !== 'cancelled')
  const done = tasks.filter((t) => t.status === 'done').length
  const total = tasks.length
  return { done, total, percent: total === 0 ? 0 : Math.round((done / total) * 100) }
}

/* ------------------------------------------------------------------ *
 * 统计（首页指标口径见 PRD 第 9 节）
 * ------------------------------------------------------------------ */

export const stats = computed(() => {
  const now = new Date(nowTick.value)
  const tasks = db.tasks.filter((t) => !t.archivedAt)
  const pending = tasks.filter((t) => t.status !== 'done' && t.status !== 'cancelled')
  const todayDue = pending.filter((t) => t.dueAt && dateKey(t.dueAt) === dateKey(now))
  const todayStart = pending.filter((t) => t.startAt && dateKey(t.startAt) === dateKey(now))
  const todayTodo = Array.from(new Set([...todayDue, ...todayStart]))

  const overdue = pending.filter((t) => isOverdue(t))

  const activeStates = new Set(['ongoing', 'developing', 'testing', 'online'])
  const ongoingActivities = db.activities.filter((a) => activeStates.has(activityState(a)))

  const periodStart = addDays(startOfDay(now), -6)
  const periodTasks = tasks.filter((t) => {
    if (t.status === 'cancelled') return false
    const ref = t.dueAt ?? t.createdAt
    return new Date(ref).getTime() >= periodStart.getTime()
  })
  const periodDone = periodTasks.filter((t) => t.status === 'done')
  const rate = periodTasks.length === 0 ? 0 : Math.round((periodDone.length / periodTasks.length) * 100)

  return {
    businesses: activeBusinesses.value.length,
    activities: db.activities.filter((a) => a.status !== 'archived').length,
    ongoing: ongoingActivities.length,
    pending: pending.length,
    todayTodo: todayTodo.length,
    overdue: overdue.length,
    completionRate: rate,
    periodDone: periodDone.length,
    periodTotal: periodTasks.length,
  }
})

/** 近 7 天新增 / 完成任务趋势 */
export const weekTrend = computed(() => {
  const days: { label: string; created: number; done: number; date: Date }[] = []
  for (let i = 6; i >= 0; i--) {
    const d = startOfDay(addDays(new Date(nowTick.value), -i))
    const next = endOfDay(d)
    const inDay = (iso: string | null) => {
      if (!iso) return false
      const t = new Date(iso).getTime()
      return t >= d.getTime() && t <= next.getTime()
    }
    days.push({
      label: ['日', '一', '二', '三', '四', '五', '六'][d.getDay()],
      created: db.tasks.filter((t) => inDay(t.createdAt)).length,
      done: db.tasks.filter((t) => t.completedAt && inDay(t.completedAt)).length,
      date: d,
    })
  }
  return days
})

export const todayTaskList = computed(() => {
  const today = dateKey(new Date(nowTick.value))
  return db.tasks
    .filter(
      (t) =>
        !t.archivedAt &&
        t.status !== 'done' &&
        t.status !== 'cancelled' &&
        ((t.dueAt && dateKey(t.dueAt) === today) || (t.startAt && dateKey(t.startAt) === today)),
    )
    .sort((a, b) => {
      const at = a.dueAt ? new Date(a.dueAt).getTime() : Number.MAX_SAFE_INTEGER
      const bt = b.dueAt ? new Date(b.dueAt).getTime() : Number.MAX_SAFE_INTEGER
      return at - bt
    })
})

export const upcomingActivities = computed(() =>
  db.activities
    .filter((a) => {
      const shown = activityState(a)
      if (shown === 'archived' || shown === 'cancelled') return false
      return !a.endAt || new Date(a.endAt).getTime() >= nowTick.value
    })
    .sort((a, b) => {
      const at = a.startAt ? new Date(a.startAt).getTime() : Number.MAX_SAFE_INTEGER
      const bt = b.startAt ? new Date(b.startAt).getTime() : Number.MAX_SAFE_INTEGER
      return at - bt
    })
    .slice(0, 3),
)

/* ------------------------------------------------------------------ *
 * 阶段倒计时 / 近期阶段列表（首页展示）
 * ------------------------------------------------------------------ */

/** “即将…”列表的默认观察窗口（天） */
export const PHASE_SOON_DAYS = 14

export type ActivityPhaseKey = 'dev' | 'test' | 'online'

export const PHASE_LABEL: Record<ActivityPhaseKey, string> = {
  dev: '开发',
  test: '测试',
  online: '上线',
}

export interface PhaseRange {
  startAt: string | null
  endAt: string | null
}

/**
 * 活动的阶段区间。
 * 老数据没有阶段时间时，把总周期的开始/结束当作上线起止，倒计时依然可用。
 */
export function phaseRanges(a: Activity): Record<ActivityPhaseKey, PhaseRange> {
  const hasPhases = !!(a.devStartAt || a.testStartAt || a.onlineStartAt)
  const legacy = !hasPhases
  return {
    dev: { startAt: a.devStartAt, endAt: a.devEndAt },
    test: { startAt: a.testStartAt, endAt: a.testEndAt },
    online: {
      startAt: a.onlineStartAt ?? (legacy ? a.startAt : null),
      endAt: a.onlineEndAt ?? a.endAt,
    },
  }
}

/** 按自然日算差：今天为 0、明天为 1、已过期 -n */
export function daysUntil(target: string | null, from: Date = new Date(nowTick.value)): number | null {
  if (!target) return null
  const t = new Date(target)
  if (Number.isNaN(t.getTime())) return null
  return Math.round((startOfDay(t).getTime() - startOfDay(from).getTime()) / 86400000)
}

function phaseTrackedActivities(): Activity[] {
  return db.activities.filter((a) => {
    const shown = activityState(a)
    return shown !== 'archived' && shown !== 'cancelled'
  })
}

export interface PhaseCountdown {
  key: ActivityPhaseKey
  label: string
  /** 最近一次即将进入该阶段的时间；没有未来排期时为 null */
  at: string | null
  activityId: string | null
  activityName: string | null
  days: number | null
}

/** 距开发 / 测试 / 上线还有多少天（取最近一个未开始的活动阶段） */
export const phaseCountdowns = computed<PhaseCountdown[]>(() => {
  const nowMs = nowTick.value
  const list = phaseTrackedActivities()
  return (['dev', 'test', 'online'] as ActivityPhaseKey[]).map((key) => {
    let best: { activity: Activity; at: number } | null = null
    for (const a of list) {
      const at = phaseRanges(a)[key].startAt
      if (!at) continue
      const t = new Date(at).getTime()
      if (Number.isNaN(t) || t <= nowMs) continue
      if (!best || t < best.at) best = { activity: a, at: t }
    }
    const at = best ? new Date(best.at).toISOString() : null
    return {
      key,
      label: PHASE_LABEL[key],
      at,
      activityId: best?.activity.id ?? null,
      activityName: best?.activity.name ?? null,
      days: at ? daysUntil(at) : null,
    }
  })
})

export interface UpcomingPhaseItem {
  activityId: string
  name: string
  businessId: string | null
  /** 阶段时间点（测试开始 / 上线开始 / 上线结束） */
  at: string
  days: number
}

function upcomingPhaseItems(kind: 'test' | 'online' | 'offline', withinDays = PHASE_SOON_DAYS): UpcomingPhaseItem[] {
  const nowMs = nowTick.value
  const items: UpcomingPhaseItem[] = []
  for (const a of phaseTrackedActivities()) {
    const range = phaseRanges(a)
    const at = kind === 'test' ? range.test.startAt : kind === 'online' ? range.online.startAt : range.online.endAt
    if (!at) continue
    const t = new Date(at).getTime()
    if (Number.isNaN(t) || t < nowMs) continue
    const days = daysUntil(at)
    if (days === null || days > withinDays) continue
    items.push({ activityId: a.id, name: a.name, businessId: a.businessId, at, days })
  }
  return items
    .sort((x, y) => new Date(x.at).getTime() - new Date(y.at).getTime())
    .slice(0, 4)
}

/** 即将进入测试的活动（默认看未来 14 天） */
export const soonToTest = computed(() => upcomingPhaseItems('test'))

/** 即将上线的活动 */
export const soonToOnline = computed(() => upcomingPhaseItems('online'))

/** 即将下线的活动（上线结束时间临近） */
export const soonToOffline = computed(() => upcomingPhaseItems('offline'))

/** 当前正在进行的阶段（首页"当前阶段"看板） */
export type ActivePhaseKey = 'developing' | 'testing' | 'online'

export interface PhaseBoardItem {
  activityId: string
  name: string
  businessId: string | null
  /** 当前阶段的起止（缺结束时间时为 null） */
  startAt: string | null
  endAt: string | null
  /** 距阶段结束的自然日差：0 表示今天结束，负数表示已超过结束时间，null 表示未设结束时间 */
  daysLeft: number | null
}

export interface PhaseBoardColumn {
  key: ActivePhaseKey
  label: string
  items: PhaseBoardItem[]
}

const PHASE_BOARD_META: { key: ActivePhaseKey; label: string }[] = [
  { key: 'developing', label: '开发中' },
  { key: 'testing', label: '测试中' },
  { key: 'online', label: '上线中' },
]

/**
 * 按当前状态把活动分到 开发中 / 测试中 / 上线中 三列。
 * 只统计手动状态为归档/取消之外、且自动推导落在阶段内的活动；每列按阶段结束时间从近到远排序。
 */
export const phaseBoard = computed<PhaseBoardColumn[]>(() => {
  const grouped = new Map<string, PhaseBoardItem[]>()
  for (const a of phaseTrackedActivities()) {
    const shown = activityState(a)
    if (shown !== 'developing' && shown !== 'testing' && shown !== 'online') continue
    const ranges = phaseRanges(a)
    const win = shown === 'developing' ? ranges.dev : shown === 'testing' ? ranges.test : ranges.online
    const bucket = grouped.get(shown) ?? []
    bucket.push({
      activityId: a.id,
      name: a.name,
      businessId: a.businessId,
      startAt: win.startAt,
      endAt: win.endAt,
      daysLeft: daysUntil(win.endAt),
    })
    grouped.set(shown, bucket)
  }
  return PHASE_BOARD_META.map(({ key, label }) => ({
    key,
    label,
    items: (grouped.get(key) ?? []).sort((x, y) => {
      const xt = x.endAt ? new Date(x.endAt).getTime() : Number.MAX_SAFE_INTEGER
      const yt = y.endAt ? new Date(y.endAt).getTime() : Number.MAX_SAFE_INTEGER
      return xt - yt
    }),
  }))
})

/** 当前阶段活动的合计，用于卡片标题 */
export const phaseBoardTotal = computed(() =>
  phaseBoard.value.reduce((sum, col) => sum + col.items.length, 0),
)

/* ------------------------------------------------------------------ *
 * 提醒中心分组
 * ------------------------------------------------------------------ */

export type ReminderBucket = 'today' | 'upcoming' | 'overdue' | 'history'

export interface ReminderRow {
  reminder: TaskReminder
  task: ActivityTask
  activity?: Activity
  overdue: boolean
}

function reminderRows(filterFn: (row: ReminderRow) => boolean): ReminderRow[] {
  return db.reminders
    .map((reminder) => {
      const task = taskById(reminder.taskId)
      if (!task) return null
      const activity = activityById(task.activityId)
      return {
        reminder,
        task,
        activity,
        overdue: isOverdue(task),
      } as ReminderRow
    })
    .filter((row): row is ReminderRow => Boolean(row))
    .filter(filterFn)
    .sort((a, b) => new Date(a.reminder.remindAt).getTime() - new Date(b.reminder.remindAt).getTime())
}

export const reminderBuckets = computed(() => {
  const now = new Date()
  const today = dateKey(now)
  const windowEnd = addDays(now, db.preferences.upcomingWindowHours / 24)

  const todayRows = reminderRows(
    (r) =>
      r.reminder.status !== 'cancelled' &&
      r.reminder.status !== 'handled' &&
      dateKey(r.reminder.remindAt) === today,
  )
  const upcomingRows = reminderRows(
    (r) =>
      r.reminder.status === 'pending' &&
      new Date(r.reminder.remindAt).getTime() > endOfDay(now).getTime() &&
      new Date(r.reminder.remindAt).getTime() <= windowEnd.getTime(),
  )
  const overdueRows = reminderRows(
    (r) =>
      r.reminder.status !== 'cancelled' &&
      r.reminder.status !== 'handled' &&
      new Date(r.reminder.remindAt).getTime() < startOfDay(now).getTime(),
  )
  const historyRows = reminderRows(
    (r) => r.reminder.status === 'handled' || r.reminder.status === 'cancelled',
  )

  return {
    today: todayRows,
    upcoming: upcomingRows,
    overdue: overdueRows,
    history: historyRows.reverse(),
  }
})

export const unreadNotifications = computed(
  () => db.notifications.filter((n) => n.status === 'unread').length,
)

/* ------------------------------------------------------------------ *
 * 全局搜索
 * ------------------------------------------------------------------ */

export interface SearchResult {
  type: '业务' | '活动' | '任务'
  id: string
  title: string
  subtitle: string
}

export function searchAll(keyword: string): SearchResult[] {
  const q = keyword.trim().toLowerCase()
  if (!q) return []
  const hit = (text: string | null | undefined) => (text ?? '').toLowerCase().includes(q)
  const results: SearchResult[] = []

  db.businesses
    .filter((b) => hit(b.name) || hit(b.description))
    .forEach((b) =>
      results.push({ type: '业务', id: b.id, title: b.name, subtitle: b.description || '游戏业务' }),
    )
  db.activities
    .filter((a) => hit(a.name) || hit(a.description))
    .forEach((a) =>
      results.push({
        type: '活动',
        id: a.id,
        title: a.name,
        subtitle: businessById(a.businessId)?.name ?? '未归属业务',
      }),
    )
  db.tasks
    .filter((t) => !t.archivedAt && (hit(t.name) || hit(t.description)))
    .forEach((t) =>
      results.push({
        type: '任务',
        id: t.id,
        title: t.name,
        subtitle: activityById(t.activityId)?.name ?? '未知活动',
      }),
    )

  return results.slice(0, 12)
}

/* ------------------------------------------------------------------ *
 * 写操作：游戏业务
 * ------------------------------------------------------------------ */

export interface BusinessInput {
  name: string
  color: string
  iconUrl?: string | null
  description: string
  /** 自定义字段值：fieldId -> value */
  fieldValues?: Record<string, BusinessFieldValue['value']>
}

export function createBusiness(input: BusinessInput): GameBusiness {
  const item: GameBusiness = {
    id: uid('biz'),
    name: input.name.trim(),
    color: input.color,
    iconUrl: input.iconUrl?.trim() || null,
    description: input.description.trim(),
    status: 'active',
    archivedAt: null,
    createdAt: stamp(),
    updatedAt: stamp(),
  }
  db.businesses.unshift(item)
  syncBusinessFieldValues(item.id, input.fieldValues)
  return item
}

export function updateBusiness(id: string, input: BusinessInput) {
  const item = businessById(id)
  if (!item) return
  item.name = input.name.trim()
  item.color = input.color
  item.iconUrl = input.iconUrl?.trim() || null
  item.description = input.description.trim()
  item.updatedAt = stamp()
  syncBusinessFieldValues(id, input.fieldValues)
}

export function setBusinessStatus(id: string, status: BusinessStatus) {
  const item = businessById(id)
  if (!item) return
  item.status = status
  item.archivedAt = status === 'archived' ? stamp() : null
  item.updatedAt = stamp()
}

/* ------------------------------------------------------------------ *
 * 写操作：活动
 * ------------------------------------------------------------------ */

export interface ActivityInput {
  name: string
  businessId: string | null
  description: string
  /** 活动总周期 */
  startAt: string | null
  endAt: string | null
  /** 开发周期 */
  devStartAt?: string | null
  devEndAt?: string | null
  /** 测试周期 */
  testStartAt?: string | null
  testEndAt?: string | null
  /** 上线周期 */
  onlineStartAt?: string | null
  onlineEndAt?: string | null
  status: string
  /** 默认 true：按时间推导；手动选状态时传 false */
  statusAuto?: boolean
  /** 属性模板 ID 列表，可多选组合 */
  attributeTemplateIds?: string[]
  /** 兼容旧调用：未传 attributeTemplateIds 时作为单个模板使用 */
  attributeTemplateId?: string | null
}

function normalizedTemplateIds(input: Pick<ActivityInput, 'attributeTemplateIds' | 'attributeTemplateId'>): string[] {
  return [...new Set(input.attributeTemplateIds ?? (input.attributeTemplateId ? [input.attributeTemplateId] : []))]
}

export interface TaskGenerationSelection {
  templateId: string
  itemIds: string[]
}

export interface ActivityCreatePayload {
  activity: ActivityInput
  attributeValues: Record<string, string | number | string[] | null>
  selections: TaskGenerationSelection[]
}

function offsetDate(base: Date, offsetDays: number | null, time: string | null): string | null {
  if (offsetDays === null && !time) return null
  const target = addDays(base, offsetDays ?? 0)
  if (time) {
    const [h, m] = time.split(':').map(Number)
    target.setHours(h || 0, m || 0, 0, 0)
  }
  return target.toISOString()
}

function addLog(taskId: string, actionType: typeof db.logs[number]['actionType'], content: string) {
  db.logs.unshift({ id: uid('log'), taskId, actionType, content, createdAt: stamp(), updatedAt: stamp() })
}

function createReminder(taskId: string, remindAt: string, type: ReminderType): TaskReminder {
  const item: TaskReminder = {
    id: uid('rem'),
    taskId,
    remindAt,
    type,
    status: new Date(remindAt).getTime() <= Date.now() ? 'triggered' : 'pending',
    triggeredAt: new Date(remindAt).getTime() <= Date.now() ? remindAt : null,
    handledAt: null,
    createdAt: stamp(),
    updatedAt: stamp(),
  }
  db.reminders.push(item)
  return item
}

/** 自动补开始/截止提醒（同一时间点去重） */
function autoReminders(task: ActivityTask) {
  const existing = remindersOfTask(task.id).map((r) => new Date(r.remindAt).getTime())
  const prefs = db.preferences
  if (prefs.autoStartReminder && task.startAt && !existing.includes(new Date(task.startAt).getTime())) {
    createReminder(task.id, task.startAt, 'start')
  }
  if (prefs.autoDueReminder && task.dueAt && !existing.includes(new Date(task.dueAt).getTime())) {
    createReminder(task.id, task.dueAt, 'due')
  }
}

export function createActivity(payload: ActivityCreatePayload): Activity {
  const { activity, attributeValues, selections } = payload
  const templateIds = normalizedTemplateIds(activity)
  const item: Activity = {
    id: uid('act'),
    businessId: activity.businessId,
    name: activity.name.trim(),
    description: activity.description.trim(),
    startAt: activity.startAt,
    endAt: activity.endAt,
    devStartAt: activity.devStartAt ?? null,
    devEndAt: activity.devEndAt ?? null,
    testStartAt: activity.testStartAt ?? null,
    testEndAt: activity.testEndAt ?? null,
    onlineStartAt: activity.onlineStartAt ?? null,
    onlineEndAt: activity.onlineEndAt ?? null,
    status: activity.status,
    statusAuto: activity.statusAuto ?? true,
    attributeTemplateIds: templateIds,
    attributeTemplateId: templateIds[0] ?? null,
    archivedAt: null,
    createdAt: stamp(),
    updatedAt: stamp(),
  }
  db.activities.unshift(item)

  // 属性值
  for (const [definitionId, value] of Object.entries(attributeValues)) {
    if (value === null || value === '' || (Array.isArray(value) && value.length === 0)) continue
    db.activityAttributeValues.push({
      id: uid('aav'),
      activityId: item.id,
      definitionId,
      value,
      createdAt: stamp(),
      updatedAt: stamp(),
    })
  }

  // 从模板批量生成独立任务
  const base = activity.startAt ? new Date(activity.startAt) : new Date()
  for (const selection of selections) {
    const template = db.taskTemplates.find((t) => t.id === selection.templateId)
    if (!template) continue
    for (const itemId of selection.itemIds) {
      const tplItem = template.items.find((i) => i.id === itemId)
      if (!tplItem) continue
      const task: ActivityTask = {
        id: uid('task'),
        activityId: item.id,
        name: tplItem.name,
        description: tplItem.description,
        status: 'todo',
        startAt: offsetDate(base, tplItem.startOffsetDays, tplItem.startTime),
        dueAt: offsetDate(base, tplItem.dueOffsetDays, tplItem.dueTime),
        completedAt: null,
        notes: '',
        sourceTemplateId: template.id,
        sourceTemplateItemId: tplItem.id,
        archivedAt: null,
        createdAt: stamp(),
        updatedAt: stamp(),
      }
      db.tasks.push(task)
      addLog(task.id, 'create', `由模板「${template.name}」生成`)
      autoReminders(task)
    }
  }

  return item
}

export function updateActivity(id: string, activity: ActivityInput) {
  const item = activityById(id)
  if (!item) return
  const templateIds = normalizedTemplateIds(activity)
  Object.assign(item, {
    name: activity.name.trim(),
    businessId: activity.businessId,
    description: activity.description.trim(),
    startAt: activity.startAt,
    endAt: activity.endAt,
    devStartAt: activity.devStartAt ?? null,
    devEndAt: activity.devEndAt ?? null,
    testStartAt: activity.testStartAt ?? null,
    testEndAt: activity.testEndAt ?? null,
    onlineStartAt: activity.onlineStartAt ?? null,
    onlineEndAt: activity.onlineEndAt ?? null,
    status: activity.status,
    statusAuto: activity.statusAuto ?? true,
    attributeTemplateIds: templateIds,
    attributeTemplateId: templateIds[0] ?? null,
    updatedAt: stamp(),
  })
}

export function setActivityAttributeValues(
  activityId: string,
  values: Record<string, string | number | string[] | null>,
) {
  db.activityAttributeValues = db.activityAttributeValues.filter((v) => v.activityId !== activityId)
  for (const [definitionId, value] of Object.entries(values)) {
    if (value === null || value === '' || (Array.isArray(value) && value.length === 0)) continue
    db.activityAttributeValues.push({
      id: uid('aav'),
      activityId,
      definitionId,
      value,
      createdAt: stamp(),
      updatedAt: stamp(),
    })
  }
}

export function setActivityStatus(id: string, status: string) {
  const item = activityById(id)
  if (!item) return
  item.status = status
  item.statusAuto = false
  item.archivedAt = status === 'archived' ? stamp() : null
  item.updatedAt = stamp()
}

/** 恢复为按起止时间自动推导 */
export function resetActivityStatusToAuto(id: string) {
  const item = activityById(id)
  if (!item) return
  item.statusAuto = true
  item.archivedAt = null
  item.updatedAt = stamp()
}

/* ------------------------------------------------------------------ *
 * 写操作：活动任务
 * ------------------------------------------------------------------ */

export interface TaskInput {
  activityId: string
  name: string
  description: string
  startAt: string | null
  dueAt: string | null
  notes: string
  status: TaskStatus
  reminders: ReminderDraft[]
}

export function createTask(input: TaskInput): ActivityTask {
  const task: ActivityTask = {
    id: uid('task'),
    activityId: input.activityId,
    name: input.name.trim(),
    description: input.description.trim(),
    status: input.status,
    startAt: input.startAt,
    dueAt: input.dueAt,
    completedAt: input.status === 'done' ? stamp() : null,
    notes: input.notes.trim(),
    sourceTemplateId: null,
    sourceTemplateItemId: null,
    archivedAt: null,
    createdAt: stamp(),
    updatedAt: stamp(),
  }
  db.tasks.unshift(task)
  addLog(task.id, 'create', '手动创建任务')
  syncReminders(task, input.reminders, true)
  return task
}

export function updateTask(id: string, input: TaskInput) {
  const task = taskById(id)
  if (!task) return
  const changes: string[] = []
  if (task.name !== input.name.trim()) changes.push(`名称：${task.name} → ${input.name.trim()}`)
  if (task.dueAt !== input.dueAt) changes.push('截止时间已更新')
  if (task.status !== input.status) changes.push(`状态：${TASK_STATUS_LABEL[task.status]} → ${TASK_STATUS_LABEL[input.status]}`)

  task.name = input.name.trim()
  task.activityId = input.activityId
  task.description = input.description.trim()
  task.startAt = input.startAt
  task.dueAt = input.dueAt
  task.notes = input.notes.trim()
  task.status = input.status
  task.completedAt = input.status === 'done' ? task.completedAt ?? stamp() : null
  task.updatedAt = stamp()
  syncReminders(task, input.reminders, true)
  if (changes.length) addLog(task.id, 'update', changes.join('；'))
}

export function syncReminders(task: ActivityTask, drafts: ReminderDraft[], autoFill: boolean) {
  const keep = new Set(drafts.map((d) => d.id))
  // 删除被移除的待触发提醒，保留已触发的历史记录
  db.reminders = db.reminders.filter((r) => r.taskId !== task.id || keep.has(r.id) || r.status !== 'pending')

  for (const draft of drafts) {
    const existing = db.reminders.find((r) => r.id === draft.id)
    if (existing) {
      existing.remindAt = draft.remindAt
      existing.type = draft.type
      existing.updatedAt = stamp()
    } else {
      const created = createReminder(task.id, draft.remindAt, draft.type)
      created.id = draft.id
    }
  }

  if (autoFill) autoReminders({ ...task, startAt: task.startAt, dueAt: task.dueAt, id: task.id })

  // 去重：同一任务同一时间点只保留一条
  const seen = new Set<string>()
  db.reminders = db.reminders.filter((r) => {
    if (r.taskId !== task.id) return true
    const key = `${new Date(r.remindAt).getTime()}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })

  // 已完成/已取消任务：未触发提醒失效
  if (task.status === 'done' || task.status === 'cancelled') {
    db.reminders
      .filter((r) => r.taskId === task.id && r.status === 'pending')
      .forEach((r) => {
        r.status = 'cancelled'
        r.updatedAt = stamp()
      })
  }
}

export function setTaskStatus(id: string, status: TaskStatus, reason?: string) {
  const task = taskById(id)
  if (!task) return
  const previous = task.status
  task.status = status
  task.updatedAt = stamp()

  // 完成与取消都意味着任务不再需要提醒：未触发的立即失效，已触发的保留为历史
  if (status === 'done' || status === 'cancelled') {
    db.reminders
      .filter((r) => r.taskId === id && r.status === 'pending')
      .forEach((r) => {
        r.status = 'cancelled'
        r.updatedAt = stamp()
      })
  }
  task.completedAt = status === 'done' ? stamp() : null
  addLog(
    id,
    'status',
    reason
      ? `状态变更：${TASK_STATUS_LABEL[previous]} → ${TASK_STATUS_LABEL[status]}（${reason}）`
      : `状态变更：${TASK_STATUS_LABEL[previous]} → ${TASK_STATUS_LABEL[status]}`,
  )
}

export function delayTask(id: string, newDueAt: string, reshiftReminders: boolean) {
  const task = taskById(id)
  if (!task) return
  const old = task.dueAt
  task.dueAt = newDueAt
  task.updatedAt = stamp()
  const local = (iso: string) =>
    new Date(iso).toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
  addLog(id, 'delay', `截止时间：${old ? local(old) : '未设置'} → ${local(newDueAt)}`)

  if (reshiftReminders) {
    const oldDue = old ? new Date(old).getTime() : null
    const newDue = new Date(newDueAt).getTime()
    const delta = oldDue ? newDue - oldDue : 0
    db.reminders
      .filter((r) => r.taskId === id && r.status === 'pending')
      .forEach((r) => {
        const t = new Date(r.remindAt).getTime()
        if (oldDue && t === oldDue) {
          r.remindAt = new Date(newDue).toISOString()
        } else if (oldDue && delta !== 0 && t > Date.now()) {
          r.remindAt = new Date(t + delta).toISOString()
        }
        r.updatedAt = stamp()
      })
  }
}

export function addTaskNote(id: string, note: string) {
  const task = taskById(id)
  if (!task) return
  const text = note.trim()
  if (!text) return
  task.notes = task.notes ? `${task.notes}\n${text}` : text
  task.updatedAt = stamp()
  addLog(id, 'note', text)
}

/* ------------------------------------------------------------------ *
 * 写操作：任务模板
 * ------------------------------------------------------------------ */

export interface TemplateItemInput {
  id?: string
  name: string
  description: string
  startOffsetDays: number | null
  startTime: string | null
  dueOffsetDays: number | null
  dueTime: string | null
  sortOrder?: number
}

export interface TemplateInput {
  name: string
  scope: 'global' | 'business'
  businessId: string | null
  description: string
  status: 'active' | 'disabled'
  items: TemplateItemInput[]
}

export function saveTaskTemplate(id: string | null, input: TemplateInput): TaskTemplate {
  if (id) {
    const tpl = db.taskTemplates.find((t) => t.id === id)!
    tpl.name = input.name.trim()
    tpl.scope = input.scope
    tpl.businessId = input.scope === 'business' ? input.businessId : null
    tpl.description = input.description.trim()
    tpl.status = input.status
    tpl.updatedAt = stamp()
    const existing = new Map(tpl.items.map((i) => [i.id, i]))
    tpl.items = input.items.map((item, index) => {
      const prev = item.id ? existing.get(item.id) : undefined
      return {
        id: prev?.id ?? item.id ?? uid('tti'),
        name: item.name,
        description: item.description,
        startOffsetDays: item.startOffsetDays,
        startTime: item.startTime,
        dueOffsetDays: item.dueOffsetDays,
        dueTime: item.dueTime,
        sortOrder: index + 1,
        createdAt: prev?.createdAt ?? stamp(),
        updatedAt: stamp(),
      }
    })
    return tpl
  }
  const tpl: TaskTemplate = {
    id: uid('ttpl'),
    name: input.name.trim(),
    scope: input.scope,
    businessId: input.scope === 'business' ? input.businessId : null,
    description: input.description.trim(),
    status: input.status,
    createdAt: stamp(),
    updatedAt: stamp(),
    items: input.items.map((item, index) => ({
      id: item.id ?? uid('tti'),
      name: item.name,
      description: item.description,
      startOffsetDays: item.startOffsetDays,
      startTime: item.startTime,
      dueOffsetDays: item.dueOffsetDays,
      dueTime: item.dueTime,
      sortOrder: index + 1,
      createdAt: stamp(),
      updatedAt: stamp(),
    })),
  }
  db.taskTemplates.unshift(tpl)
  return tpl
}

export function deleteTaskTemplate(id: string) {
  db.taskTemplates = db.taskTemplates.filter((t) => t.id !== id)
  // 模板删除后，历史任务与新任务都保留，只解除来源引用（与“任务生成后脱离模板”一致）
  db.tasks.forEach((t) => {
    if (t.sourceTemplateId === id) {
      t.sourceTemplateId = null
      t.sourceTemplateItemId = null
    }
  })
}

/* ------------------------------------------------------------------ *
 * 写操作：属性定义 / 属性模板
 * ------------------------------------------------------------------ */

export interface AttributeDefinitionInput {
  name: string
  key: string
  type: AttributeDefinition['type']
  scope: 'global' | 'business'
  businessId: string | null
  options: string[]
  required: boolean
}

export function saveAttributeDefinition(id: string | null, input: AttributeDefinitionInput): AttributeDefinition {
  if (id) {
    const def = db.attributeDefinitions.find((d) => d.id === id)!
    Object.assign(def, {
      name: input.name.trim(),
      key: input.key.trim() || def.key,
      type: input.type,
      scope: input.scope,
      businessId: input.scope === 'business' ? input.businessId : null,
      options: input.options,
      required: input.required,
      updatedAt: stamp(),
    })
    return def
  }
  const def: AttributeDefinition = {
    id: uid('def'),
    name: input.name.trim(),
    key: input.key.trim() || `field_${db.attributeDefinitions.length + 1}`,
    type: input.type,
    scope: input.scope,
    businessId: input.scope === 'business' ? input.businessId : null,
    options: input.options,
    required: input.required,
    sortOrder: db.attributeDefinitions.length + 1,
    createdAt: stamp(),
    updatedAt: stamp(),
  }
  db.attributeDefinitions.push(def)
  return def
}

export function deleteAttributeDefinition(id: string) {
  db.attributeDefinitions = db.attributeDefinitions.filter((d) => d.id !== id)
  db.attributeTemplates = db.attributeTemplates.map((t) => ({
    ...t,
    definitionIds: t.definitionIds.filter((d) => d !== id),
  }))
  db.activityAttributeValues = db.activityAttributeValues.filter((v) => v.definitionId !== id)
}

export interface AttributeTemplateInput {
  name: string
  description: string
  scope: 'global' | 'business'
  businessId: string | null
  definitionIds: string[]
}

export function saveAttributeTemplate(id: string | null, input: AttributeTemplateInput): AttributeTemplate {
  if (id) {
    const tpl = db.attributeTemplates.find((t) => t.id === id)!
    Object.assign(tpl, {
      name: input.name.trim(),
      description: input.description.trim(),
      scope: input.scope,
      businessId: input.scope === 'business' ? input.businessId : null,
      definitionIds: input.definitionIds,
      updatedAt: stamp(),
    })
    return tpl
  }
  const tpl: AttributeTemplate = {
    id: uid('atpl'),
    name: input.name.trim(),
    description: input.description.trim(),
    scope: input.scope,
    businessId: input.scope === 'business' ? input.businessId : null,
    definitionIds: input.definitionIds,
    createdAt: stamp(),
    updatedAt: stamp(),
  }
  db.attributeTemplates.unshift(tpl)
  return tpl
}

export function deleteAttributeTemplate(templateId: string) {
  db.attributeTemplates = db.attributeTemplates.filter((t) => t.id !== templateId)
  db.activities.forEach((a) => {
    a.attributeTemplateIds = (a.attributeTemplateIds ?? []).filter((id) => id !== templateId)
    a.attributeTemplateId = a.attributeTemplateIds[0] ?? null
  })
}

/* ------------------------------------------------------------------ *
 * 提醒与通知
 * ------------------------------------------------------------------ */

export function setReminderStatus(id: string, status: ReminderStatus) {
  const reminder = db.reminders.find((r) => r.id === id)
  if (!reminder) return
  reminder.status = status
  reminder.handledAt = status === 'handled' ? stamp() : null
  reminder.updatedAt = stamp()
}

export function markAllRemindersHandled(ids: string[]) {
  ids.forEach((id) => setReminderStatus(id, 'handled'))
}

export function markNotificationRead(id: string) {
  const n = db.notifications.find((item) => item.id === id)
  if (!n) return
  n.status = 'read'
  n.readAt = stamp()
}

export function markAllNotificationsRead() {
  db.notifications.forEach((n) => {
    if (n.status === 'unread') {
      n.status = 'read'
      n.readAt = stamp()
    }
  })
}

export function clearNotifications() {
  db.notifications = []
}

function pushNotification(reminder: TaskReminder, title: string, body: string) {
  const notification: AppNotification = {
    id: uid('ntf'),
    reminderId: reminder.id,
    taskId: reminder.taskId,
    title,
    body,
    status: 'unread',
    readAt: null,
    createdAt: stamp(),
    updatedAt: stamp(),
  }
  db.notifications.unshift(notification)
}

const REMINDER_TYPE_LABEL: Record<ReminderType, string> = {
  start: '任务开始提醒',
  due: '任务截止提醒',
  custom: '自定义提醒',
  overdue: '任务逾期提醒',
}

/**
 * 提醒调度：应用运行期间每 20 秒检查一次待触发提醒。
 * 触发后写入站内通知；桌面通知由 notify 注入的回调处理（需授权）。
 */
export function tickReminders(notify?: (title: string, body: string) => void) {
  const now = Date.now()
  let changed = false

  for (const reminder of db.reminders) {
    if (reminder.status !== 'pending') continue
    const task = taskById(reminder.taskId)
    if (!task || task.status === 'done' || task.status === 'cancelled') {
      if (task && (task.status === 'done' || task.status === 'cancelled')) {
        reminder.status = 'cancelled'
        reminder.updatedAt = stamp()
        changed = true
      }
      continue
    }
    if (new Date(reminder.remindAt).getTime() > now) continue

    reminder.status = 'triggered'
    reminder.triggeredAt = stamp()
    reminder.updatedAt = stamp()
    changed = true

    const title = REMINDER_TYPE_LABEL[reminder.type]
    const body = `「${task.name}」${reminder.type === 'start' ? '已到开始时间' : '已到提醒时间'}`
    pushNotification(reminder, title, body)
    notify?.(title, body)

    // 提醒触发时按偏好推送到 Webhook（失败只记日志，不阻塞提醒本身）
    if (db.preferences.webhookEnabled && db.preferences.webhookUrl.trim()) {
      const activity = activityById(task.activityId)
      void postWebhook(db.preferences.webhookUrl, {
        event: 'reminder.triggered',
        sentAt: stamp(),
        app: { name: '个人工作台', version: '0.1.6' },
        task: { id: task.id, name: task.name, dueAt: task.dueAt, status: task.status },
        activity: activity ? { id: activity.id, name: activity.name } : null,
        reminder: { id: reminder.id, type: reminder.type, remindAt: reminder.remindAt },
        message: `${title}：${body}`,
      }).catch((err) => console.warn('[webhook] 推送失败', err))
    }
  }

  return changed
}

/** 应用启动时把运行期错过的提醒补记为已触发（PRD 7：提醒错过） */
export function catchUpMissedReminders(notify?: (title: string, body: string) => void) {
  tickReminders(notify)
}

export function setPreferences(patch: Partial<ReminderPreference>) {
  Object.assign(db.preferences, patch)
}

/* ------------------------------------------------------------------ *
 * 数据管理
 * ------------------------------------------------------------------ */

export function replaceDatabase(next: Database) {
  Object.assign(db, next)
}
