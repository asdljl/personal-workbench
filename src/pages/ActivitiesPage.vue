<script setup lang="ts">
import { computed, ref } from 'vue'
import AppIcon from '../components/AppIcon.vue'
import StatusPill from '../components/StatusPill.vue'
import EmptyState from '../components/EmptyState.vue'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import { nav, newActivity, openActivity } from '../composables/useNavigation'
import {
  activityProgress,
  activityState,
  businessById,
  definitionsOfTemplate,
  setActivityStatus,
  state,
} from '../store/workspace'
import type { Activity } from '../types'
import { formatRange } from '../utils/date'
import { toastSuccess } from '../composables/useToast'

const filter = computed(() => nav.activityFilter)
const confirmTarget = ref<Activity | null>(null)

const rangeOptions = [
  { value: 'all', label: '全部时间' },
  { value: '7d', label: '未来 7 天' },
  { value: '30d', label: '未来 30 天' },
  { value: '90d', label: '未来 90 天' },
] as const

const filtered = computed(() => {
  const f = filter.value
  const now = Date.now()
  const keyword = f.keyword.trim().toLowerCase()
  const horizon = f.range === 'all' ? null : now + Number(f.range.replace('d', '')) * 86400000

  return state.activities
    .filter((a) => {
      if (f.status === 'all') {
        if (a.status === 'archived') return false
      } else if (activityState(a) !== f.status) {
        return false
      }
      if (f.businessId) {
        if (f.businessId === '__none__' ? a.businessId !== null : a.businessId !== f.businessId) return false
      }
      if (keyword && !`${a.name} ${a.description}`.toLowerCase().includes(keyword)) return false
      if (f.date) {
        // 活动区间覆盖所选日期即算命中；没有起止时间的活动不参与日期筛选
        if (!a.startAt && !a.endAt) return false
        const dayStart = new Date(`${f.date}T00:00:00`).getTime()
        const dayEnd = dayStart + 86400000 - 1
        const start = a.startAt ? new Date(a.startAt).getTime() : 0
        const end = a.endAt ? new Date(a.endAt).getTime() : Number.MAX_SAFE_INTEGER
        if (end < dayStart || start > dayEnd) return false
      }
      if (horizon) {
        const end = a.endAt ? new Date(a.endAt).getTime() : Number.MAX_SAFE_INTEGER
        const start = a.startAt ? new Date(a.startAt).getTime() : 0
        if (end < now || start > horizon) return false
      }
      return true
    })
    .sort((a, b) => {
      const as = a.startAt ? new Date(a.startAt).getTime() : Number.MAX_SAFE_INTEGER
      const bs = b.startAt ? new Date(b.startAt).getTime() : Number.MAX_SAFE_INTEGER
      return as - bs
    })
})

const dateLabel = computed(() => {
  if (!filter.value.date) return ''
  const d = new Date(`${filter.value.date}T00:00:00`)
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`
})

const hasFilter = computed(
  () =>
    Boolean(filter.value.keyword) ||
    Boolean(filter.value.businessId) ||
    filter.value.status !== 'all' ||
    filter.value.range !== 'all' ||
    Boolean(filter.value.date),
)

function clearFilter() {
  nav.activityFilter = { keyword: '', businessId: null, status: 'all', range: 'all', date: null }
}

function confirmArchive() {
  if (!confirmTarget.value) return
  setActivityStatus(confirmTarget.value.id, 'archived')
  toastSuccess('活动已归档', `「${confirmTarget.value.name}」已移出进行中列表`)
  confirmTarget.value = null
}

function attributeSummary(activity: Activity) {
  const defs = definitionsOfTemplate(activity.attributeTemplateId)
  if (!defs.length) return '未使用属性模板'
  return `${defs.length} 个字段 · ${defs.slice(0, 2).map((d) => d.name).join('、')}`
}
</script>

<template>
  <div class="activities-page">
    <div class="page-head">
      <div>
        <h1 class="page-title">活动管理</h1>
        <p class="page-desc">
          以活动为中心组织任务 · 共 {{ filtered.length }} 个活动
          <span v-if="hasFilter" class="filtering">已筛选</span>
        </p>
      </div>
      <div class="page-actions">
        <button class="btn btn-primary" @click="newActivity()">
          <AppIcon name="plus" :size="16" />
          创建活动
        </button>
      </div>
    </div>

    <section class="glass filter-bar">
      <div class="search-box">
        <AppIcon name="search" :size="15" />
        <input v-model="nav.activityFilter.keyword" placeholder="搜索活动名称或描述" aria-label="搜索活动" />
      </div>

      <div class="quick-seg">
        <button :class="{ active: filter.status === 'all' }" @click="nav.activityFilter.status = 'all'">全部</button>
        <button :class="{ active: filter.status === 'ongoing' }" @click="nav.activityFilter.status = 'ongoing'">进行中</button>
        <button :class="{ active: filter.status === 'planning' }" @click="nav.activityFilter.status = 'planning'">筹备中</button>
        <button :class="{ active: filter.status === 'ended' }" @click="nav.activityFilter.status = 'ended'">已结束</button>
        <button :class="{ active: filter.status === 'archived' }" @click="nav.activityFilter.status = 'archived'">已归档</button>
      </div>

      <button v-if="filter.date" class="date-chip" @click="nav.activityFilter.date = null">
        <AppIcon name="calendar" :size="13" />
        {{ dateLabel }}
        <AppIcon name="close" :size="12" />
      </button>

      <div class="filter-right">
        <select v-model="nav.activityFilter.businessId" class="select select-sm" aria-label="按业务筛选">
          <option :value="null">全部业务</option>
          <option value="__none__">未归属业务</option>
          <option v-for="b in state.businesses.filter((x) => x.status === 'active')" :key="b.id" :value="b.id">
            {{ b.name }}
          </option>
        </select>

        <select v-model="nav.activityFilter.range" class="select select-sm" aria-label="按时间范围筛选">
          <option v-for="o in rangeOptions" :key="o.value" :value="o.value">{{ o.label }}</option>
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
              <th style="width: 34%">活动</th>
              <th style="width: 13%">归属业务</th>
              <th style="width: 11%">状态</th>
              <th style="width: 17%">活动周期</th>
              <th style="width: 15%">任务进度</th>
              <th style="width: 10%">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="act in filtered" :key="act.id" class="row-clickable" @click="openActivity(act.id)">
              <td>
                <div class="cell-title">
                  <span
                    class="mini-thumb"
                    :style="{ background: `linear-gradient(140deg, ${businessById(act.businessId)?.color ?? '#9C7BF0'}, #c3d2ff)` }"
                  >
                    {{ act.name.slice(0, 1) }}
                  </span>
                  <span class="title-stack">
                    <strong>{{ act.name }}</strong>
                    <em>{{ attributeSummary(act) }}</em>
                  </span>
                </div>
              </td>
              <td>
                <span v-if="act.businessId" class="biz-cell">
                  <i class="biz-dot" :style="{ background: businessById(act.businessId)?.color }" />
                  {{ businessById(act.businessId)?.name }}
                </span>
                <span v-else class="badge badge-gray">未归属</span>
              </td>
              <td><StatusPill :status="activityState(act)" dot /></td>
              <td class="mono time-cell">{{ formatRange(act.startAt, act.endAt) }}</td>
              <td>
                <div class="progress-cell">
                  <div class="progress">
                    <span :style="{ width: activityProgress(act.id).percent + '%' }" />
                  </div>
                  <em>{{ activityProgress(act.id).done }}/{{ activityProgress(act.id).total }}</em>
                </div>
              </td>
              <td>
                <div class="row-actions" @click.stop>
                  <button class="link-btn" @click="openActivity(act.id, 'edit')">编辑</button>
                  <button
                    v-if="act.status !== 'archived'"
                    class="link-btn danger"
                    @click="confirmTarget = act"
                  >
                    归档
                  </button>
                  <span v-else class="badge badge-gray">已归档</span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <EmptyState
        v-else-if="hasFilter"
        title="没有符合条件的活动"
        desc="尝试调整关键词、业务或时间范围。"
      >
        <button class="btn btn-ghost btn-sm" @click="clearFilter">清除筛选</button>
      </EmptyState>

      <EmptyState
        v-else
        title="还没有活动"
        desc="创建活动时可以一次勾选多个模板任务，系统会批量生成独立任务。"
      >
        <button class="btn btn-primary btn-sm" @click="newActivity()">创建第一个活动</button>
      </EmptyState>
    </section>

    <ConfirmDialog
      v-if="confirmTarget"
      title="归档这个活动？"
      :description="`「${confirmTarget.name}」将从活动列表中隐藏，关联任务和提醒保留但不再统计。归档不会删除数据。`"
      confirm-text="确认归档"
      tone="danger"
      icon="archive"
      @cancel="confirmTarget = null"
      @confirm="confirmArchive"
    />
  </div>
</template>

<style scoped>
.activities-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.filtering {
  margin-left: 8px;
  font-size: 11px;
  color: var(--primary);
  background: var(--primary-soft);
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
.search-box {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 38px;
  padding: 0 12px;
  min-width: 220px;
  flex: 0 1 260px;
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
.quick-seg {
  display: inline-flex;
  gap: 4px;
  padding: 4px;
  border-radius: 14px;
  background: rgba(238, 242, 250, 0.9);
  border: 1px solid var(--border-soft);
}
.quick-seg button {
  height: 30px;
  padding: 0 13px;
  border-radius: 10px;
  font-size: 12.5px;
  color: var(--text-secondary);
  background: rgba(255, 255, 255, 0.75);
  border: 1px solid transparent;
  transition: all 0.16s ease;
}
.quick-seg button:hover {
  color: var(--text-primary);
  background: #fff;
  border-color: var(--border-line);
}
.quick-seg button.active {
  background: linear-gradient(135deg, #6aa2ff, #438bff);
  color: #fff;
  font-weight: 600;
  border-color: transparent;
  box-shadow: 0 6px 14px rgba(67, 139, 255, 0.28);
}
.date-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 10px;
  border-radius: 10px;
  font-size: 12px;
  color: #2f74e8;
  background: var(--primary-soft);
  border: 1px solid rgba(67, 139, 255, 0.24);
}
.filter-right {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}
.select-sm {
  height: 38px;
  min-height: 38px;
  width: auto;
  min-width: 120px;
  font-size: 12.5px;
  padding: 0 30px 0 10px;
  border-radius: var(--r-md);
}

.list-card {
  padding: 18px 10px 10px;
  border-radius: var(--r-xl);
}
.table th {
  padding-left: 14px;
}
.row-clickable {
  cursor: pointer;
}
.mini-thumb {
  width: 32px;
  height: 32px;
  border-radius: 10px;
  flex: none;
  display: grid;
  place-items: center;
  color: #fff;
  font-size: 13px;
  font-weight: 700;
}
.title-stack {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.title-stack strong {
  font-size: 13px;
  font-weight: 600;
}
.title-stack em {
  font-style: normal;
  font-size: 11px;
  color: var(--text-tertiary);
}
.biz-cell {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
}
.biz-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
}
.time-cell {
  font-size: 12px;
  color: var(--text-secondary);
}
.progress-cell {
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: 150px;
}
.progress-cell .progress {
  flex: 1;
  height: 5px;
}
.progress-cell em {
  font-style: normal;
  font-size: 11px;
  color: var(--text-secondary);
  font-variant-numeric: tabular-nums;
}
.row-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}
.link-btn {
  font-size: 12px;
  color: var(--primary);
  font-weight: 500;
}
.link-btn:hover {
  text-decoration: underline;
}
.link-btn.danger {
  color: var(--danger);
}
</style>
