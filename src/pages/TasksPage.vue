<script setup lang="ts">
import { computed, ref } from 'vue'
import AppIcon from '../components/AppIcon.vue'
import StatusPill from '../components/StatusPill.vue'
import EmptyState from '../components/EmptyState.vue'
import DelayDialog from '../components/DelayDialog.vue'
import { goActivities, nav, newTask, openActivity, openTask } from '../composables/useNavigation'
import {
  delayTask,
  displayStatus,
  isOverdue,
  nextReminder,
  setTaskStatus,
  state,
} from '../store/workspace'
import type { ActivityTask, TaskStatus } from '../types'
import { addDays, dateKey, endOfDay, formatDate, formatDateTime, formatTime } from '../utils/date'
import { toastSuccess } from '../composables/useToast'

const filter = computed(() => nav.taskFilter)
const delayTarget = ref<ActivityTask | null>(null)

const quickTabs = [
  { key: 'all', label: '全部任务' },
  { key: 'pending', label: '未完成' },
  { key: 'today', label: '今日' },
  { key: 'upcoming', label: '近期' },
  { key: 'overdue', label: '逾期' },
  { key: 'done', label: '已完成' },
] as const

const statusOptions: { value: TaskStatus | 'all'; label: string }[] = [
  { value: 'all', label: '全部状态' },
  { value: 'todo', label: '待开始' },
  { value: 'doing', label: '进行中' },
  { value: 'done', label: '已完成' },
  { value: 'cancelled', label: '已取消' },
]

const activityOptions = computed(() =>
  state.activities.filter((a) => a.status !== 'archived').sort((a, b) => a.name.localeCompare(b.name, 'zh')),
)

const counts = computed(() => {
  const list = state.tasks.filter((t) => !t.archivedAt)
  const today = dateKey(new Date())
  const pending = list.filter((t) => t.status !== 'done' && t.status !== 'cancelled')
  return {
    all: list.length,
    pending: pending.length,
    today: pending.filter(
      (t) => (t.dueAt && dateKey(t.dueAt) === today) || (t.startAt && dateKey(t.startAt) === today),
    ).length,
    upcoming: pending.filter(
      (t) =>
        t.dueAt &&
        new Date(t.dueAt).getTime() > endOfDay(new Date()).getTime() &&
        new Date(t.dueAt).getTime() <= addDays(new Date(), 7).getTime(),
    ).length,
    overdue: pending.filter((t) => isOverdue(t)).length,
    done: list.filter((t) => t.status === 'done').length,
  }
})

const filtered = computed(() => {
  const f = filter.value
  const keyword = f.keyword.trim().toLowerCase()
  const today = new Date()

  return state.tasks
    .filter((t) => !t.archivedAt)
    .filter((t) => {
      const activity = state.activities.find((a) => a.id === t.activityId)
      if (f.quick === 'pending') {
        if (t.status === 'done' || t.status === 'cancelled') return false
      }
      if (f.quick === 'today') {
        if (t.status === 'done' || t.status === 'cancelled') return false
        const hitToday =
          (t.dueAt && dateKey(t.dueAt) === dateKey(today)) ||
          (t.startAt && dateKey(t.startAt) === dateKey(today))
        if (!hitToday) return false
      }
      if (f.quick === 'upcoming') {
        if (t.status === 'done' || t.status === 'cancelled') return false
        if (!t.dueAt) return false
        const due = new Date(t.dueAt).getTime()
        if (due <= endOfDay(today).getTime() || due > addDays(today, 7).getTime()) return false
      }
      if (f.quick === 'overdue' && !isOverdue(t)) return false
      if (f.quick === 'done' && t.status !== 'done') return false

      if (f.quick === 'all' && f.status !== 'all' && t.status !== f.status) return false
      if (f.activityId && t.activityId !== f.activityId) return false
      if (f.businessId && (activity?.businessId ?? null) !== f.businessId) return false
      if (keyword && !`${t.name} ${t.description} ${activity?.name ?? ''}`.toLowerCase().includes(keyword))
        return false
      return true
    })
    .sort((a, b) => {
      const aOver = isOverdue(a) ? 0 : 1
      const bOver = isOverdue(b) ? 0 : 1
      if (aOver !== bOver) return aOver - bOver
      const ad = a.dueAt ? new Date(a.dueAt).getTime() : Number.MAX_SAFE_INTEGER
      const bd = b.dueAt ? new Date(b.dueAt).getTime() : Number.MAX_SAFE_INTEGER
      return ad - bd
    })
})

const hasFilter = computed(
  () =>
    filter.value.quick !== 'all' ||
    filter.value.status !== 'all' ||
    Boolean(filter.value.activityId) ||
    Boolean(filter.value.businessId) ||
    Boolean(filter.value.keyword),
)

function clearFilter() {
  nav.taskFilter = { quick: 'all', status: 'all', activityId: null, businessId: null, keyword: '' }
}

function lastReminder(taskId: string) {
  const list = state.reminders.filter((r) => r.taskId === taskId && r.status !== 'cancelled')
  return list.sort((a, b) => new Date(b.remindAt).getTime() - new Date(a.remindAt).getTime())[0]
}

function activityName(id: string) {
  return state.activities.find((a) => a.id === id)?.name ?? '未知活动'
}

function toggleDone(task: ActivityTask) {
  if (task.status === 'done') {
    setTaskStatus(task.id, 'todo')
    toastSuccess('任务已重新打开', `「${task.name}」恢复为待开始`)
  } else {
    setTaskStatus(task.id, 'done')
    toastSuccess('任务已完成', `「${task.name}」已完成，未触发提醒已失效`)
  }
}

function onDelay(dueAt: string, reshift: boolean) {
  if (!delayTarget.value) return
  delayTask(delayTarget.value.id, dueAt, reshift)
  toastSuccess('已延期', `新的截止时间：${formatDateTime(dueAt)}`)
  delayTarget.value = null
}

function quickComplete(task: ActivityTask) {
  setTaskStatus(task.id, 'done')
  toastSuccess('任务已完成', task.name)
}

const pendingReminderCount = (taskId: string) =>
  state.reminders.filter((r) => r.taskId === taskId && r.status === 'pending').length

const dueSoon = (task: ActivityTask) => {
  if (!task.dueAt) return false
  const diff = new Date(task.dueAt).getTime() - Date.now()
  return diff > 0 && diff < 86400000 * 1
}
</script>

<template>
  <div class="tasks-page">
    <div class="page-head">
      <div>
        <h1 class="page-title">任务管理</h1>
        <p class="page-desc">
          跨活动汇总视图 · 共 {{ filtered.length }} 条
          <span v-if="filter.quick === 'overdue'" class="warn-note">逾期任务优先展示</span>
        </p>
      </div>
      <div class="page-actions">
        <button class="btn btn-ghost" @click="goActivities()">查看活动</button>
        <button class="btn btn-primary" @click="newTask()">
          <AppIcon name="plus" :size="16" />
          新建任务
        </button>
      </div>
    </div>

    <section class="glass filter-bar">
      <div class="quick-tabs">
        <button
          v-for="tab in quickTabs"
          :key="tab.key"
          :class="{ active: filter.quick === tab.key }"
          @click="nav.taskFilter.quick = tab.key; nav.taskFilter.status = 'all'"
        >
          {{ tab.label }}
          <span class="count">{{ counts[tab.key] }}</span>
        </button>
      </div>

      <div class="filter-right">
        <div class="search-box">
          <AppIcon name="search" :size="15" />
          <input v-model="nav.taskFilter.keyword" placeholder="搜索任务" aria-label="搜索任务" />
        </div>
        <select v-model="nav.taskFilter.activityId" class="select select-sm" aria-label="按活动筛选">
          <option :value="null">全部活动</option>
          <option v-for="a in activityOptions" :key="a.id" :value="a.id">{{ a.name }}</option>
        </select>
        <select v-model="nav.taskFilter.businessId" class="select select-sm" aria-label="按业务筛选">
          <option :value="null">全部业务</option>
          <option value="__none__">未归属</option>
          <option v-for="b in state.businesses.filter((x) => x.status === 'active')" :key="b.id" :value="b.id">
            {{ b.name }}
          </option>
        </select>
        <select
          v-model="nav.taskFilter.status"
          class="select select-sm"
          :disabled="filter.quick !== 'all'"
          aria-label="按状态筛选"
        >
          <option v-for="o in statusOptions" :key="o.value" :value="o.value">{{ o.label }}</option>
        </select>
        <button v-if="hasFilter" class="btn btn-quiet btn-sm" @click="clearFilter">
          <AppIcon name="refresh" :size="14" />
          清除
        </button>
      </div>
    </section>

    <section class="glass list-card">
      <div v-if="filtered.length" class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th style="width: 29%">任务</th>
              <th style="width: 16%">所属活动</th>
              <th style="width: 10%">状态</th>
              <th style="width: 12%">开始时间</th>
              <th style="width: 12%">截止时间</th>
              <th style="width: 11%">下次提醒</th>
              <th style="width: 11%">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="task in filtered" :key="task.id" class="row-clickable" @click="openTask(task.id)">
              <td>
                <div class="task-cell">
                  <button
                    class="check-btn"
                    :class="{ checked: task.status === 'done' }"
                    :aria-label="task.status === 'done' ? `重新打开 ${task.name}` : `完成 ${task.name}`"
                    @click.stop="toggleDone(task)"
                  >
                    <AppIcon name="check" :size="11" :stroke="2.6" />
                  </button>
                  <div class="task-text">
                    <strong :class="{ done: task.status === 'done' }">{{ task.name }}</strong>
                    <em>
                      {{ task.description || '无描述' }}
                      <span v-if="task.sourceTemplateId" class="tpl-tag">模板生成</span>
                    </em>
                  </div>
                </div>
              </td>
              <td>
                <button class="act-link" @click.stop="openActivity(task.activityId)">
                  {{ activityName(task.activityId) }}
                </button>
              </td>
              <td><StatusPill :status="displayStatus(task)" dot /></td>
              <td class="mono time-cell">
                {{ task.startAt ? formatDate(task.startAt) + ' ' + formatTime(task.startAt) : '未设置' }}
              </td>
              <td class="mono time-cell" :class="{ danger: displayStatus(task) === 'overdue', soon: dueSoon(task) }">
                {{ task.dueAt ? formatDate(task.dueAt) + ' ' + formatTime(task.dueAt) : '未设置' }}
              </td>
              <td>
                <span v-if="nextReminder(task.id)" class="remind-cell">
                  <AppIcon name="bell" :size="12" />
                  {{ formatDateTime(nextReminder(task.id)!.remindAt) }}
                </span>
                <span v-else-if="lastReminder(task.id)" class="remind-cell muted">
                  <AppIcon name="bell" :size="12" />
                  {{ formatDateTime(lastReminder(task.id)!.remindAt) }}
                </span>
                <span v-else class="muted-cell">—</span>
              </td>
              <td>
                <div class="row-actions" @click.stop>
                  <button
                    v-if="task.status !== 'done' && task.status !== 'cancelled'"
                    class="link-btn"
                    @click="quickComplete(task)"
                  >
                    完成
                  </button>
                  <button v-else class="link-btn" @click="toggleDone(task)">
                    {{ task.status === 'cancelled' ? '恢复' : '重开' }}
                  </button>
                  <button
                    v-if="task.status !== 'done' && task.status !== 'cancelled'"
                    class="link-btn"
                    @click="delayTarget = task"
                  >
                    延期
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <EmptyState v-else-if="hasFilter" title="没有符合条件的任务" desc="换个筛选条件，或清除筛选查看全部任务。">
        <button class="btn btn-ghost btn-sm" @click="clearFilter">清除筛选</button>
      </EmptyState>

      <EmptyState v-else title="还没有任务" desc="任务必须归属一个活动，可以在活动详情里从模板批量生成。">
        <button class="btn btn-primary btn-sm" @click="newTask()">新建任务</button>
      </EmptyState>
    </section>

    <DelayDialog
      v-if="delayTarget"
      :task-name="delayTarget.name"
      :current-due="delayTarget.dueAt"
      :pending-reminders="pendingReminderCount(delayTarget.id)"
      @cancel="delayTarget = null"
      @confirm="onDelay"
    />
  </div>
</template>

<style scoped>
.tasks-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.warn-note {
  margin-left: 8px;
  font-size: 11px;
  color: var(--danger);
  background: var(--danger-soft);
  padding: 1px 6px;
  border-radius: 6px;
}

.filter-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border-radius: var(--r-lg);
  flex-wrap: wrap;
}
.quick-tabs {
  display: inline-flex;
  gap: 2px;
  padding: 3px;
  border-radius: var(--r-pill);
  background: rgba(255, 255, 255, 0.6);
}
.quick-tabs button {
  height: 32px;
  padding: 0 12px;
  border-radius: var(--r-pill);
  font-size: 12.5px;
  color: var(--text-secondary);
  display: inline-flex;
  align-items: center;
  gap: 6px;
  transition: all 0.16s ease;
}
.quick-tabs button:hover {
  color: var(--text-primary);
}
.quick-tabs button.active {
  background: #fff;
  color: var(--text-primary);
  font-weight: 600;
  box-shadow: var(--shadow-1);
}
.quick-tabs .count {
  font-size: 10.5px;
  color: var(--text-tertiary);
  background: rgba(40, 51, 77, 0.05);
  border-radius: 999px;
  padding: 0 5px;
}

.filter-right {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
  flex-wrap: wrap;
}
.search-box {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 38px;
  padding: 0 12px;
  width: 190px;
  border-radius: var(--r-md);
  background: rgba(255, 255, 255, 0.8);
  border: 1px solid var(--border-soft);
}
.search-box svg {
  color: var(--text-tertiary);
}
.search-box input {
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  font-size: 13px;
}
.select-sm {
  height: 38px;
  min-height: 38px;
  width: auto;
  min-width: 112px;
  font-size: 12.5px;
  padding: 0 30px 0 10px;
}

.list-card {
  padding: 18px 10px 10px;
  border-radius: var(--r-xl);
}
.row-clickable {
  cursor: pointer;
}
.task-cell {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}
.check-btn {
  width: 18px;
  height: 18px;
  margin-top: 2px;
  flex: none;
  border-radius: 6px;
  border: 1.5px solid rgba(40, 51, 77, 0.2);
  background: rgba(255, 255, 255, 0.8);
  color: transparent;
  display: grid;
  place-items: center;
  transition: all 0.16s ease;
}
.check-btn:hover {
  border-color: var(--success);
  color: var(--success);
  background: var(--success-soft);
}
.check-btn.checked {
  background: linear-gradient(140deg, #6fdcb4, #42c99a);
  border-color: transparent;
  color: #fff;
}
.task-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.task-text strong {
  font-size: 13px;
  font-weight: 600;
}
.task-text strong.done {
  color: var(--text-tertiary);
  text-decoration: line-through;
}
.task-text em {
  font-style: normal;
  font-size: 11px;
  color: var(--text-tertiary);
  display: flex;
  align-items: center;
  gap: 6px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tpl-tag {
  font-size: 9.5px;
  padding: 0 5px;
  border-radius: 4px;
  color: #7a58e0;
  background: var(--purple-soft);
}
.act-link {
  font-size: 12.5px;
  color: var(--text-secondary);
  text-align: left;
}
.act-link:hover {
  color: var(--primary);
  text-decoration: underline;
}
.time-cell {
  font-size: 12px;
  color: var(--text-secondary);
}
.time-cell.danger {
  color: var(--danger);
  font-weight: 600;
}
.time-cell.soon {
  color: #c9761f;
}
.remind-cell.muted {
  color: var(--text-tertiary);
}
.remind-cell {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11.5px;
  color: var(--text-secondary);
  font-variant-numeric: tabular-nums;
}
.muted-cell {
  color: var(--text-tertiary);
  font-size: 12px;
}
.row-actions {
  display: flex;
  gap: 10px;
  white-space: nowrap;
}
.link-btn {
  font-size: 12px;
  color: var(--primary);
  font-weight: 500;
}
.link-btn:hover {
  text-decoration: underline;
}
</style>
