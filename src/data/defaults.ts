import type { ActivityStatusDef, BusinessField } from '../types'

const now = '2026-01-01T00:00:00.000Z'

/** 内置活动状态：不可删除，但可在配置中心改文案与颜色、调整顺序 */
export const DEFAULT_ACTIVITY_STATUSES: ActivityStatusDef[] = [
  { id: 'as_planning', key: 'planning', label: '筹备中', tone: 'blue', system: true, sortOrder: 1, createdAt: now, updatedAt: now },
  { id: 'as_developing', key: 'developing', label: '开发中', tone: 'orange', system: true, sortOrder: 2, createdAt: now, updatedAt: now },
  { id: 'as_testing', key: 'testing', label: '测试中', tone: 'purple', system: true, sortOrder: 3, createdAt: now, updatedAt: now },
  { id: 'as_online', key: 'online', label: '上线中', tone: 'green', system: true, sortOrder: 4, createdAt: now, updatedAt: now },
  { id: 'as_offline', key: 'offline', label: '已下线', tone: 'gray', system: true, sortOrder: 5, createdAt: now, updatedAt: now },
  { id: 'as_ongoing', key: 'ongoing', label: '进行中', tone: 'green', system: true, sortOrder: 6, createdAt: now, updatedAt: now },
  { id: 'as_ended', key: 'ended', label: '已结束', tone: 'gray', system: true, sortOrder: 7, createdAt: now, updatedAt: now },
  { id: 'as_cancelled', key: 'cancelled', label: '已取消', tone: 'red', system: true, sortOrder: 8, createdAt: now, updatedAt: now },
  { id: 'as_archived', key: 'archived', label: '已归档', tone: 'gray', system: true, sortOrder: 9, createdAt: now, updatedAt: now },
]

/** 默认业务字段，可在配置中心增删改 */
export const DEFAULT_BUSINESS_FIELDS: BusinessField[] = [
  {
    id: 'bf_chinese',
    name: '中文名',
    key: 'chineseName',
    type: 'text',
    options: [],
    required: false,
    sortOrder: 1,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 'bf_english',
    name: '英文名',
    key: 'englishName',
    type: 'text',
    options: [],
    required: false,
    sortOrder: 2,
    createdAt: now,
    updatedAt: now,
  },
]
