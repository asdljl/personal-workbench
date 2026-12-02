/**
 * 业务实体类型定义 —— 与 PRD《6. 数据模型建议》一一对应。
 * 所有实体至少包含 id / createdAt / updatedAt；需要软删除的实体包含 archivedAt。
 */

export type Scope = 'global' | 'business'
export type BusinessStatus = 'active' | 'archived'
export type ActivityStatus =
  | 'planning'
  | 'developing'
  | 'testing'
  | 'online'
  | 'offline'
  | 'ongoing'
  | 'ended'
  | 'archived'
  | 'cancelled'
export type TaskStatus = 'todo' | 'doing' | 'done' | 'cancelled'
export type ReminderType = 'start' | 'due' | 'custom' | 'overdue'
export type ReminderStatus = 'pending' | 'triggered' | 'handled' | 'cancelled'
export type AttributeType = 'text' | 'textarea' | 'url' | 'datetime' | 'number' | 'select' | 'multiselect'
export type NotificationStatus = 'unread' | 'read'
export type BusinessFieldType = 'text' | 'number' | 'url' | 'date' | 'select' | 'boolean'
export type StatusTone = 'blue' | 'green' | 'gray' | 'red' | 'orange' | 'purple'

export interface BaseEntity {
  id: string
  createdAt: string
  updatedAt: string
}

export interface GameBusiness extends BaseEntity {
  name: string
  /** 图标底色（首字母/图标 URL 都用它做兜底） */
  color: string
  /** 自定义图标：在线图片地址，留空则用首字母色块 */
  iconUrl: string | null
  description: string
  status: BusinessStatus
  archivedAt: string | null
}

export interface AttributeDefinition extends BaseEntity {
  scope: Scope
  businessId: string | null
  name: string
  key: string
  type: AttributeType
  options: string[]
  required: boolean
  sortOrder: number
}

export interface AttributeTemplate extends BaseEntity {
  name: string
  scope: Scope
  businessId: string | null
  description: string
  definitionIds: string[]
}

export interface ActivityAttributeValue extends BaseEntity {
  activityId: string
  definitionId: string
  value: string | number | string[] | null
}

export interface TaskTemplateItem extends BaseEntity {
  name: string
  description: string
  /** 相对活动开始日期的偏移天数；活动无开始时间时以今天为基准 */
  startOffsetDays: number | null
  startTime: string | null
  dueOffsetDays: number | null
  dueTime: string | null
  sortOrder: number
}

export interface TaskTemplate extends BaseEntity {
  name: string
  scope: Scope
  businessId: string | null
  description: string
  status: 'active' | 'disabled'
  items: TaskTemplateItem[]
}

export interface Activity extends BaseEntity {
  /** 允许为空：活动可以不归属任何游戏业务 */
  businessId: string | null
  name: string
  description: string
  /** 活动总周期 */
  startAt: string | null
  endAt: string | null
  /** 开发周期 */
  devStartAt: string | null
  devEndAt: string | null
  /** 测试周期 */
  testStartAt: string | null
  testEndAt: string | null
  /** 上线周期 */
  onlineStartAt: string | null
  onlineEndAt: string | null
  /** 状态 key，内置或用户在配置中心自定义 */
  status: string
  /** true = 按起止时间自动推导；false = 用户手动指定 */
  statusAuto: boolean
  /** 属性模板 ID 列表，可多选组合 */
  attributeTemplateIds: string[]
  /** 兼容旧数据：保留首个模板 ID；写入时与 attributeTemplateIds 同步 */
  attributeTemplateId: string | null
  archivedAt: string | null
}

export interface ActivityTask extends BaseEntity {
  /** 必填：任务不能脱离活动独立存在 */
  activityId: string
  name: string
  description: string
  status: TaskStatus
  startAt: string | null
  dueAt: string | null
  completedAt: string | null
  notes: string
  sourceTemplateId: string | null
  sourceTemplateItemId: string | null
  archivedAt: string | null
}

export interface TaskReminder extends BaseEntity {
  taskId: string
  remindAt: string
  type: ReminderType
  status: ReminderStatus
  triggeredAt: string | null
  handledAt: string | null
}

export interface TaskActivityLog extends BaseEntity {
  taskId: string
  actionType: 'create' | 'update' | 'status' | 'delay' | 'note' | 'reminder'
  content: string
}

export interface AppNotification extends BaseEntity {
  reminderId: string | null
  taskId: string | null
  title: string
  body: string
  status: NotificationStatus
  readAt: string | null
}

export interface ReminderPreference {
  desktopNotification: boolean
  /** 首页/提醒中心「即将到期」的时间窗口（小时） */
  upcomingWindowHours: number
  /** 是否在任务开始时自动生成开始提醒 */
  autoStartReminder: boolean
  /** 是否在截止时间自动生成截止提醒 */
  autoDueReminder: boolean
  soundEnabled: boolean
  /** 提醒触发时是否推送到自定义 Webhook */
  webhookEnabled: boolean
  webhookUrl: string
}

/** 业务自定义字段定义（配置中心可增删改） */
export interface BusinessField extends BaseEntity {
  name: string
  /** 英文标识，导出/接口里使用 */
  key: string
  type: BusinessFieldType
  options: string[]
  required: boolean
  sortOrder: number
}

export interface BusinessFieldValue extends BaseEntity {
  businessId: string
  fieldId: string
  value: string | number | boolean | null
}

/** 活动状态选项（配置中心可增删改，内置项不可删） */
export interface ActivityStatusDef extends BaseEntity {
  key: string
  label: string
  tone: StatusTone
  system: boolean
  sortOrder: number
}

export interface Database {
  schemaVersion: number
  businesses: GameBusiness[]
  activities: Activity[]
  attributeDefinitions: AttributeDefinition[]
  attributeTemplates: AttributeTemplate[]
  activityAttributeValues: ActivityAttributeValue[]
  businessFields: BusinessField[]
  businessFieldValues: BusinessFieldValue[]
  activityStatuses: ActivityStatusDef[]
  taskTemplates: TaskTemplate[]
  tasks: ActivityTask[]
  reminders: TaskReminder[]
  logs: TaskActivityLog[]
  notifications: AppNotification[]
  preferences: ReminderPreference
  meta: { seededAt: string | null }
}

/** 任务表单里的提醒草稿项 */
export interface ReminderDraft {
  id: string
  remindAt: string
  type: ReminderType
}
