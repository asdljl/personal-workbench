<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '../components/AppIcon.vue'
import EmptyState from '../components/EmptyState.vue'
import { goTasks, nav, openTask } from '../composables/useNavigation'
import {
  markAllRemindersHandled,
  reminderBuckets,
  setReminderStatus,
  state,
} from '../store/workspace'
import { notificationPermission, refreshPermission } from '../composables/useNotifications'
import { toastSuccess } from '../composables/useToast'
import { dateKey, formatDate, formatTime, formatRelativeDay, isToday } from '../utils/date'
import type { ReminderRow } from '../store/workspace'

const tabs = [
  { key: 'today', label: '今日', tone: 'green' },
  { key: 'upcoming', label: '即将', tone: 'orange' },
  { key: 'overdue', label: '逾期', tone: 'red' },
  { key: 'history', label: '历史', tone: 'gray' },
] as const

const rows = computed(() => reminderBuckets.value[nav.reminderTab] as ReminderRow[])

const grouped = computed(() => {
  const map = new Map<string, ReminderRow[]>()
  for (const row of rows.value) {
    const key = dateKey(row.reminder.remindAt)
    if (!map.has(key)) map.set(key, [])
    map.get(key)!.push(row)
  }
  return Array.from(map.entries())
})

const typeLabel: Record<string, string> = {
  start: '开始提醒',
  due: '截止提醒',
  custom: '自定义',
  overdue: '逾期提醒',
}

function handle(row: ReminderRow) {
  setReminderStatus(row.reminder.id, 'handled')
  toastSuccess('已标记处理', `「${row.task.name}」的提醒已归入历史`)
}

function handleAll() {
  const ids = rows.value.filter((r) => r.reminder.status !== 'handled').map((r) => r.reminder.id)
  if (!ids.length) return
  markAllRemindersHandled(ids)
  toastSuccess('批量处理完成', `已标记 ${ids.length} 条提醒`)
}

const permissionText = computed(() => {
  if (!state.preferences.desktopNotification) return '桌面通知已关闭'
  switch (notificationPermission.value) {
    case 'granted':
      return '桌面通知已授权'
    case 'denied':
      return '桌面通知被拒绝'
    case 'unsupported':
      return '当前环境不支持桌面通知'
    default:
      return '桌面通知未授权'
  }
})
</script>

<template>
  <div class="reminders-page">
    <div class="page-head">
      <div>
        <h1 class="page-title">提醒中心</h1>
        <p class="page-desc">按紧急程度集中处理 · 任务完成后未触发的提醒会自动失效</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-ghost" @click="refreshPermission()">
          <AppIcon name="bell" :size="15" />
          {{ permissionText }}
        </button>
        <button class="btn btn-primary" :disabled="!rows.length" @click="handleAll">
          <AppIcon name="check" :size="15" />
          全部标记已处理
        </button>
      </div>
    </div>

    <section class="glass tabs-bar">
      <div class="tabs-inline">
        <button
          v-for="tab in tabs"
          :key="tab.key"
          :class="{ active: nav.reminderTab === tab.key }"
          @click="nav.reminderTab = tab.key"
        >
          {{ tab.label }}
          <span class="count" :class="tab.tone">{{ reminderBuckets[tab.key].length }}</span>
        </button>
      </div>
      <span class="hint">
        <AppIcon name="info" :size="13" />
        应用运行期间每 20 秒检查一次待触发提醒
      </span>
    </section>

    <section v-if="rows.length" class="reminder-groups">
      <div v-for="[day, items] in grouped" :key="day" class="group">
        <div class="group-head">
          <span class="group-date">{{ formatDate(day) }}</span>
          <span class="group-rel">{{ formatRelativeDay(day) }}</span>
          <span class="group-count">{{ items.length }} 条</span>
        </div>

        <div class="glass group-list">
          <article
            v-for="row in items"
            :key="row.reminder.id"
            class="reminder-item"
            :class="{ overdue: row.overdue }"
            tabindex="0"
            role="button"
            @click="openTask(row.task.id)"
            @keydown.enter="openTask(row.task.id)"
          >
            <div class="time-col">
              <strong class="mono">{{ formatTime(row.reminder.remindAt) }}</strong>
              <span>{{ typeLabel[row.reminder.type] }}</span>
            </div>

            <div class="item-main">
              <div class="item-title">
                {{ row.task.name }}
                <span v-if="isToday(row.reminder.remindAt)" class="badge badge-green">今日</span>
                <span v-if="row.overdue" class="badge badge-red">已逾期</span>
              </div>
              <div class="item-sub">
                <AppIcon name="calendar" :size="12" />
                {{ row.activity?.name ?? '未知活动' }}
                <span class="dot-sep">·</span>
                {{ state.businesses.find((b) => b.id === row.activity?.businessId)?.name ?? '未归属业务' }}
              </div>
            </div>

            <div class="status-col">
              <span
                class="badge"
                :class="
                  row.reminder.status === 'handled'
                    ? 'badge-green'
                    : row.reminder.status === 'triggered'
                      ? 'badge-orange'
                      : row.reminder.status === 'cancelled'
                        ? 'badge-gray'
                        : 'badge-blue'
                "
              >
                {{
                  row.reminder.status === 'handled'
                    ? '已处理'
                    : row.reminder.status === 'triggered'
                      ? '已触发'
                      : row.reminder.status === 'cancelled'
                        ? '已失效'
                        : '待触发'
                }}
              </span>
            </div>

            <div class="action-col" @click.stop>
              <button class="btn btn-ghost btn-sm" @click="openTask(row.task.id)">查看任务</button>
              <button
                v-if="row.reminder.status !== 'handled' && row.reminder.status !== 'cancelled'"
                class="btn btn-quiet btn-sm"
                @click="handle(row)"
              >
                标记已处理
              </button>
            </div>
          </article>
        </div>
      </div>
    </section>

    <EmptyState
      v-else
      :title="
        nav.reminderTab === 'history'
          ? '暂无历史提醒'
          : nav.reminderTab === 'overdue'
            ? '没有逾期提醒'
            : nav.reminderTab === 'upcoming'
              ? '近期没有即将触发的提醒'
              : '今天没有待处理提醒'
      "
      :desc="
        nav.reminderTab === 'history'
          ? '处理过的提醒会保留在这里，方便回溯。'
          : '给任务设置开始时间、截止时间或多个自定义提醒，就会在这里出现。'
      "
    >
      <button class="btn btn-ghost btn-sm" @click="goTasks({ quick: 'all' })">去任务列表</button>
    </EmptyState>
  </div>
</template>

<style scoped>
.reminders-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.tabs-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  border-radius: var(--r-lg);
  flex-wrap: wrap;
}
.tabs-inline {
  display: inline-flex;
  gap: 2px;
  padding: 3px;
  border-radius: var(--r-pill);
  background: rgba(255, 255, 255, 0.6);
}
.tabs-inline button {
  height: 32px;
  padding: 0 14px;
  border-radius: var(--r-pill);
  font-size: 12.5px;
  color: var(--text-secondary);
  display: inline-flex;
  align-items: center;
  gap: 6px;
  transition: all 0.16s ease;
}
.tabs-inline button:hover {
  color: var(--text-primary);
}
.tabs-inline button.active {
  background: #fff;
  color: var(--text-primary);
  font-weight: 600;
  box-shadow: var(--shadow-1);
}
.count {
  font-size: 10.5px;
  padding: 0 5px;
  border-radius: 999px;
  background: rgba(40, 51, 77, 0.05);
  color: var(--text-tertiary);
}
.count.red {
  color: #d64d4d;
  background: var(--danger-soft);
}
.count.orange {
  color: #c9761f;
  background: var(--warning-soft);
}
.count.green {
  color: #1f9d78;
  background: var(--success-soft);
}
.hint {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  color: var(--text-tertiary);
}

.reminder-groups {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.group-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 4px 8px;
}
.group-date {
  font-size: 13px;
  font-weight: 600;
}
.group-rel {
  font-size: 11px;
  color: var(--primary);
  background: var(--primary-soft);
  padding: 1px 7px;
  border-radius: 6px;
}
.group-count {
  margin-left: auto;
  font-size: 11px;
  color: var(--text-tertiary);
}
.group-list {
  padding: 6px 8px;
  border-radius: var(--r-xl);
}
.reminder-item {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 12px 12px;
  border-radius: 14px;
  cursor: pointer;
  transition: background 0.14s ease;
  outline: none;
  border-bottom: 1px solid var(--border-line);
}
.group-list .reminder-item:last-child {
  border-bottom: none;
}
.reminder-item:hover {
  background: rgba(255, 255, 255, 0.7);
}
.reminder-item:focus-visible {
  box-shadow: 0 0 0 2px rgba(67, 139, 255, 0.35);
}
.reminder-item.overdue {
  background: rgba(240, 100, 100, 0.04);
}
.time-col {
  width: 78px;
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.time-col strong {
  font-size: 15px;
  font-weight: 700;
  letter-spacing: -0.2px;
}
.time-col span {
  font-size: 10.5px;
  color: var(--text-tertiary);
}
.item-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.item-title {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 13px;
  font-weight: 600;
}
.item-title .badge {
  height: 18px;
  font-size: 10px;
  padding: 0 6px;
}
.item-sub {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  color: var(--text-secondary);
}
.dot-sep {
  color: var(--text-tertiary);
}
.status-col {
  flex: none;
}
.action-col {
  display: flex;
  gap: 4px;
  flex: none;
}

@media (max-width: 1180px) {
  .action-col .btn-quiet {
    display: none;
  }
}
</style>
