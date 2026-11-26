<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import AppIcon from './AppIcon.vue'
import { go, goReminders, nav, openActivity, openBusiness, openTask, type PageKey } from '../composables/useNavigation'
import {
  markAllNotificationsRead,
  markNotificationRead,
  searchAll,
  state,
  unreadNotifications,
} from '../store/workspace'
import { formatDateTime } from '../utils/date'

const quickTabs: { key: PageKey; label: string; icon: string }[] = [
  { key: 'dashboard', label: '概览', icon: 'dashboard' },
  { key: 'activities', label: '活动', icon: 'calendar' },
  { key: 'tasks', label: '任务', icon: 'tasks' },
  { key: 'reminders', label: '日历', icon: 'clock' },
]

const keyword = ref('')
const searchFocused = ref(false)
const results = computed(() => searchAll(keyword.value))
const showResults = computed(() => searchFocused.value && keyword.value.trim().length > 0)

const bellOpen = ref(false)
const bellRef = ref<HTMLElement | null>(null)
const recentNotifications = computed(() => state.notifications.slice(0, 6))

function pick(type: string, id: string) {
  keyword.value = ''
  searchFocused.value = false
  if (type === '业务') {
    go('businesses')
    openBusiness(id)
  } else if (type === '活动') {
    openActivity(id)
  } else {
    openTask(id)
  }
}

function openNotification(taskId: string | null, id: string) {
  markNotificationRead(id)
  bellOpen.value = false
  if (taskId) openTask(taskId)
}

function onSearchBlur() {
  window.setTimeout(() => (searchFocused.value = false), 160)
}

function onDocClick(e: MouseEvent) {
  if (bellRef.value && !bellRef.value.contains(e.target as Node)) bellOpen.value = false
}

onMounted(() => document.addEventListener('mousedown', onDocClick))
onBeforeUnmount(() => document.removeEventListener('mousedown', onDocClick))
</script>

<template>
  <header class="topbar">
    <div class="quick-nav" role="tablist" aria-label="快捷导航">
      <button
        v-for="tab in quickTabs"
        :key="tab.key"
        role="tab"
        :aria-selected="nav.page === tab.key"
        :class="{ active: nav.page === tab.key }"
        @click="go(tab.key)"
      >
        <AppIcon :name="tab.icon" :size="16" />
        <span>{{ tab.label }}</span>
      </button>
    </div>

    <div class="topbar-right">
      <div class="search" :class="{ focused: searchFocused }">
        <AppIcon name="search" :size="16" class="search-icon" />
        <input
          v-model="keyword"
          type="search"
          placeholder="搜索活动、任务、业务…"
          aria-label="全局搜索"
          @focus="searchFocused = true"
          @blur="onSearchBlur"
        />
        <button v-if="keyword" class="clear" aria-label="清空搜索" @click="keyword = ''">
          <AppIcon name="close" :size="13" />
        </button>

        <div v-if="showResults" class="search-panel glass">
          <div v-if="results.length === 0" class="search-empty">没有匹配「{{ keyword }}」的结果</div>
          <button v-for="r in results" :key="r.type + r.id" class="search-row" @click="pick(r.type, r.id)">
            <span class="search-type" :class="r.type === '业务' ? 'biz' : r.type === '活动' ? 'act' : 'task'">
              {{ r.type }}
            </span>
            <span class="search-text">
              <strong>{{ r.title }}</strong>
              <em>{{ r.subtitle }}</em>
            </span>
            <AppIcon name="arrowRight" :size="14" />
          </button>
        </div>
      </div>

      <div ref="bellRef" class="bell-wrap">
        <button class="icon-btn" aria-label="通知" @click="bellOpen = !bellOpen">
          <AppIcon name="bell" :size="18" />
          <span v-if="unreadNotifications" class="bell-dot">{{ unreadNotifications }}</span>
        </button>

        <div v-if="bellOpen" class="bell-panel glass">
          <div class="bell-head">
            <strong>通知</strong>
            <button v-if="unreadNotifications" class="mini-link" @click="markAllNotificationsRead()">
              全部已读
            </button>
          </div>
          <div v-if="recentNotifications.length === 0" class="bell-empty">暂无通知</div>
          <button
            v-for="n in recentNotifications"
            :key="n.id"
            class="bell-row"
            :class="{ unread: n.status === 'unread' }"
            @click="openNotification(n.taskId, n.id)"
          >
            <span class="bell-icon"><AppIcon name="bell" :size="14" /></span>
            <span class="bell-text">
              <strong>{{ n.title }}</strong>
              <em>{{ n.body }}</em>
              <i>{{ formatDateTime(n.createdAt) }}</i>
            </span>
          </button>
          <div class="bell-foot">
            <button class="mini-link" @click="bellOpen = false; goReminders('today')">前往提醒中心</button>
          </div>
        </div>
      </div>
    </div>
  </header>
</template>

<style scoped>
.topbar {
  height: var(--topbar-h);
  flex: 0 0 var(--topbar-h);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 0 24px;
  position: relative;
  z-index: 20;
}

.quick-nav {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 4px;
  border-radius: var(--r-pill);
  background: rgba(255, 255, 255, 0.55);
  border: 1px solid rgba(255, 255, 255, 0.75);
  backdrop-filter: blur(14px);
}
.quick-nav button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 14px;
  border-radius: var(--r-pill);
  font-size: 12.5px;
  font-weight: 500;
  color: var(--text-secondary);
  transition: all 0.16s ease;
}
.quick-nav button:hover {
  color: var(--text-primary);
}
.quick-nav button.active {
  background: #fff;
  color: var(--text-primary);
  font-weight: 600;
  box-shadow: 0 2px 8px rgba(45, 62, 94, 0.08);
}

.topbar-right {
  display: flex;
  align-items: center;
  gap: 10px;
}

.search {
  position: relative;
  display: flex;
  align-items: center;
  width: 268px;
  height: 36px;
  padding: 0 12px;
  gap: 8px;
  border-radius: var(--r-pill);
  background: rgba(255, 255, 255, 0.62);
  border: 1px solid rgba(255, 255, 255, 0.8);
  transition: box-shadow 0.16s ease, background 0.16s ease;
}
.search.focused {
  background: #fff;
  box-shadow: 0 0 0 3px rgba(67, 139, 255, 0.12), var(--shadow-1);
}
.search-icon {
  color: var(--text-tertiary);
  flex: none;
}
.search input {
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  font-size: 12.5px;
  color: var(--text-primary);
}
.search input::-webkit-search-cancel-button {
  display: none;
}
.clear {
  width: 20px;
  height: 20px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  color: var(--text-tertiary);
}
.clear:hover {
  background: rgba(40, 51, 77, 0.06);
}

.search-panel {
  position: absolute;
  top: 44px;
  left: 0;
  right: 0;
  padding: 6px;
  border-radius: 16px;
  z-index: 60;
  max-height: 340px;
  overflow: auto;
  box-shadow: var(--shadow-3);
}
.search-empty {
  padding: 16px 12px;
  font-size: 12.5px;
  color: var(--text-tertiary);
  text-align: center;
}
.search-row {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 8px 9px;
  border-radius: 10px;
  text-align: left;
  color: var(--text-primary);
}
.search-row:hover {
  background: rgba(67, 139, 255, 0.08);
}
.search-type {
  flex: none;
  font-size: 10.5px;
  font-weight: 600;
  padding: 2px 6px;
  border-radius: 6px;
}
.search-type.biz {
  color: #7a58e0;
  background: var(--purple-soft);
}
.search-type.act {
  color: #2f74e8;
  background: var(--primary-soft);
}
.search-type.task {
  color: #1f9d78;
  background: var(--success-soft);
}
.search-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.search-text strong {
  font-size: 12.5px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.search-text em {
  font-style: normal;
  font-size: 11px;
  color: var(--text-tertiary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bell-wrap {
  position: relative;
}
.icon-btn {
  position: relative;
  width: 36px;
  height: 36px;
  border-radius: 12px;
  display: grid;
  place-items: center;
  color: var(--text-secondary);
  background: rgba(255, 255, 255, 0.62);
  border: 1px solid rgba(255, 255, 255, 0.8);
  transition: all 0.16s ease;
}
.icon-btn:hover {
  background: #fff;
  color: var(--text-primary);
  box-shadow: var(--shadow-1);
}
.bell-dot {
  position: absolute;
  top: 2px;
  right: 1px;
  min-width: 15px;
  height: 15px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--danger);
  color: #fff;
  font-size: 9.5px;
  font-weight: 700;
  display: grid;
  place-items: center;
  border: 2px solid #fff;
}

.bell-panel {
  position: absolute;
  top: 44px;
  right: 0;
  width: 328px;
  padding: 12px;
  border-radius: 18px;
  z-index: 60;
  box-shadow: var(--shadow-3);
}
.bell-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 2px 4px 10px;
}
.bell-head strong {
  font-size: 13px;
}
.mini-link {
  font-size: 11.5px;
  color: var(--primary);
}
.mini-link:hover {
  text-decoration: underline;
}
.bell-empty {
  padding: 20px;
  text-align: center;
  font-size: 12.5px;
  color: var(--text-tertiary);
}
.bell-row {
  width: 100%;
  display: flex;
  gap: 9px;
  padding: 9px;
  border-radius: 12px;
  text-align: left;
}
.bell-row:hover {
  background: rgba(255, 255, 255, 0.8);
}
.bell-row.unread {
  background: rgba(67, 139, 255, 0.07);
}
.bell-icon {
  width: 26px;
  height: 26px;
  flex: none;
  border-radius: 9px;
  display: grid;
  place-items: center;
  color: var(--primary);
  background: var(--primary-soft);
}
.bell-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.bell-text strong {
  font-size: 12px;
  font-weight: 600;
}
.bell-text em {
  font-style: normal;
  font-size: 11.5px;
  color: var(--text-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bell-text i {
  font-style: normal;
  font-size: 10.5px;
  color: var(--text-tertiary);
}
.bell-foot {
  display: flex;
  justify-content: center;
  padding: 8px 0 2px;
  border-top: 1px solid var(--border-line);
  margin-top: 6px;
}

</style>
