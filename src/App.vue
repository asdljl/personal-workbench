<script setup lang="ts">
import { onBeforeUnmount, onMounted, computed, watch, nextTick } from 'vue'
import AppSidebar from './components/AppSidebar.vue'
import AppTopbar from './components/AppTopbar.vue'
import ToastHost from './components/ToastHost.vue'
import ClosePrompt from './components/ClosePrompt.vue'
import DashboardPage from './pages/DashboardPage.vue'
import BusinessesPage from './pages/BusinessesPage.vue'
import ActivitiesPage from './pages/ActivitiesPage.vue'
import TasksPage from './pages/TasksPage.vue'
import RemindersPage from './pages/RemindersPage.vue'
import SettingsPage from './pages/SettingsPage.vue'
import ActivityDrawer from './drawers/ActivityDrawer.vue'
import TaskDrawer from './drawers/TaskDrawer.vue'
import BusinessDrawer from './drawers/BusinessDrawer.vue'
import TemplateDrawer from './drawers/TemplateDrawer.vue'
import DefinitionDrawer from './drawers/DefinitionDrawer.vue'
import { nav, newTask } from './composables/useNavigation'
import { reminderBuckets, state, tickReminders, unreadNotifications } from './store/workspace'
import { notificationPermission, refreshPermission, sendDesktopNotification } from './composables/useNotifications'
import { checkForUpdate, loadCurrentVersion, updateState } from './composables/useUpdater'
import { initQuickAddShortcut } from './composables/useQuickAddShortcut'
import {
  cancelClosePrompt,
  closePromptVisible,
  initWindowBehavior,
  resolveClose,
} from './composables/useWindowBehavior'
import { toast, toastError } from './composables/useToast'

const pages = {
  dashboard: DashboardPage,
  businesses: BusinessesPage,
  activities: ActivitiesPage,
  tasks: TasksPage,
  reminders: RemindersPage,
  settings: SettingsPage,
} as const

const drawers = {
  activity: ActivityDrawer,
  task: TaskDrawer,
  business: BusinessDrawer,
  template: TemplateDrawer,
  definition: DefinitionDrawer,
} as const

const currentPage = computed(() => pages[nav.page])

/** 托盘角标：未读通知优先，没有未读时用待处理提醒数 */
const badgeCount = computed(() => {
  if (unreadNotifications.value > 0) return unreadNotifications.value
  const buckets = reminderBuckets.value
  return buckets.today.length + buckets.upcoming.length + buckets.overdue.length
})

const desktopRuntime = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window

// 切换页面时回到顶部，避免沿用上一页的滚动位置
watch(
  () => nav.page,
  async () => {
    await nextTick()
    document.querySelector('.page-scroll')?.scrollTo({ top: 0 })
  },
)

let timer: number | null = null
let updateTimer: number | null = null
let badgeTimer: number | null = null

watch(
  badgeCount,
  (count) => {
    if (!desktopRuntime) return
    if (badgeTimer !== null) window.clearTimeout(badgeTimer)
    badgeTimer = window.setTimeout(() => {
      import('@tauri-apps/api/core')
        .then(({ invoke }) => invoke('set_unread_badge', { count }))
        .catch((err) => console.warn('[tray] 更新角标失败', err))
    }, 300)
  },
  { immediate: true },
)

function notify(title: string, body: string) {
  if (!state.preferences.desktopNotification) return
  if (notificationPermission.value !== 'granted') return
  void sendDesktopNotification(title, body)
}

onMounted(async () => {
  await refreshPermission()
  tickReminders(notify)
  timer = window.setInterval(() => {
    try {
      tickReminders(notify)
    } catch (err) {
      console.error('[reminder] 调度异常', err)
    }
  }, 20000)

  window.addEventListener('error', onError)

  // 关闭窗口的行为偏好要在原生事件前同步给 Rust
  void initWindowBehavior()

  // 按用户保存的偏好注册快速添加快捷键（默认 Ctrl+Alt+N）
  void initQuickAddShortcut()

  // 全局快捷键：Rust 唤起窗口后发事件，这里直接开新建任务抽屉
  if (desktopRuntime) {
    void import('@tauri-apps/api/event')
      .then(({ listen }) => listen('app://quick-add-task', () => newTask()))
      .catch((err) => console.warn('[shortcut] 监听失败', err))
  }

  // 启动后静默检查一次更新：只有发现新版本才提示，网络失败不打扰
  void loadCurrentVersion()
  updateTimer = window.setTimeout(async () => {
    await checkForUpdate()
    if (updateState.phase === 'available') {
      toast('info', `发现新版本 v${updateState.latestVersion}`, '可在配置中心 → 版本与更新中下载安装')
    }
  }, 4000)
})

onBeforeUnmount(() => {
  if (timer !== null) window.clearInterval(timer)
  if (badgeTimer !== null) window.clearTimeout(badgeTimer)
  if (updateTimer !== null) window.clearTimeout(updateTimer)
  window.removeEventListener('error', onError)
})

function onError(event: ErrorEvent) {
  console.error('[app] 未捕获异常', event.error ?? event.message)
  toastError('出现异常', '操作未完成，请重试')
}
</script>

<template>
  <div class="app-bg" />
  <div class="app-shell">
    <AppSidebar />
    <div class="main-col">
      <AppTopbar />
      <main class="page-scroll">
        <Transition name="fade" mode="out-in">
          <component :is="currentPage" :key="nav.page" />
        </Transition>
      </main>
    </div>
  </div>

  <component
    v-for="(drawer, index) in nav.drawerStack"
    :is="drawers[drawer.type]"
    :key="drawer.key"
    :drawer-key="drawer.key"
    :id="drawer.id"
    :mode="drawer.mode"
    :payload="drawer.payload"
    :leaving="nav.closingKey === drawer.key"
    :is-top="index === nav.drawerStack.length - 1"
  />

  <ClosePrompt
    :visible="closePromptVisible"
    @choose="(choice, remember) => resolveClose(choice, remember)"
    @cancel="cancelClosePrompt"
  />

  <ToastHost />
</template>
