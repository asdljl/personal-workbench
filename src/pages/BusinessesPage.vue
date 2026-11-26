<script setup lang="ts">
import { computed, ref } from 'vue'
import AppIcon from '../components/AppIcon.vue'
import EmptyState from '../components/EmptyState.vue'
import { newBusiness, openBusiness } from '../composables/useNavigation'
import { isOverdue, state } from '../store/workspace'
import type { GameBusiness } from '../types'

const showArchived = ref(false)

const active = computed(() =>
  state.businesses
    .filter((b) => b.status === 'active')
    .sort((a, b) => a.name.localeCompare(b.name, 'zh')),
)
const archived = computed(() => state.businesses.filter((b) => b.status === 'archived'))

function metrics(b: GameBusiness) {
  const activities = state.activities.filter((a) => a.businessId === b.id && a.status !== 'archived')
  const activityIds = new Set(activities.map((a) => a.id))
  const tasks = state.tasks.filter((t) => activityIds.has(t.activityId) && !t.archivedAt)
  return {
    activities: activities.length,
    pending: tasks.filter((t) => t.status !== 'done' && t.status !== 'cancelled').length,
    overdue: tasks.filter((t) => isOverdue(t)).length,
    templates: state.taskTemplates.filter((t) => t.scope === 'business' && t.businessId === b.id).length,
  }
}
</script>

<template>
  <div class="businesses-page">
    <div class="page-head">
      <div>
        <h1 class="page-title">游戏业务</h1>
        <p class="page-desc">
          {{ active.length }} 个运营中业务 · 业务可拥有专属任务模板与属性字段
        </p>
      </div>
      <div class="page-actions">
        <button class="btn btn-primary" @click="newBusiness()">
          <AppIcon name="plus" :size="16" />
          新增业务
        </button>
      </div>
    </div>

    <div v-if="active.length" class="biz-grid">
      <article
        v-for="biz in active"
        :key="biz.id"
        class="biz-card glass hover-lift"
        tabindex="0"
        role="button"
        @click="openBusiness(biz.id)"
        @keydown.enter="openBusiness(biz.id)"
      >
        <div class="biz-top">
          <span class="biz-avatar" :style="{ background: `linear-gradient(140deg, ${biz.color}, ${biz.color}9c)` }">
            <img v-if="biz.iconUrl" :src="biz.iconUrl" alt="" class="biz-avatar-img" />
            <template v-else>{{ biz.name.slice(0, 1) }}</template>
          </span>
          <div class="biz-head-text">
            <h3>{{ biz.name }}</h3>
            <span class="badge badge-green"><i class="badge-dot" />运营中</span>
          </div>
          <button class="more-btn" aria-label="编辑业务" @click.stop="openBusiness(biz.id, 'edit')">
            <AppIcon name="edit" :size="15" />
          </button>
        </div>

        <p class="biz-desc">{{ biz.description || '暂无业务描述' }}</p>

        <div class="biz-metrics">
          <div class="metric">
            <strong>{{ metrics(biz).activities }}</strong>
            <span>关联活动</span>
          </div>
          <div class="metric">
            <strong>{{ metrics(biz).pending }}</strong>
            <span>待办任务</span>
          </div>
          <div class="metric" :class="{ alert: metrics(biz).overdue > 0 }">
            <strong>{{ metrics(biz).overdue }}</strong>
            <span>逾期</span>
          </div>
          <div class="metric">
            <strong>{{ metrics(biz).templates }}</strong>
            <span>专属模板</span>
          </div>
        </div>

        <div class="biz-foot">
          <span class="foot-link">查看业务详情</span>
          <AppIcon name="arrowRight" :size="14" />
        </div>
      </article>
    </div>

    <EmptyState v-else title="还没有游戏业务" desc="先创建业务，再把活动和专属任务模板归到业务下。">
      <button class="btn btn-primary btn-sm" @click="newBusiness()">新增业务</button>
    </EmptyState>

    <section v-if="archived.length" class="archived-block">
      <button class="archived-toggle" @click="showArchived = !showArchived">
        <AppIcon :name="showArchived ? 'chevronDown' : 'chevronRight'" :size="14" />
        已归档业务 {{ archived.length }}
      </button>
      <div v-if="showArchived" class="archived-list">
        <button v-for="biz in archived" :key="biz.id" class="archived-row" @click="openBusiness(biz.id)">
          <span class="archived-dot" :style="{ background: biz.color }" />
          <span>{{ biz.name }}</span>
          <span class="badge badge-gray">已归档</span>
          <AppIcon name="chevronRight" :size="14" class="ml-auto" />
        </button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.businesses-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.biz-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 16px;
}
.biz-card {
  padding: 18px;
  border-radius: var(--r-xl);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 12px;
  outline: none;
}
.biz-card:focus-visible {
  box-shadow: 0 0 0 3px rgba(67, 139, 255, 0.24), var(--shadow-2);
}
.biz-avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.biz-top {
  display: flex;
  align-items: center;
  gap: 11px;
}
.biz-avatar {
  width: 46px;
  height: 46px;
  border-radius: 15px;
  overflow: hidden;
  display: grid;
  place-items: center;
  color: #fff;
  font-size: 18px;
  font-weight: 700;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.35), 0 8px 18px rgba(45, 62, 94, 0.14);
}
.biz-head-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  align-items: flex-start;
}
.biz-head-text h3 {
  font-size: 15px;
  font-weight: 700;
}
.biz-head-text .badge {
  height: 18px;
  font-size: 10px;
  padding: 0 7px;
}
.more-btn {
  width: 30px;
  height: 30px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  color: var(--text-tertiary);
  background: rgba(255, 255, 255, 0.6);
}
.more-btn:hover {
  background: #fff;
  color: var(--primary);
  box-shadow: var(--shadow-1);
}
.biz-desc {
  font-size: 12px;
  color: var(--text-secondary);
  line-height: 1.65;
  min-height: 38px;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.biz-metrics {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
  padding: 10px 8px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.55);
}
.metric {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
}
.metric strong {
  font-size: 17px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.metric span {
  font-size: 10px;
  color: var(--text-tertiary);
}
.metric.alert strong {
  color: var(--danger);
}
.biz-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11.5px;
  color: var(--text-tertiary);
}
.biz-card:hover .foot-link {
  color: var(--primary);
}
.archived-block {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 4px;
}
.archived-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--text-secondary);
  padding: 4px 2px;
  width: fit-content;
}
.archived-toggle:hover {
  color: var(--text-primary);
}
.archived-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.archived-row {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 10px 14px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.5);
  font-size: 12.5px;
  text-align: left;
}
.archived-row:hover {
  background: rgba(255, 255, 255, 0.8);
}
.archived-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  opacity: 0.6;
}
.ml-auto {
  margin-left: auto;
  color: var(--text-tertiary);
}
</style>
