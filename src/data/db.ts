import { reactive } from 'vue'
import type SqlDatabase from '@tauri-apps/plugin-sql'
import type {
  Activity,
  ActivityAttributeValue,
  ActivityStatusDef,
  ActivityTask,
  BusinessField,
  BusinessFieldValue,
  AppNotification,
  AttributeDefinition,
  AttributeTemplate,
  Database,
  GameBusiness,
  TaskActivityLog,
  TaskReminder,
  TaskTemplate,
  TaskTemplateItem,
} from '../types'
import { buildSeed } from './seed'
import { DEFAULT_ACTIVITY_STATUSES, DEFAULT_BUSINESS_FIELDS } from './defaults'
import { getSqlite } from './sqlite'
import { nowISO } from '../utils/date'

const STORAGE_KEY = 'pgow.database'
const SCHEMA_VERSION = 5

/** 合并缺失的内置状态，兼容只含旧 5 项的存量数据 */
function withSystemStatuses(list: ActivityStatusDef[]): ActivityStatusDef[] {
  const keys = new Set(list.map((s) => s.key))
  const missing = DEFAULT_ACTIVITY_STATUSES.filter((s) => !keys.has(s.key))
  return missing.length ? [...list, ...missing] : list
}

type Row = Record<string, unknown>

/**
 * 存储引擎：
 * - Tauri 运行时：SQLite（workbench.db，表结构由 src-tauri/migrations 的迁移创建）
 * - 浏览器预览：localStorage 快照，仅用于调 UI，与桌面端数据互不影响
 *
 * 写入策略：内存中的 reactive Database 仍是唯一数据源，改动后去抖做一次「差异同步」——
 * 按表比对 JSON，只处理变化的表；删除按“子表先删”、写入按“父表先写”，
 * 保证外键始终成立，同时不必把 SQL 散落到每个业务动作里。
 */

export const storageInfo = reactive({
  engine: 'local' as 'sqlite' | 'local',
  label: '浏览器本地存储（预览模式）',
  location: 'localStorage',
})

/* ------------------------------------------------------------------ *
 * 表定义：数组顺序即写入顺序（父表在前），删除时反向
 * ------------------------------------------------------------------ */

interface TableSpec {
  name: string
  idColumn: string
  columns: string[]
  rows: (db: Database) => Row[]
}

const TABLES: TableSpec[] = [
  {
    name: 'businesses',
    idColumn: 'id',
    columns: ['id', 'name', 'color', 'icon_url', 'description', 'status', 'archived_at', 'created_at', 'updated_at'],
    rows: (db) =>
      db.businesses.map((b) => ({
        id: b.id,
        name: b.name,
        color: b.color,
        icon_url: b.iconUrl,
        description: b.description,
        status: b.status,
        archived_at: b.archivedAt,
        created_at: b.createdAt,
        updated_at: b.updatedAt,
      })),
  },
  {
    name: 'business_fields',
    idColumn: 'id',
    columns: ['id', 'name', 'key', 'type', 'options', 'required', 'sort_order', 'created_at', 'updated_at'],
    rows: (db) =>
      db.businessFields.map((f) => ({
        id: f.id,
        name: f.name,
        key: f.key,
        type: f.type,
        options: JSON.stringify(f.options ?? []),
        required: f.required ? 1 : 0,
        sort_order: f.sortOrder,
        created_at: f.createdAt,
        updated_at: f.updatedAt,
      })),
  },
  {
    name: 'business_field_values',
    idColumn: 'id',
    columns: ['id', 'business_id', 'field_id', 'value_json', 'created_at', 'updated_at'],
    rows: (db) =>
      db.businessFieldValues.map((v) => ({
        id: v.id,
        business_id: v.businessId,
        field_id: v.fieldId,
        value_json: JSON.stringify(v.value ?? null),
        created_at: v.createdAt,
        updated_at: v.updatedAt,
      })),
  },
  {
    name: 'attribute_definitions',
    idColumn: 'id',
    columns: [
      'id',
      'scope',
      'business_id',
      'name',
      'key',
      'type',
      'options',
      'required',
      'sort_order',
      'created_at',
      'updated_at',
    ],
    rows: (db) =>
      db.attributeDefinitions.map((d) => ({
        id: d.id,
        scope: d.scope,
        business_id: d.businessId,
        name: d.name,
        key: d.key,
        type: d.type,
        options: JSON.stringify(d.options ?? []),
        required: d.required ? 1 : 0,
        sort_order: d.sortOrder,
        created_at: d.createdAt,
        updated_at: d.updatedAt,
      })),
  },
  {
    name: 'attribute_templates',
    idColumn: 'id',
    columns: ['id', 'name', 'scope', 'business_id', 'description', 'definition_ids', 'created_at', 'updated_at'],
    rows: (db) =>
      db.attributeTemplates.map((t) => ({
        id: t.id,
        name: t.name,
        scope: t.scope,
        business_id: t.businessId,
        description: t.description,
        definition_ids: JSON.stringify(t.definitionIds ?? []),
        created_at: t.createdAt,
        updated_at: t.updatedAt,
      })),
  },
  {
    name: 'activities',
    idColumn: 'id',
    columns: [
      'id',
      'business_id',
      'name',
      'description',
      'start_at',
      'end_at',
      'dev_start_at',
      'dev_end_at',
      'test_start_at',
      'test_end_at',
      'online_start_at',
      'online_end_at',
      'status',
      'status_auto',
      'attribute_template_id',
      'attribute_template_ids',
      'archived_at',
      'created_at',
      'updated_at',
    ],
    rows: (db) =>
      db.activities.map((a) => ({
        id: a.id,
        business_id: a.businessId,
        name: a.name,
        description: a.description,
        start_at: a.startAt,
        end_at: a.endAt,
        dev_start_at: a.devStartAt,
        dev_end_at: a.devEndAt,
        test_start_at: a.testStartAt,
        test_end_at: a.testEndAt,
        online_start_at: a.onlineStartAt,
        online_end_at: a.onlineEndAt,
        status: a.status,
        status_auto: a.statusAuto ? 1 : 0,
        attribute_template_id: a.attributeTemplateIds?.[0] ?? a.attributeTemplateId ?? null,
        attribute_template_ids: JSON.stringify(a.attributeTemplateIds ?? []),
        archived_at: a.archivedAt,
        created_at: a.createdAt,
        updated_at: a.updatedAt,
      })),
  },
  {
    name: 'activity_statuses',
    idColumn: 'id',
    columns: ['id', 'key', 'label', 'tone', 'system', 'sort_order', 'created_at', 'updated_at'],
    rows: (db) =>
      db.activityStatuses.map((s) => ({
        id: s.id,
        key: s.key,
        label: s.label,
        tone: s.tone,
        system: s.system ? 1 : 0,
        sort_order: s.sortOrder,
        created_at: s.createdAt,
        updated_at: s.updatedAt,
      })),
  },
  {
    name: 'task_templates',
    idColumn: 'id',
    columns: ['id', 'name', 'scope', 'business_id', 'description', 'status', 'created_at', 'updated_at'],
    rows: (db) =>
      db.taskTemplates.map((t) => ({
        id: t.id,
        name: t.name,
        scope: t.scope,
        business_id: t.businessId,
        description: t.description,
        status: t.status,
        created_at: t.createdAt,
        updated_at: t.updatedAt,
      })),
  },
  {
    name: 'task_template_items',
    idColumn: 'id',
    columns: [
      'id',
      'template_id',
      'name',
      'description',
      'start_offset_days',
      'start_time',
      'due_offset_days',
      'due_time',
      'sort_order',
      'created_at',
      'updated_at',
    ],
    rows: (db) =>
      db.taskTemplates.flatMap((t) =>
        t.items.map((i) => ({
          id: i.id,
          template_id: t.id,
          name: i.name,
          description: i.description,
          start_offset_days: i.startOffsetDays,
          start_time: i.startTime,
          due_offset_days: i.dueOffsetDays,
          due_time: i.dueTime,
          sort_order: i.sortOrder,
          created_at: i.createdAt,
          updated_at: i.updatedAt,
        })),
      ),
  },
  {
    name: 'tasks',
    idColumn: 'id',
    columns: [
      'id',
      'activity_id',
      'name',
      'description',
      'status',
      'start_at',
      'due_at',
      'completed_at',
      'notes',
      'source_template_id',
      'source_template_item_id',
      'archived_at',
      'created_at',
      'updated_at',
    ],
    rows: (db) =>
      db.tasks.map((t) => ({
        id: t.id,
        activity_id: t.activityId,
        name: t.name,
        description: t.description,
        status: t.status,
        start_at: t.startAt,
        due_at: t.dueAt,
        completed_at: t.completedAt,
        notes: t.notes,
        source_template_id: t.sourceTemplateId,
        source_template_item_id: t.sourceTemplateItemId,
        archived_at: t.archivedAt,
        created_at: t.createdAt,
        updated_at: t.updatedAt,
      })),
  },
  {
    name: 'task_reminders',
    idColumn: 'id',
    columns: ['id', 'task_id', 'remind_at', 'type', 'status', 'triggered_at', 'handled_at', 'created_at', 'updated_at'],
    rows: (db) =>
      db.reminders.map((r) => ({
        id: r.id,
        task_id: r.taskId,
        remind_at: r.remindAt,
        type: r.type,
        status: r.status,
        triggered_at: r.triggeredAt,
        handled_at: r.handledAt,
        created_at: r.createdAt,
        updated_at: r.updatedAt,
      })),
  },
  {
    name: 'task_activity_logs',
    idColumn: 'id',
    columns: ['id', 'task_id', 'action_type', 'content', 'created_at', 'updated_at'],
    rows: (db) =>
      db.logs.map((l) => ({
        id: l.id,
        task_id: l.taskId,
        action_type: l.actionType,
        content: l.content,
        created_at: l.createdAt,
        updated_at: l.updatedAt,
      })),
  },
  {
    name: 'notifications',
    idColumn: 'id',
    columns: ['id', 'reminder_id', 'task_id', 'title', 'body', 'status', 'read_at', 'created_at', 'updated_at'],
    rows: (db) =>
      db.notifications.map((n) => ({
        id: n.id,
        reminder_id: n.reminderId,
        task_id: n.taskId,
        title: n.title,
        body: n.body,
        status: n.status,
        read_at: n.readAt,
        created_at: n.createdAt,
        updated_at: n.updatedAt,
      })),
  },
  {
    name: 'activity_attribute_values',
    idColumn: 'id',
    columns: ['id', 'activity_id', 'attribute_definition_id', 'value_json', 'created_at', 'updated_at'],
    rows: (db) =>
      db.activityAttributeValues.map((v) => ({
        id: v.id,
        activity_id: v.activityId,
        attribute_definition_id: v.definitionId,
        value_json: JSON.stringify(v.value ?? null),
        created_at: v.createdAt,
        updated_at: v.updatedAt,
      })),
  },
  {
    name: 'preferences',
    idColumn: 'id',
    columns: [
      'id',
      'desktop_notification',
      'upcoming_window_hours',
      'auto_start_reminder',
      'auto_due_reminder',
      'sound_enabled',
      'webhook_enabled',
      'webhook_url',
    ],
    rows: (db) => [
      {
        id: 'default',
        desktop_notification: db.preferences.desktopNotification ? 1 : 0,
        upcoming_window_hours: db.preferences.upcomingWindowHours,
        auto_start_reminder: db.preferences.autoStartReminder ? 1 : 0,
        auto_due_reminder: db.preferences.autoDueReminder ? 1 : 0,
        sound_enabled: db.preferences.soundEnabled ? 1 : 0,
        webhook_enabled: db.preferences.webhookEnabled ? 1 : 0,
        webhook_url: db.preferences.webhookUrl ?? '',
      },
    ],
  },
  {
    name: 'app_meta',
    idColumn: 'key',
    columns: ['key', 'value'],
    rows: (db) => [
      { key: 'schemaVersion', value: String(db.schemaVersion) },
      { key: 'seededAt', value: db.meta.seededAt ?? '' },
    ],
  },
]

/* ------------------------------------------------------------------ *
 * 反序列化
 * ------------------------------------------------------------------ */

const asString = (v: unknown, fallback = '') => (typeof v === 'string' ? v : fallback)
const asNullableString = (v: unknown) => (typeof v === 'string' && v !== '' ? v : null)
const asNumber = (v: unknown, fallback = 0) => {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : fallback
}
const asBool = (v: unknown) => v === 1 || v === true || v === '1'
const asJson = <T>(v: unknown, fallback: T): T => {
  if (typeof v !== 'string' || !v) return fallback
  try {
    return JSON.parse(v) as T
  } catch {
    return fallback
  }
}

function toBusiness(r: Row): GameBusiness {
  return {
    id: asString(r.id),
    name: asString(r.name),
    color: asString(r.color, '#5B8DEF'),
    iconUrl: asNullableString(r.icon_url),
    description: asString(r.description),
    status: r.status === 'archived' ? 'archived' : 'active',
    archivedAt: asNullableString(r.archived_at),
    createdAt: asString(r.created_at),
    updatedAt: asString(r.updated_at),
  }
}

function toDefinition(r: Row): AttributeDefinition {
  return {
    id: asString(r.id),
    scope: r.scope === 'business' ? 'business' : 'global',
    businessId: asNullableString(r.business_id),
    name: asString(r.name),
    key: asString(r.key),
    type: asString(r.type, 'text') as AttributeDefinition['type'],
    options: asJson<string[]>(r.options, []),
    required: asBool(r.required),
    sortOrder: asNumber(r.sort_order),
    createdAt: asString(r.created_at),
    updatedAt: asString(r.updated_at),
  }
}

function toAttributeTemplate(r: Row): AttributeTemplate {
  return {
    id: asString(r.id),
    name: asString(r.name),
    scope: r.scope === 'business' ? 'business' : 'global',
    businessId: asNullableString(r.business_id),
    description: asString(r.description),
    definitionIds: asJson<string[]>(r.definition_ids, []),
    createdAt: asString(r.created_at),
    updatedAt: asString(r.updated_at),
  }
}

function toBusinessField(r: Row): BusinessField {
  return {
    id: asString(r.id),
    name: asString(r.name),
    key: asString(r.key),
    type: asString(r.type, 'text') as BusinessField['type'],
    options: asJson<string[]>(r.options, []),
    required: asBool(r.required),
    sortOrder: asNumber(r.sort_order),
    createdAt: asString(r.created_at),
    updatedAt: asString(r.updated_at),
  }
}

function toStatusDef(r: Row): ActivityStatusDef {
  return {
    id: asString(r.id),
    key: asString(r.key),
    label: asString(r.label),
    tone: asString(r.tone, 'blue') as ActivityStatusDef['tone'],
    system: asBool(r.system),
    sortOrder: asNumber(r.sort_order),
    createdAt: asString(r.created_at),
    updatedAt: asString(r.updated_at),
  }
}

function toActivity(r: Row): Activity {
  return {
    id: asString(r.id),
    businessId: asNullableString(r.business_id),
    name: asString(r.name),
    description: asString(r.description),
    startAt: asNullableString(r.start_at),
    endAt: asNullableString(r.end_at),
    devStartAt: asNullableString(r.dev_start_at),
    devEndAt: asNullableString(r.dev_end_at),
    testStartAt: asNullableString(r.test_start_at),
    testEndAt: asNullableString(r.test_end_at),
    onlineStartAt: asNullableString(r.online_start_at),
    onlineEndAt: asNullableString(r.online_end_at),
    status: asString(r.status, 'planning'),
    statusAuto: r.status_auto === null || r.status_auto === undefined ? true : asBool(r.status_auto),
    attributeTemplateIds: (() => {
      const ids = asJson<string[]>(r.attribute_template_ids, []).filter((id) => typeof id === 'string' && id)
      const legacy = asNullableString(r.attribute_template_id)
      return ids.length ? ids : legacy ? [legacy] : []
    })(),
    attributeTemplateId: asNullableString(r.attribute_template_id),
    archivedAt: asNullableString(r.archived_at),
    createdAt: asString(r.created_at),
    updatedAt: asString(r.updated_at),
  }
}

function toTemplateItem(r: Row): TaskTemplateItem {
  return {
    id: asString(r.id),
    name: asString(r.name),
    description: asString(r.description),
    startOffsetDays: r.start_offset_days === null ? null : asNumber(r.start_offset_days),
    startTime: asNullableString(r.start_time),
    dueOffsetDays: r.due_offset_days === null ? null : asNumber(r.due_offset_days),
    dueTime: asNullableString(r.due_time),
    sortOrder: asNumber(r.sort_order),
    createdAt: asString(r.created_at),
    updatedAt: asString(r.updated_at),
  }
}

function toTask(r: Row): ActivityTask {
  return {
    id: asString(r.id),
    activityId: asString(r.activity_id),
    name: asString(r.name),
    description: asString(r.description),
    status: asString(r.status, 'todo') as ActivityTask['status'],
    startAt: asNullableString(r.start_at),
    dueAt: asNullableString(r.due_at),
    completedAt: asNullableString(r.completed_at),
    notes: asString(r.notes),
    sourceTemplateId: asNullableString(r.source_template_id),
    sourceTemplateItemId: asNullableString(r.source_template_item_id),
    archivedAt: asNullableString(r.archived_at),
    createdAt: asString(r.created_at),
    updatedAt: asString(r.updated_at),
  }
}

function toReminder(r: Row): TaskReminder {
  return {
    id: asString(r.id),
    taskId: asString(r.task_id),
    remindAt: asString(r.remind_at),
    type: asString(r.type, 'custom') as TaskReminder['type'],
    status: asString(r.status, 'pending') as TaskReminder['status'],
    triggeredAt: asNullableString(r.triggered_at),
    handledAt: asNullableString(r.handled_at),
    createdAt: asString(r.created_at),
    updatedAt: asString(r.updated_at),
  }
}

function toLog(r: Row): TaskActivityLog {
  return {
    id: asString(r.id),
    taskId: asString(r.task_id),
    actionType: asString(r.action_type, 'update') as TaskActivityLog['actionType'],
    content: asString(r.content),
    createdAt: asString(r.created_at),
    updatedAt: asString(r.updated_at),
  }
}

function toNotification(r: Row): AppNotification {
  return {
    id: asString(r.id),
    reminderId: asNullableString(r.reminder_id),
    taskId: asNullableString(r.task_id),
    title: asString(r.title),
    body: asString(r.body),
    status: r.status === 'read' ? 'read' : 'unread',
    readAt: asNullableString(r.read_at),
    createdAt: asString(r.created_at),
    updatedAt: asString(r.updated_at),
  }
}

function toAttributeValue(r: Row): ActivityAttributeValue {
  return {
    id: asString(r.id),
    activityId: asString(r.activity_id),
    definitionId: asString(r.attribute_definition_id),
    value: asJson<ActivityAttributeValue['value']>(r.value_json, null),
    createdAt: asString(r.created_at),
    updatedAt: asString(r.updated_at),
  }
}

/* ------------------------------------------------------------------ *
 * 读库
 * ------------------------------------------------------------------ */

async function readAll(sql: SqlDatabase): Promise<Database> {
  const businesses = await sql.select<Row[]>('SELECT * FROM businesses ORDER BY created_at')
  const businessFields = await sql.select<Row[]>('SELECT * FROM business_fields ORDER BY sort_order')
  const businessFieldValues = await sql.select<Row[]>('SELECT * FROM business_field_values')
  const statuses = await sql.select<Row[]>('SELECT * FROM activity_statuses ORDER BY sort_order')
  const definitions = await sql.select<Row[]>('SELECT * FROM attribute_definitions ORDER BY sort_order')
  const attributeTemplates = await sql.select<Row[]>('SELECT * FROM attribute_templates ORDER BY created_at')
  const activities = await sql.select<Row[]>('SELECT * FROM activities ORDER BY created_at')
  const taskTemplates = await sql.select<Row[]>('SELECT * FROM task_templates ORDER BY created_at')
  const templateItems = await sql.select<Row[]>('SELECT * FROM task_template_items ORDER BY sort_order')
  const tasks = await sql.select<Row[]>('SELECT * FROM tasks ORDER BY created_at')
  const reminders = await sql.select<Row[]>('SELECT * FROM task_reminders ORDER BY remind_at')
  const logs = await sql.select<Row[]>('SELECT * FROM task_activity_logs ORDER BY created_at')
  const notifications = await sql.select<Row[]>('SELECT * FROM notifications ORDER BY created_at')
  const values = await sql.select<Row[]>('SELECT * FROM activity_attribute_values')
  const prefRows = await sql.select<Row[]>('SELECT * FROM preferences WHERE id = $1', ['default'])
  const metaRows = await sql.select<Row[]>('SELECT * FROM app_meta')

  const itemsByTemplate = new Map<string, TaskTemplateItem[]>()
  for (const row of templateItems) {
    const templateId = asString(row.template_id)
    const list = itemsByTemplate.get(templateId) ?? []
    list.push(toTemplateItem(row))
    itemsByTemplate.set(templateId, list)
  }

  const meta = new Map<string, string>()
  for (const row of metaRows) meta.set(asString(row.key), asString(row.value))

  const defaults = buildSeed().preferences
  const pref = prefRows[0]

  return {
    schemaVersion: asNumber(meta.get('schemaVersion'), SCHEMA_VERSION) || SCHEMA_VERSION,
    meta: { seededAt: meta.get('seededAt') || null },
    businesses: businesses.map(toBusiness),
    businessFields: businessFields.length ? businessFields.map(toBusinessField) : DEFAULT_BUSINESS_FIELDS,
    businessFieldValues: businessFieldValues.map((r) => ({
      id: asString(r.id),
      businessId: asString(r.business_id),
      fieldId: asString(r.field_id),
      value: asJson<BusinessFieldValue['value']>(r.value_json, null),
      createdAt: asString(r.created_at),
      updatedAt: asString(r.updated_at),
    })),
    activityStatuses: statuses.length ? withSystemStatuses(statuses.map(toStatusDef)) : DEFAULT_ACTIVITY_STATUSES,
    activities: activities.map(toActivity),
    attributeDefinitions: definitions.map(toDefinition),
    attributeTemplates: attributeTemplates.map(toAttributeTemplate),
    activityAttributeValues: values.map(toAttributeValue),
    taskTemplates: taskTemplates.map((r) => ({
      id: asString(r.id),
      name: asString(r.name),
      scope: r.scope === 'business' ? 'business' : 'global',
      businessId: asNullableString(r.business_id),
      description: asString(r.description),
      status: r.status === 'disabled' ? 'disabled' : 'active',
      items: (itemsByTemplate.get(asString(r.id)) ?? []).sort((a, b) => a.sortOrder - b.sortOrder),
      createdAt: asString(r.created_at),
      updatedAt: asString(r.updated_at),
    })) as TaskTemplate[],
    tasks: tasks.map(toTask),
    reminders: reminders.map(toReminder),
    logs: logs.map(toLog),
    notifications: notifications.map(toNotification),
    preferences: pref
      ? {
          desktopNotification: asBool(pref.desktop_notification),
          upcomingWindowHours: asNumber(pref.upcoming_window_hours, defaults.upcomingWindowHours),
          autoStartReminder: asBool(pref.auto_start_reminder),
          autoDueReminder: asBool(pref.auto_due_reminder),
          soundEnabled: asBool(pref.sound_enabled),
          webhookEnabled: asBool(pref.webhook_enabled),
          webhookUrl: asString(pref.webhook_url),
        }
      : defaults,
  }
}

/* ------------------------------------------------------------------ *
 * 差异写入
 * ------------------------------------------------------------------ */

let lastJson: Record<string, string> = {}
let lastIds: Record<string, Set<string>> = {}

function resetBaseline() {
  lastJson = {}
  lastIds = {}
}

/** 只把当前快照记为基线，不写库（刚读完库时用） */
function setBaseline(db: Database) {
  resetBaseline()
  for (const spec of TABLES) {
    const rows = spec.rows(db)
    lastJson[spec.name] = JSON.stringify(rows)
    lastIds[spec.name] = new Set(rows.map((r) => String(r[spec.idColumn])))
  }
}

const normalize = (v: unknown) => {
  if (v === undefined) return null
  if (typeof v === 'boolean') return v ? 1 : 0
  return v
}

async function syncSnapshot(db: Database, sql: SqlDatabase, reset = false) {
  if (reset) {
    // 整库重建：先按“子表 → 父表”清空，再按“父表 → 子表”写入，
    // 保证外键约束下也不会漏删旧数据（导入 / 重置走这条路径）。
    for (const spec of [...TABLES].reverse()) {
      await sql.execute(`DELETE FROM ${spec.name}`)
    }
    resetBaseline()
  }

  const changes = TABLES.map((spec) => {
    const rows = spec.rows(db)
    return { spec, rows, json: JSON.stringify(rows) }
  }).filter((c) => c.json !== lastJson[c.spec.name])

  if (!changes.length) return

  const nextJson = { ...lastJson }
  const nextIds = { ...lastIds }

  // 删除：子表先删，避免外键悬空
  for (const { spec, rows } of [...changes].reverse()) {
    const ids = new Set(rows.map((r) => String(r[spec.idColumn])))
    const before = lastIds[spec.name] ?? new Set<string>()
    for (const id of before) {
      if (!ids.has(id)) {
        await sql.execute(`DELETE FROM ${spec.name} WHERE ${spec.idColumn} = $1`, [id])
      }
    }
    nextIds[spec.name] = ids
  }

  // 写入：父表先写
  for (const { spec, rows, json } of changes) {
    const cols = spec.columns
    const placeholders = cols.map((_, i) => `$${i + 1}`).join(', ')
    const updates = cols
      .filter((c) => c !== spec.idColumn)
      .map((c) => `${c} = excluded.${c}`)
      .join(', ')
    const statement = updates
      ? `INSERT INTO ${spec.name} (${cols.join(', ')}) VALUES (${placeholders}) ON CONFLICT(${spec.idColumn}) DO UPDATE SET ${updates}`
      : `INSERT INTO ${spec.name} (${cols.join(', ')}) VALUES (${placeholders}) ON CONFLICT(${spec.idColumn}) DO NOTHING`
    for (const row of rows) {
      await sql.execute(
        statement,
        cols.map((c) => normalize(row[c])),
      )
    }
    nextJson[spec.name] = json
  }

  lastJson = nextJson
  lastIds = nextIds
}

/* ------------------------------------------------------------------ *
 * 结构迁移（只处理 JSON 快照，表结构迁移在 Rust 侧）
 * ------------------------------------------------------------------ */

type Migration = (db: Database) => Database

const migrations: Record<number, Migration> = {
  1: (db) => ({ ...db, schemaVersion: 1 }),
  // v5：活动多阶段周期（开发 / 测试 / 上线）
  5: (db) => ({
    ...db,
    schemaVersion: 5,
    activities: db.activities.map((a) => ({
      ...a,
      devStartAt: a.devStartAt ?? null,
      devEndAt: a.devEndAt ?? null,
      testStartAt: a.testStartAt ?? null,
      testEndAt: a.testEndAt ?? null,
      onlineStartAt: a.onlineStartAt ?? null,
      onlineEndAt: a.onlineEndAt ?? null,
    })),
  }),
  // v4：活动属性模板支持多选组合
  4: (db) => ({
    ...db,
    schemaVersion: 4,
    activities: db.activities.map((a) => ({
      ...a,
      attributeTemplateIds: a.attributeTemplateIds?.length
        ? a.attributeTemplateIds
        : a.attributeTemplateId
          ? [a.attributeTemplateId]
          : [],
    })),
  }),
  // v3：业务自定义字段 + 可配置活动状态
  3: (db) => ({
    ...db,
    schemaVersion: 3,
    businessFields: db.businessFields?.length ? db.businessFields : DEFAULT_BUSINESS_FIELDS,
    businessFieldValues: db.businessFieldValues ?? [],
    activityStatuses: withSystemStatuses(
      db.activityStatuses?.length ? db.activityStatuses : DEFAULT_ACTIVITY_STATUSES,
    ),
    activities: db.activities.map((a) => ({
      ...a,
      statusAuto: a.statusAuto ?? true,
    })),
  }),
  // v2：业务自定义图标 + 提醒 Webhook
  2: (db) => ({
    ...db,
    schemaVersion: 2,
    businesses: db.businesses.map((b) => ({ ...b, iconUrl: b.iconUrl ?? null })),
    preferences: {
      ...db.preferences,
      webhookEnabled: db.preferences.webhookEnabled ?? false,
      webhookUrl: db.preferences.webhookUrl ?? '',
    },
  }),
}

function ensureShape(raw: Partial<Database>): Database {
  const seed = buildSeed()
  return {
    schemaVersion: raw.schemaVersion ?? SCHEMA_VERSION,
    businesses: (raw.businesses ?? []).map((b) => ({ ...b, iconUrl: b.iconUrl ?? null })),
    activities: (raw.activities ?? []).map((a) => ({
      ...a,
      attributeTemplateIds: a.attributeTemplateIds?.length
        ? a.attributeTemplateIds
        : a.attributeTemplateId
          ? [a.attributeTemplateId]
          : [],
      devStartAt: a.devStartAt ?? null,
      devEndAt: a.devEndAt ?? null,
      testStartAt: a.testStartAt ?? null,
      testEndAt: a.testEndAt ?? null,
      onlineStartAt: a.onlineStartAt ?? null,
      onlineEndAt: a.onlineEndAt ?? null,
    })),
    attributeDefinitions: raw.attributeDefinitions ?? [],
    attributeTemplates: raw.attributeTemplates ?? [],
    activityAttributeValues: raw.activityAttributeValues ?? [],
    businessFields: raw.businessFields?.length ? raw.businessFields : DEFAULT_BUSINESS_FIELDS,
    businessFieldValues: raw.businessFieldValues ?? [],
    activityStatuses: withSystemStatuses(
      raw.activityStatuses?.length ? raw.activityStatuses : DEFAULT_ACTIVITY_STATUSES,
    ),
    taskTemplates: raw.taskTemplates ?? [],
    tasks: raw.tasks ?? [],
    reminders: raw.reminders ?? [],
    logs: raw.logs ?? [],
    notifications: raw.notifications ?? [],
    preferences: {
      ...(raw.preferences ?? seed.preferences),
      webhookEnabled: raw.preferences?.webhookEnabled ?? false,
      webhookUrl: raw.preferences?.webhookUrl ?? '',
    },
    meta: raw.meta ?? { seededAt: null },
  }
}

function migrate(raw: Partial<Database>): Database {
  let db = ensureShape(raw)
  while (db.schemaVersion < SCHEMA_VERSION) {
    const next = db.schemaVersion + 1
    db = migrations[next] ? migrations[next](db) : { ...db, schemaVersion: next }
  }
  return db
}

export function createEmptyDatabase(): Database {
  const seed = buildSeed()
  return {
    schemaVersion: SCHEMA_VERSION,
    businesses: [],
    activities: [],
    attributeDefinitions: [],
    attributeTemplates: [],
    activityAttributeValues: [],
    businessFields: DEFAULT_BUSINESS_FIELDS,
    businessFieldValues: [],
    activityStatuses: DEFAULT_ACTIVITY_STATUSES,
    taskTemplates: [],
    tasks: [],
    reminders: [],
    logs: [],
    notifications: [],
    preferences: seed.preferences,
    meta: { seededAt: null },
  }
}

/* ------------------------------------------------------------------ *
 * 启动
 * ------------------------------------------------------------------ */

let sqlite: SqlDatabase | null = null

function readLocalSnapshot(): Database | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<Database>
    if (!Array.isArray(parsed.activities)) return null
    return migrate(parsed)
  } catch (err) {
    console.warn('[db] 本地快照解析失败', err)
    return null
  }
}

/**
 * 启动时调用一次：
 * 1) Tauri 环境打开 SQLite；空库时优先导入旧的 localStorage 快照（一次性迁移），否则写入示例数据；
 * 2) 浏览器预览环境退回 localStorage。
 */
export async function initDatabase(): Promise<Database> {
  const conn = await getSqlite()

  if (!conn) {
    storageInfo.engine = 'local'
    storageInfo.label = '浏览器本地存储（预览模式）'
    storageInfo.location = 'localStorage'
    const existing = readLocalSnapshot()
    if (existing) {
      setBaseline(existing)
      return existing
    }
    // 全新安装：不写入任何业务数据，示例数据只在用户主动“载入示例数据”时写入
    const empty = createEmptyDatabase()
    localStorage.setItem(STORAGE_KEY, JSON.stringify(empty))
    setBaseline(empty)
    return empty
  }

  sqlite = conn
  storageInfo.engine = 'sqlite'
  storageInfo.label = 'SQLite 本地数据库'
  storageInfo.location = 'sqlite:workbench.db（应用配置目录）'

  const loaded = await readAll(conn)
  if (loaded.businesses.length === 0 && loaded.activities.length === 0) {
    // 老版本用户：把 localStorage 里的旧快照一次性迁移进 SQLite
    const legacy = readLocalSnapshot()
    if (legacy) {
      const withMeta: Database = {
        ...legacy,
        meta: { seededAt: legacy.meta.seededAt ?? nowISO() },
      }
      await syncSnapshot(withMeta, conn, true)
      setBaseline(withMeta)
      localStorage.removeItem(STORAGE_KEY)
      console.info('[db] 已把浏览器本地快照迁移到 SQLite')
      return withMeta
    }

    // 全新安装：空库，只写 schema 版本与偏好默认值
    const empty = createEmptyDatabase()
    await syncSnapshot(empty, conn, true)
    setBaseline(empty)
    return empty
  }

  setBaseline(loaded)
  return loaded
}

/* ------------------------------------------------------------------ *
 * 写入
 * ------------------------------------------------------------------ */

let timer: number | null = null
let pending: Database | null = null
let chain: Promise<void> = Promise.resolve()

export function persistDatabase(db: Database) {
  pending = db
  if (timer !== null) window.clearTimeout(timer)
  timer = window.setTimeout(() => {
    timer = null
    flushPending()
  }, 240)
}

function flushPending() {
  const snapshot = pending
  pending = null
  if (!snapshot) return

  if (sqlite) {
    const conn = sqlite
    chain = chain
      .then(() => syncSnapshot(snapshot, conn))
      .catch((err) => console.error('[db] SQLite 写入失败', err))
    return
  }

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot))
  } catch (err) {
    console.error('[db] 本地存储写入失败', err)
  }
}

/** 导出、导入、重置前调用，确保挂起的改动已经落库 */
export async function flushDatabase() {
  if (timer !== null) {
    window.clearTimeout(timer)
    timer = null
  }
  flushPending()
  await chain
}

/* ------------------------------------------------------------------ *
 * 导入 / 导出 / 重置
 * ------------------------------------------------------------------ */

export function exportDatabase(db: Database) {
  const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `personal-workbench-backup-${nowISO().slice(0, 10)}.json`
  a.click()
  URL.revokeObjectURL(url)
}

export async function importDatabase(text: string): Promise<Database> {
  const parsed = JSON.parse(text) as Partial<Database>
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.activities)) {
    throw new Error('文件格式不正确，缺少 activities 字段')
  }
  const db = migrate(parsed)
  db.meta = { seededAt: db.meta.seededAt ?? nowISO() }

  if (sqlite) {
    const conn = sqlite
    await syncSnapshot(db, conn, true)
    setBaseline(db)
  } else {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db))
  }
  return db
}

export async function resetDatabase(): Promise<Database> {
  const seed = buildSeed()
  if (sqlite) {
    const conn = sqlite
    await syncSnapshot(seed, conn, true)
    setBaseline(seed)
  } else {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(seed))
  }
  return seed
}
