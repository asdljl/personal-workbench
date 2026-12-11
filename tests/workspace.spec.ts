import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetDatabase } from '../src/data/db'
import {
  activeBusinesses,
  activityById,
  activityState,
  businessFieldValuesOf,
  businessFields,
  createActivityStatus,
  createBusiness,
  createBusinessField,
  deleteActivityStatus,
  deleteAttributeTemplate,
  deleteBusinessField,
  statusLabel,
  createActivity,
  definitionsOfTemplates,
  delayTask,
  deleteTaskTemplate,
  initWorkspace,
  logsOfTask,
  phaseCountdowns,
  phaseBoard,
  phaseBoardTotal,
  refreshClock,
  remindersOfTask,
  resetActivityStatusToAuto,
  saveTaskTemplate,
  setActivityStatus,
  setBusinessStatus,
  setPreferences,
  setTaskStatus,
  soonToOffline,
  soonToOnline,
  soonToTest,
  state,
  stats,
  taskById,
  tasksOfActivity,
  tickReminders,
  updateActivity,
  updateTask,
} from '../src/store/workspace'

/**
 * 只覆盖 PRD 里会被后续改动破坏的业务规则，不做 UI 快照。
 * 全新安装是空库，用例里显式载入示例数据再断言。
 */
beforeEach(async () => {
  localStorage.clear()
  await initWorkspace()
  await resetDatabase()
  await initWorkspace()
  // 用例可能把时钟拨到任意时刻，每个用例开始前回到真实时间
  refreshClock()
})

describe('全新安装', () => {
  it('不写入任何业务数据，示例数据需用户主动载入', async () => {
    localStorage.clear()
    await initWorkspace()

    expect(state.businesses).toHaveLength(0)
    expect(state.activities).toHaveLength(0)
    expect(state.tasks).toHaveLength(0)
    expect(state.taskTemplates).toHaveLength(0)
    expect(state.reminders).toHaveLength(0)
    expect(stats.value.pending).toBe(0)
    expect(stats.value.completionRate).toBe(0)
  })
})

const DAY = 86400000

describe('活动创建与批量生成任务', () => {
  it('按模板偏移天数生成任务，保持模板项顺序并落在本地时间', () => {
    const start = new Date()
    start.setDate(start.getDate() + 3)
    start.setHours(10, 0, 0, 0)

    const activity = createActivity({
      activity: {
        name: '测试活动',
        businessId: null,
        description: '',
        startAt: start.toISOString(),
        endAt: null,
        status: 'planning',
        attributeTemplateId: null,
      },
      attributeValues: {},
      selections: [{ templateId: 'ttpl_launch', itemIds: ['tti_1', 'tti_2', 'tti_3'] }],
    })

    const created = tasksOfActivity(activity.id)
    expect(created.map((t) => t.name)).toEqual(['完成开发', '预约测试', '发布前端'])

    // tti_1：开始 D-3 10:00，截止 D0 14:00
    const first = created[0]
    expect(first.startAt).toBeTruthy()
    expect(first.dueAt).toBeTruthy()
    expect(Math.round((start.getTime() - new Date(first.startAt!).getTime()) / DAY)).toBe(3)

    const due = new Date(first.dueAt!)
    expect(due.getHours()).toBe(14)
    expect(due.getMinutes()).toBe(0)
    expect(due.getDate()).toBe(start.getDate())
  })

  it('活动可以不归属任何游戏业务', () => {
    const activity = createActivity({
      activity: {
        name: '未归属活动',
        businessId: null,
        description: '',
        startAt: null,
        endAt: null,
        status: 'planning',
        attributeTemplateId: null,
      },
      attributeValues: {},
      selections: [],
    })
    expect(activity.businessId).toBeNull()
    expect(activityById(activity.id)?.name).toBe('未归属活动')
  })
})

describe('模板修改与历史任务解耦', () => {
  it('改名或调整模板项都不会回写已生成任务', () => {
    const before = taskById('task_1')!
    const snapshot = { name: before.name, dueAt: before.dueAt, startAt: before.startAt }
    const template = state.taskTemplates.find((t) => t.id === 'ttpl_launch')!

    saveTaskTemplate('ttpl_launch', {
      name: '活动上线标准流程 V2',
      scope: 'global',
      businessId: null,
      description: '改版',
      status: 'active',
      items: template.items.map((item) => ({
        id: item.id,
        name: item.name === '完成开发' ? '完成开发（改名）' : item.name,
        description: item.description,
        startOffsetDays: item.startOffsetDays,
        startTime: item.startTime,
        dueOffsetDays: item.dueOffsetDays,
        dueTime: item.dueTime,
      })),
    })

    expect(state.taskTemplates.find((t) => t.id === 'ttpl_launch')?.name).toBe('活动上线标准流程 V2')
    const after = taskById('task_1')!
    expect(after.name).toBe(snapshot.name)
    expect(after.dueAt).toBe(snapshot.dueAt)
    expect(after.startAt).toBe(snapshot.startAt)
  })

  it('删除模板只解除来源引用，任务本身保留', () => {
    expect(taskById('task_1')?.sourceTemplateId).toBe('ttpl_launch')
    deleteTaskTemplate('ttpl_launch')

    const task = taskById('task_1')!
    expect(task).toBeTruthy()
    expect(task.sourceTemplateId).toBeNull()
    expect(task.sourceTemplateItemId).toBeNull()
    expect(state.taskTemplates.some((t) => t.id === 'ttpl_launch')).toBe(false)
  })
})

describe('任务状态与提醒联动', () => {
  it('完成任务后未触发的提醒全部失效，并记录完成时间', () => {
    const pendingBefore = state.reminders.filter(
      (r) => r.taskId === 'task_3' && r.status === 'pending',
    )
    expect(pendingBefore.length).toBeGreaterThan(0)

    setTaskStatus('task_3', 'done')

    expect(state.reminders.filter((r) => r.taskId === 'task_3' && r.status === 'pending')).toHaveLength(0)
    expect(taskById('task_3')!.completedAt).toBeTruthy()
    expect(logsOfTask('task_3')[0].content).toContain('已完成')
  })

  it('重新打开任务会清空完成时间并写入操作记录', () => {
    setTaskStatus('task_3', 'done')
    setTaskStatus('task_3', 'todo')

    expect(taskById('task_3')!.completedAt).toBeNull()
    const latest = logsOfTask('task_3')[0]
    expect(latest.actionType).toBe('status')
    expect(latest.content).toContain('待开始')
  })

  it('取消任务同样会让未触发提醒失效', () => {
    setTaskStatus('task_5', 'cancelled')
    expect(state.reminders.filter((r) => r.taskId === 'task_5' && r.status === 'pending')).toHaveLength(0)
  })

  it('延期会更新截止时间，并把挂在旧截止时间上的提醒一起顺延', () => {
    const newDue = new Date(Date.now() + 7 * DAY)
    newDue.setHours(18, 0, 0, 0)

    delayTask('task_6', newDue.toISOString(), true)

    expect(taskById('task_6')!.dueAt).toBe(newDue.toISOString())
    const reminder = remindersOfTask('task_6').find((r) => r.id === 'rem_7')!
    expect(reminder.remindAt).toBe(newDue.toISOString())
    expect(logsOfTask('task_6')[0].actionType).toBe('delay')
  })

  it('同一时间点的重复提醒会被去重', () => {
    const task = taskById('task_1')!
    const sameTime = new Date(Date.now() + 3600000).toISOString()

    updateTask('task_1', {
      activityId: task.activityId,
      name: task.name,
      description: '',
      startAt: null,
      dueAt: null,
      notes: '',
      status: 'todo',
      reminders: [
        { id: 'draft_a', remindAt: sameTime, type: 'custom' },
        { id: 'draft_b', remindAt: sameTime, type: 'custom' },
      ],
    })

    const pending = state.reminders.filter((r) => r.taskId === 'task_1' && r.status === 'pending')
    const times = pending.map((r) => new Date(r.remindAt).getTime())
    expect(new Set(times).size).toBe(times.length)
    expect(times).toContain(new Date(sameTime).getTime())
  })
})

describe('可配置活动状态', () => {
  it('新增的状态可被引用并显示为自定义文案，内置状态不能删除', () => {
    const status = createActivityStatus({ key: '', label: '暂停中', tone: 'orange' })
    expect(statusLabel(status.key)).toBe('暂停中')

    const builtin = deleteActivityStatus('as_planning')
    expect(builtin.ok).toBe(false)
  })

  it('手动指定的状态优先于按时间推导；恢复自动后重新推导', () => {
    const activity = activityById('act_christmas')!
    setActivityStatus(activity.id, 'ended')
    expect(activityState(activityById(activity.id)!)).toBe('ended')

    resetActivityStatusToAuto(activity.id)
    expect(activityById(activity.id)!.statusAuto).toBe(true)
  })

  it('按开发/测试/上线阶段时间推导状态', () => {
    // 示例数据：春日狂欢当前处于上线周期
    expect(activityState(activityById('act_spring')!)).toBe('online')
    // 新年庆典当前处于开发周期，圣诞派对当前处于测试周期
    expect(activityState(activityById('act_newyear')!)).toBe('developing')
    expect(activityState(activityById('act_christmas')!)).toBe('testing')

    // 首页「当前阶段」看板按状态分组
    const board = Object.fromEntries(phaseBoard.value.map((col) => [col.key, col]))
    expect(board.developing.items.map((i) => i.activityId)).toContain('act_newyear')
    expect(board.testing.items.map((i) => i.activityId)).toContain('act_christmas')
    expect(board.online.items.map((i) => i.activityId)).toContain('act_spring')
    expect(phaseBoardTotal.value).toBe(
      board.developing.items.length + board.testing.items.length + board.online.items.length,
    )

    const created = createActivity({
      activity: {
        name: '阶段推导验证',
        businessId: null,
        description: '',
        startAt: new Date(Date.now() - 86400000).toISOString(),
        endAt: new Date(Date.now() + 86400000).toISOString(),
        devStartAt: new Date(Date.now() - 86400000 * 10).toISOString(),
        devEndAt: new Date(Date.now() - 86400000 * 3).toISOString(),
        testStartAt: new Date(Date.now() - 86400000 * 2).toISOString(),
        testEndAt: new Date(Date.now() - 86400000).toISOString(),
        onlineStartAt: new Date(Date.now() - 3600000).toISOString(),
        onlineEndAt: new Date(Date.now() + 3600000).toISOString(),
        status: 'planning',
        statusAuto: true,
        attributeTemplateIds: [],
      },
      attributeValues: {},
      selections: [],
    })
    expect(activityState(created)).toBe('online')

    updateActivity(created.id, {
      name: created.name,
      businessId: null,
      description: '',
      startAt: created.startAt,
      endAt: created.endAt,
      devStartAt: created.devStartAt,
      devEndAt: created.devEndAt,
      testStartAt: created.testStartAt,
      testEndAt: created.testEndAt,
      onlineStartAt: new Date(Date.now() + 86400000 * 2).toISOString(),
      onlineEndAt: new Date(Date.now() + 86400000 * 3).toISOString(),
      status: 'planning',
      statusAuto: true,
      attributeTemplateIds: [],
    })
    // 上线未开始、测试已结束 → 保持已开启的最靠后阶段（测试中）
    expect(activityState(activityById(created.id)!)).toBe('testing')

    updateActivity(created.id, {
      name: created.name,
      businessId: null,
      description: '',
      startAt: created.startAt,
      endAt: created.endAt,
      devStartAt: created.devStartAt,
      devEndAt: new Date(Date.now() - 86400000 * 20).toISOString(),
      testStartAt: new Date(Date.now() - 86400000 * 18).toISOString(),
      testEndAt: new Date(Date.now() - 86400000 * 15).toISOString(),
      onlineStartAt: new Date(Date.now() - 86400000 * 14).toISOString(),
      onlineEndAt: new Date(Date.now() - 86400000 * 12).toISOString(),
      status: 'planning',
      statusAuto: true,
      attributeTemplateIds: [],
    })
    // 所有阶段结束后 → 已下线
    expect(activityState(activityById(created.id)!)).toBe('offline')
  })
})

describe('活动状态随时间自动推进', () => {
  const MIN = 60_000

  afterEach(() => refreshClock())

  /** 相对当前时间 N 天后的中午，保证按自然日计算稳定 */
  function plusDays(days: number) {
    const d = new Date(Date.now() + days * DAY)
    d.setHours(12, 0, 0, 0)
    return d.toISOString()
  }

  it('无需重新保存，到测试/上线/结束时间后状态自动切换', () => {
    const now = Date.now()
    const activity = createActivity({
      activity: {
        name: '时钟推进验证',
        businessId: null,
        description: '',
        startAt: new Date(now - 10 * DAY).toISOString(),
        endAt: new Date(now + 7200 * 1000).toISOString(),
        devStartAt: new Date(now - 10 * DAY).toISOString(),
        devEndAt: new Date(now + MIN).toISOString(),
        testStartAt: new Date(now + MIN).toISOString(),
        testEndAt: new Date(now + 60 * MIN).toISOString(),
        onlineStartAt: new Date(now + 60 * MIN).toISOString(),
        onlineEndAt: new Date(now + 120 * MIN).toISOString(),
        status: 'planning',
        statusAuto: true,
        attributeTemplateIds: [],
      },
      attributeValues: {},
      selections: [],
    })

    const shown = () => activityState(activityById(activity.id)!)

    refreshClock(now)
    expect(shown()).toBe('developing')

    // 一分钟后进入测试阶段：不重新保存活动，状态也会变
    refreshClock(now + 2 * MIN)
    expect(shown()).toBe('testing')

    refreshClock(now + 61 * MIN)
    expect(shown()).toBe('online')

    refreshClock(now + 121 * MIN)
    expect(shown()).toBe('offline')
  })

  it('阶段只填开始时间时，按 开发 → 测试 → 上线 依次延续', () => {
    const now = Date.now()
    const activity = createActivity({
      activity: {
        name: '阶段衔接验证',
        businessId: null,
        description: '',
        startAt: null,
        endAt: null,
        devStartAt: new Date(now - 2 * DAY).toISOString(),
        devEndAt: null,
        testStartAt: new Date(now + DAY).toISOString(),
        testEndAt: null,
        onlineStartAt: new Date(now + 3 * DAY).toISOString(),
        onlineEndAt: null,
        status: 'planning',
        statusAuto: true,
        attributeTemplateIds: [],
      },
      attributeValues: {},
      selections: [],
    })

    const shown = () => activityState(activityById(activity.id)!)

    refreshClock(now)
    expect(shown()).toBe('developing')

    refreshClock(now + DAY + MIN)
    expect(shown()).toBe('testing')

    refreshClock(now + 3 * DAY + MIN)
    expect(shown()).toBe('online')
  })

  it('首页倒计时取最近一个未开始的阶段，并列出即将测试/上线/下线的活动', () => {
    const now = Date.now()
    refreshClock(now)

    const activity = createActivity({
      activity: {
        name: '倒计时验证活动',
        businessId: null,
        description: '',
        startAt: plusDays(-1),
        endAt: plusDays(9),
        devStartAt: plusDays(1),
        devEndAt: plusDays(2),
        testStartAt: plusDays(3),
        testEndAt: plusDays(5),
        onlineStartAt: plusDays(6),
        onlineEndAt: plusDays(9),
        status: 'planning',
        statusAuto: true,
        attributeTemplateIds: [],
      },
      attributeValues: {},
      selections: [],
    })

    const countdown = Object.fromEntries(phaseCountdowns.value.map((c) => [c.key, c]))
    expect(countdown.dev.days).toBe(1)
    expect(countdown.test.days).toBe(3)
    expect(countdown.online.days).toBe(6)
    expect(countdown.dev.activityId).toBe(activity.id)
    expect(countdown.test.activityId).toBe(activity.id)
    expect(countdown.online.activityId).toBe(activity.id)

    expect(soonToTest.value.some((i) => i.activityId === activity.id && i.days === 3)).toBe(true)
    expect(soonToOnline.value.some((i) => i.activityId === activity.id && i.days === 6)).toBe(true)
    expect(soonToOffline.value.some((i) => i.activityId === activity.id && i.days === 9)).toBe(true)
  })

  it('只有总周期的老活动按上线倒计时，结束时间作为下线时间', () => {
    refreshClock(Date.now())

    const legacy = createActivity({
      activity: {
        name: '老数据倒计时',
        businessId: null,
        description: '',
        startAt: plusDays(2),
        endAt: plusDays(4),
        status: 'planning',
        statusAuto: true,
        attributeTemplateIds: [],
      },
      attributeValues: {},
      selections: [],
    })

    const online = phaseCountdowns.value.find((c) => c.key === 'online')!
    expect(online.days).toBe(2)
    expect(online.activityId).toBe(legacy.id)
    expect(soonToOffline.value.some((i) => i.activityId === legacy.id && i.days === 4)).toBe(true)
  })
})

describe('业务自定义字段', () => {
  it('字段可增删，业务保存后能读到字段值', () => {
    const field = createBusinessField({ name: '英文名', key: 'englishName', type: 'text', options: [], required: false })
    const business = createBusiness({
      name: '字段验证业务',
      color: '#5B8DEF',
      description: '',
      fieldValues: { [field.id]: 'Field Biz' },
    })
    expect(businessFieldValuesOf(business.id)[field.id]).toBe('Field Biz')
    expect(businessFields.value.some((f) => f.key === 'englishName')).toBe(true)

    deleteBusinessField(field.id)
    expect(businessFieldValuesOf(business.id)[field.id]).toBeUndefined()
  })
})

describe('Webhook 推送', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('开启后提醒触发会 POST 一条含任务与活动信息的 JSON', async () => {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = []
    vi.stubGlobal('fetch', async (url: string, init: { body: string }) => {
      calls.push({ url, body: JSON.parse(init.body) })
      return { ok: true, status: 200 }
    })

    setPreferences({ webhookEnabled: true, webhookUrl: 'https://example.com/hook' })
    const task = taskById('task_3')!
    state.reminders
      .filter((r) => r.taskId === 'task_3' && r.status === 'pending')
      .forEach((r) => {
        r.remindAt = new Date(Date.now() - 60000).toISOString()
      })

    tickReminders()
    await new Promise((resolve) => setTimeout(resolve, 30))

    expect(calls.length).toBeGreaterThan(0)
    expect(calls[0].url).toBe('https://example.com/hook')
    expect(calls[0].body.event).toBe('reminder.triggered')
    expect((calls[0].body.task as { name: string }).name).toBe(task.name)
  })

  it('关闭时不会推送', async () => {
    const calls: unknown[] = []
    vi.stubGlobal('fetch', async () => {
      calls.push(1)
      return { ok: true, status: 200 }
    })
    setPreferences({ webhookEnabled: false, webhookUrl: 'https://example.com/hook' })
    state.reminders
      .filter((r) => r.status === 'pending')
      .forEach((r) => {
        r.remindAt = new Date(Date.now() - 60000).toISOString()
      })
    tickReminders()
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(calls).toHaveLength(0)
  })
})

describe('统计口径与筛选基础', () => {
  it('待完成数与逾期数与任务集合一致，完成率不会越界', () => {
    const tasks = state.tasks.filter((t) => !t.archivedAt)
    const pending = tasks.filter((t) => t.status !== 'done' && t.status !== 'cancelled')
    const overdue = pending.filter(
      (t) => t.dueAt && new Date(t.dueAt).getTime() < Date.now(),
    )

    expect(stats.value.pending).toBe(pending.length)
    expect(stats.value.overdue).toBe(overdue.length)
    expect(stats.value.completionRate).toBeGreaterThanOrEqual(0)
    expect(stats.value.completionRate).toBeLessThanOrEqual(100)
  })

  it('归档业务后不再计入运营业务，历史活动仍可访问', () => {
    const before = activeBusinesses.value.length
    setBusinessStatus('biz_game_b', 'archived')

    expect(activeBusinesses.value.length).toBe(before - 1)
    expect(activeBusinesses.value.some((b) => b.id === 'biz_game_b')).toBe(false)
    expect(activityById('act_christmas')?.name).toBe('圣诞派对活动')
  })
})

describe('活动属性模板多选组合', () => {
  const baseInput = {
    name: '组合模板活动',
    businessId: null,
    description: '',
    startAt: null,
    endAt: null,
    status: 'planning',
  }

  it('合并多个模板字段并去掉重复字段', () => {
    const ids = definitionsOfTemplates(['atpl_operation', 'atpl_review']).map((d) => d.id)
    expect(ids).toEqual(['def_channel', 'def_owner', 'def_page', 'def_goal', 'def_review'])
  })

  it('创建活动时保存模板列表，并同步兼容字段为首个模板', () => {
    const activity = createActivity({
      activity: { ...baseInput, attributeTemplateIds: ['atpl_operation', 'atpl_review'] },
      attributeValues: {},
      selections: [],
    })
    expect(activity.attributeTemplateIds).toEqual(['atpl_operation', 'atpl_review'])
    expect(activity.attributeTemplateId).toBe('atpl_operation')
  })

  it('旧的单模板入参仍可写入并转成数组', () => {
    const activity = createActivity({
      activity: { ...baseInput, attributeTemplateId: 'atpl_review' },
      attributeValues: {},
      selections: [],
    })
    expect(activity.attributeTemplateIds).toEqual(['atpl_review'])
  })

  it('编辑活动可替换模板组合', () => {
    const activity = createActivity({
      activity: { ...baseInput, attributeTemplateIds: ['atpl_operation', 'atpl_review'] },
      attributeValues: {},
      selections: [],
    })
    updateActivity(activity.id, {
      ...baseInput,
      attributeTemplateIds: ['atpl_review'],
    })
    expect(activityById(activity.id)?.attributeTemplateIds).toEqual(['atpl_review'])
    expect(activityById(activity.id)?.attributeTemplateId).toBe('atpl_review')
  })

  it('删除模板时从所有活动中清除引用', () => {
    const activity = createActivity({
      activity: { ...baseInput, attributeTemplateIds: ['atpl_operation', 'atpl_review'] },
      attributeValues: {},
      selections: [],
    })
    deleteAttributeTemplate('atpl_review')
    expect(activityById(activity.id)?.attributeTemplateIds).toEqual(['atpl_operation'])
    expect(activityById(activity.id)?.attributeTemplateId).toBe('atpl_operation')
  })
})
