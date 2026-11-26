<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from './AppIcon.vue'
import { nav, go, type PageKey } from '../composables/useNavigation'
import { reminderBuckets, state, unreadNotifications } from '../store/workspace'

interface NavItem {
  key: PageKey
  label: string
  icon: string
  badge?: number
}

const pendingReminders = computed(
  () =>
    reminderBuckets.value.today.length +
    reminderBuckets.value.upcoming.length +
    reminderBuckets.value.overdue.length,
)

const items = computed<NavItem[]>(() => [
  { key: 'dashboard', label: '工作台首页', icon: 'dashboard' },
  { key: 'businesses', label: '游戏业务', icon: 'gamepad' },
  { key: 'activities', label: '活动管理', icon: 'calendar' },
  { key: 'tasks', label: '任务管理', icon: 'tasks' },
  { key: 'reminders', label: '提醒中心', icon: 'bell', badge: unreadNotifications.value || pendingReminders.value },
  { key: 'settings', label: '配置中心', icon: 'settings' },
])

const todayLabel = computed(() => {
  const d = new Date()
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`
})
</script>

<template>
  <aside class="sidebar">
    <div class="brand">
      <div class="brand-mark">
        <AppIcon name="gamepad" :size="22" :stroke="1.6" />
      </div>
      <div class="brand-text">
        <strong>个人工作台</strong>
        <span>游戏活动管理</span>
      </div>
    </div>

    <div class="today-pill">
      <AppIcon name="calendar" :size="15" />
      <span>{{ todayLabel }}</span>
      <span class="today-dot" />
    </div>

    <nav class="nav" aria-label="主导航">
      <button
        v-for="item in items"
        :key="item.key"
        class="nav-item"
        :class="{ active: nav.page === item.key }"
        :aria-current="nav.page === item.key ? 'page' : undefined"
        @click="go(item.key)"
      >
        <AppIcon :name="item.icon" :size="19" />
        <span class="nav-label">{{ item.label }}</span>
        <span v-if="item.badge" class="nav-badge">{{ item.badge > 99 ? '99+' : item.badge }}</span>
      </button>
    </nav>

    <div class="sidebar-foot">
      <div class="foot-stat">
        <span class="dot blue" />
        <span>{{ state.businesses.filter((b) => b.status === 'active').length }} 个业务</span>
        <span class="sep" />
        <span>{{ state.activities.filter((a) => a.status !== 'archived').length }} 个活动</span>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.sidebar {
  width: var(--sidebar-w);
  flex: 0 0 var(--sidebar-w);
  height: 100vh;
  display: flex;
  flex-direction: column;
  padding: 16px 14px 14px;
  background: rgba(255, 255, 255, 0.55);
  border-right: 1px solid rgba(255, 255, 255, 0.7);
  backdrop-filter: blur(24px) saturate(150%);
  -webkit-backdrop-filter: blur(24px) saturate(150%);
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 8px 14px;
}

.brand-mark {
  width: 38px;
  height: 38px;
  border-radius: 13px;
  display: grid;
  place-items: center;
  color: #fff;
  background: linear-gradient(140deg, #7fb2ff, #438bff 55%, #7a63f0);
  box-shadow: 0 8px 18px rgba(67, 139, 255, 0.32);
}

.brand-text {
  display: flex;
  flex-direction: column;
  line-height: 1.25;
}
.brand-text strong {
  font-size: 14.5px;
  font-weight: 700;
  letter-spacing: -0.2px;
}
.brand-text span {
  font-size: 11px;
  color: var(--text-tertiary);
}

.today-pill {
  display: flex;
  align-items: center;
  gap: 7px;
  margin: 0 4px 14px;
  padding: 7px 10px;
  border-radius: var(--r-pill);
  font-size: 11.5px;
  color: var(--text-secondary);
  background: rgba(255, 255, 255, 0.62);
  border: 1px solid rgba(255, 255, 255, 0.8);
}
.today-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  margin-left: auto;
  background: var(--success);
  box-shadow: 0 0 0 3px rgba(66, 201, 154, 0.18);
}

.nav {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.nav-item {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 42px;
  padding: 0 12px;
  border-radius: 13px;
  color: var(--text-secondary);
  font-size: 13.5px;
  font-weight: 500;
  text-align: left;
  transition: background 0.16s ease, color 0.16s ease, box-shadow 0.16s ease, transform 0.12s ease;
}
.nav-item:hover {
  background: rgba(255, 255, 255, 0.6);
  color: var(--text-primary);
}
.nav-item:active {
  transform: scale(0.99);
}
.nav-item.active {
  background: #fff;
  color: var(--text-primary);
  font-weight: 600;
  box-shadow: 0 2px 6px rgba(45, 62, 94, 0.06), 0 10px 22px rgba(45, 62, 94, 0.08);
}
.nav-item.active svg {
  color: var(--primary);
}
.nav-label {
  flex: 1;
}
.nav-badge {
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 999px;
  background: var(--danger);
  color: #fff;
  font-size: 10.5px;
  font-weight: 600;
  display: grid;
  place-items: center;
}

.sidebar-foot {
  margin-top: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.foot-stat {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 0 8px;
  font-size: 11px;
  color: var(--text-tertiary);
}
.foot-stat .dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--primary);
}
.foot-stat .sep {
  width: 1px;
  height: 9px;
  background: rgba(40, 51, 77, 0.12);
}

.user-card {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px;
  border-radius: 16px;
  transition: background 0.16s ease;
}
.user-card:hover {
  background: rgba(255, 255, 255, 0.7);
}
.avatar {
  width: 34px;
  height: 34px;
  border-radius: 12px;
  display: grid;
  place-items: center;
  font-size: 13px;
  font-weight: 700;
  color: #fff;
  background: linear-gradient(140deg, #ffb18a, #f2829f 60%, #b47cf0);
  box-shadow: 0 6px 14px rgba(242, 130, 159, 0.28);
}
.user-meta {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  line-height: 1.3;
  flex: 1;
}
.user-meta strong {
  font-size: 13px;
  font-weight: 600;
}
.user-meta span {
  font-size: 10.5px;
  color: var(--text-tertiary);
}
.user-arrow {
  color: var(--text-tertiary);
}

@media (max-width: 1180px) {
  .sidebar {
    width: 78px;
    flex-basis: 78px;
    padding: 16px 10px 14px;
  }
  .brand-text,
  .today-pill span,
  .nav-label,
  .nav-badge,
  .sidebar-foot {
    display: none;
  }
  .brand {
    justify-content: center;
    padding: 6px 0 16px;
  }
  .nav-item {
    justify-content: center;
    padding: 0;
  }
}
</style>
