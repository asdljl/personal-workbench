<script setup lang="ts">
import { computed, ref } from 'vue'
import AppIcon from '../components/AppIcon.vue'
import GamepadArt from '../components/GamepadArt.vue'
import TrendChart from '../components/TrendChart.vue'
import StatusPill from '../components/StatusPill.vue'
import EmptyState from '../components/EmptyState.vue'
import {
  goActivities,
  goReminders,
  goTasks,
  nav,
  newActivity,
  newBusiness,
  newTask,
  openActivity,
  openTask,
  editTemplate,
} from '../composables/useNavigation'
import {
  PHASE_SOON_DAYS,
  activityProgress,
  activityState,
  businessById,
  displayStatus,
  loadExampleData,
  nowTick,
  phaseBoard,
  phaseBoardTotal,
  phaseCountdowns,
  reminderBuckets,
  setTaskStatus,
  soonToOffline,
  soonToOnline,
  soonToTest,
  state,
  stats,
  todayTaskList,
  upcomingActivities,
  weekTrend,
} from '../store/workspace'
import { formatDate, formatTime, greeting, isToday, monthMatrix, dateKey, weekdayCN } from '../utils/date'
import { toastSuccess } from '../composables/useToast'

const now = new Date()
const calendarCursor = ref(new Date(now.getFullYear(), now.getMonth(), 1))

const monthLabel = computed(
  () => `${calendarCursor.value.getFullYear()}年${calendarCursor.value.getMonth() + 1}月`,
)
const weeks = computed(() => monthMatrix(calendarCursor.value.getFullYear(), calendarCursor.value.getMonth()))

function shiftMonth(delta: number) {
  const d = calendarCursor.value
  calendarCursor.value = new Date(d.getFullYear(), d.getMonth() + delta, 1)
}

const markedDays = computed(() => {
  const set = new Set<string>()
  state.reminders
    .filter((r) => r.status === 'pending' || r.status === 'triggered')
    .forEach((r) => set.add(dateKey(r.remindAt)))
  state.activities
    .filter((a) => a.status !== 'archived')
    .forEach((a) => {
      if (a.startAt) set.add(dateKey(a.startAt))
      if (a.endAt) set.add(dateKey(a.endAt))
    })
  return set
})

const tasksToday = computed(() => todayTaskList.value.slice(0, 5))
const recentReminders = computed(() => {
  const rows = [
    ...reminderBuckets.value.overdue,
    ...reminderBuckets.value.today,
    ...reminderBuckets.value.upcoming,
  ]
  return rows.slice(0, 3)
})

/** 跟随全局时钟的“今天”，跨天/唤醒后自动校准 */
const today = computed(() => new Date(nowTick.value))

/** 阶段推进三列：即将测试 / 即将上线 / 即将下线 */
const phaseColumns = computed(() => [
  { key: 'test' as const, title: '即将测试', items: soonToTest.value },
  { key: 'online' as const, title: '即将上线', items: soonToOnline.value },
  { key: 'offline' as const, title: '即将下线', items: soonToOffline.value },
])

const phaseWindowHint = computed(() => `未来 ${PHASE_SOON_DAYS} 天`)

/** 当前阶段剩余天数文案 */
function phaseLeftText(days: number | null) {
  if (days === null) return '未设结束'
  if (days < 0) return `超期 ${-days} 天`
  if (days === 0) return '今天结束'
  return `剩 ${days} 天`
}

/** 空库首次启动：没有任何业务/活动/任务时给出上手引导 */
const isEmptyWorkspace = computed(
  () => state.businesses.length === 0 && state.activities.length === 0 && state.tasks.length === 0,
)

async function loadDemo() {
  await loadExampleData()
  toastSuccess('已载入示例数据', '可以按需修改，或到配置中心再次清空')
}

/** 点日历上的某天：到活动管理里看当天覆盖的活动 */
function openDay(day: Date) {
  goActivities({ date: dateKey(day) })
}

const reminderTone = (at: string) =>
  new Date(at).getTime() < Date.now() ? 'red' : isToday(at) ? 'green' : 'orange'

const reminderLabel = (at: string) => {
  const time = new Date(at).getTime()
  if (time < Date.now()) return '已过期'
  return isToday(at) ? '今日提醒' : '即将提醒'
}

const greetingText = computed(() => `${greeting()}`)
const todayText = computed(
  () => `${today.value.getMonth() + 1} 月 ${today.value.getDate()} 日 · ${weekdayCN(today.value)}`,
)

function complete(taskId: string, name: string) {
  setTaskStatus(taskId, 'done')
  toastSuccess('任务已完成', `「${name}」已完成，未触发的提醒已失效`)
}

function statCards() {
  return [
    {
      key: 'businesses' as const,
      label: '游戏业务',
      value: stats.value.businesses,
      icon: 'gamepad',
      tone: 'violet',
      note: `${state.businesses.filter((b) => b.status === 'archived').length} 个已归档`,
      onClick: () => (nav.page = 'businesses'),
    },
    {
      key: 'activities' as const,
      label: '活动总数',
      value: stats.value.activities,
      icon: 'calendar',
      tone: 'green',
      note: `进行中 ${stats.value.ongoing}`,
      onClick: () => goActivities(),
    },
    {
      key: 'ongoing' as const,
      label: '进行中活动',
      value: stats.value.ongoing,
      icon: 'play',
      tone: 'blue',
      note: '按活动周期统计',
      onClick: () => goActivities({ status: 'ongoing' }),
    },
    {
      key: 'pending' as const,
      label: '待完成任务',
      value: stats.value.pending,
      icon: 'tasks',
      tone: 'sky',
      note: `今日 ${stats.value.todayTodo} 项`,
      onClick: () => goTasks({ quick: 'pending' }),
    },
    {
      key: 'overdue' as const,
      label: '已逾期',
      value: stats.value.overdue,
      icon: 'alert',
      tone: 'rose',
      note: stats.value.overdue ? '需要尽快处理' : '暂无逾期',
      onClick: () => goTasks({ quick: 'overdue' }),
    },
  ]
}
</script>

<template>
  <div class="dash">
    <!-- 问候 -->
    <div class="hello">
      <div>
        <h1 class="page-title">{{ greetingText }} <span class="wave">👋</span></h1>
        <p class="page-desc">高效管理你的游戏活动与任务 · {{ todayText }}</p>
      </div>
      <div class="hello-actions">
        <button class="btn btn-ghost btn-sm" @click="newActivity()">
          <AppIcon name="plus" :size="15" />
          创建活动
        </button>
        <button class="btn btn-primary btn-sm" @click="newTask()">
          <AppIcon name="check" :size="15" />
          新建任务
        </button>
      </div>
    </div>

    <!-- 空库引导 -->
    <section v-if="isEmptyWorkspace" class="glass card onboarding">
      <div class="onb-head">
        <span class="onb-icon"><AppIcon name="gamepad" :size="20" /></span>
        <div class="onb-text">
          <h2>从零开始</h2>
          <p>还没有任何业务数据。三步就能跑起来，也可以先载入一份示例数据看看效果。</p>
        </div>
        <div class="onb-actions">
          <button class="btn btn-ghost btn-sm" @click="loadDemo">载入示例数据</button>
          <button class="btn btn-primary btn-sm" @click="newBusiness()">新增业务</button>
        </div>
      </div>
      <ol class="onb-steps">
        <li>
          <span class="onb-num">1</span>
          <div><strong>创建业务</strong><em>游戏A、游戏B… 活动可归属，也可以不归属</em></div>
        </li>
        <li>
          <span class="onb-num">2</span>
          <div><strong>创建活动</strong><em>填周期、选属性模板与任务模板</em></div>
        </li>
        <li>
          <span class="onb-num">3</span>
          <div><strong>生成任务</strong><em>勾选模板任务，一次生成多条并各自带提醒</em></div>
        </li>
      </ol>
    </section>

    <!-- 统计卡片 -->
    <section class="stat-grid" aria-label="关键统计">
      <button
        v-for="card in statCards()"
        :key="card.key"
        class="stat-card glass hover-lift"
        @click="card.onClick()"
      >
        <div class="stat-icon" :class="card.tone">
          <AppIcon :name="card.icon" :size="19" />
        </div>
        <div class="stat-body">
          <span class="stat-label">{{ card.label }}</span>
          <div class="stat-value">
            {{ card.value }}<em>个</em>
          </div>
          <span class="stat-note">{{ card.note }}</span>
        </div>
      </button>
    </section>

    <!-- 阶段倒计时 + 近期阶段 -->
    <section class="glass card phase-card" aria-label="阶段倒计时">
      <div class="card-head">
        <div class="card-title">阶段推进</div>
        <span class="card-sub">按活动的开发 / 测试 / 上线时间自动换算</span>
      </div>

      <div class="phase-countdown">
        <button
          v-for="c in phaseCountdowns"
          :key="c.key"
          class="count-tile"
          :class="`tone-${c.key}`"
          @click="c.activityId ? openActivity(c.activityId) : goActivities()"
        >
          <span class="count-label">
            <i class="count-dot" />
            距{{ c.label }}
          </span>
          <span v-if="c.days !== null" class="count-value">
            <strong>{{ c.days }}</strong><em>天</em>
          </span>
          <span v-else class="count-value empty">暂无计划</span>
          <span class="count-foot">
            <template v-if="c.activityName">{{ c.activityName }} · {{ formatDate(c.at) }}</template>
            <template v-else>还没有排期</template>
          </span>
        </button>
      </div>

      <!-- 当前阶段：开发中 / 测试中 / 上线中 -->
      <div class="phase-block now">
        <div class="phase-block-head">
          <span class="phase-block-title">当前阶段</span>
          <em v-if="phaseBoardTotal">共 {{ phaseBoardTotal }} 个进行中</em>
          <em v-else>暂时没有处于阶段内的活动</em>
        </div>
        <div class="phase-columns">
          <div v-for="col in phaseBoard" :key="col.key" class="phase-col" :class="col.key">
            <div class="phase-col-head">
              <span class="phase-dot" />
              <span class="phase-col-label">{{ col.label }}</span>
              <b v-if="col.items.length" class="phase-col-count">{{ col.items.length }}</b>
            </div>
            <ul v-if="col.items.length" class="phase-list">
              <li v-for="item in col.items" :key="item.activityId">
                <button class="phase-row" @click="openActivity(item.activityId)">
                  <span
                    class="phase-biz"
                    :style="{
                      background: `linear-gradient(140deg, ${businessById(item.businessId)?.color ?? '#9C7BF0'}, #c3d2ff)`,
                    }"
                  >
                    <img
                      v-if="businessById(item.businessId)?.iconUrl"
                      :src="businessById(item.businessId)!.iconUrl!"
                      alt=""
                      class="phase-biz-img"
                    />
                    <template v-else>{{ item.name.slice(0, 1) }}</template>
                  </span>
                  <span class="phase-name">{{ item.name }}</span>
                  <span
                    class="phase-days"
                    :class="{ soon: item.daysLeft !== null && item.daysLeft <= 2 }"
                  >
                    {{ phaseLeftText(item.daysLeft) }}
                  </span>
                </button>
              </li>
            </ul>
            <p v-else class="phase-empty">暂无</p>
          </div>
        </div>
      </div>

      <!-- 即将到来 -->
      <div class="phase-block soon">
        <div class="phase-block-head">
          <span class="phase-block-title">即将到来</span>
          <em>{{ phaseWindowHint }}</em>
        </div>
        <div class="phase-columns">
          <div v-for="col in phaseColumns" :key="col.key" class="phase-col" :class="col.key">
            <div class="phase-col-head">
              <span class="phase-dot" />
              <span class="phase-col-label">{{ col.title }}</span>
              <b v-if="col.items.length" class="phase-col-count">{{ col.items.length }}</b>
            </div>
            <ul v-if="col.items.length" class="phase-list">
              <li v-for="item in col.items" :key="item.activityId">
                <button class="phase-row" @click="openActivity(item.activityId)">
                  <span class="phase-name">{{ item.name }}</span>
                  <span class="phase-days" :class="{ soon: item.days <= 3 }">
                    {{ item.days === 0 ? '今天' : `${item.days} 天后` }}
                  </span>
                </button>
              </li>
            </ul>
            <p v-else class="phase-empty">暂无</p>
          </div>
        </div>
      </div>
    </section>

    <div class="dash-grid">
      <div class="left-stack">
        <!-- 完成率 + 趋势 -->
        <div class="hero-row">
          <button class="hero-card completion" @click="goActivities()">
            <div class="hero-text">
              <span class="hero-label">活动完成率</span>
              <strong>{{ stats.completionRate }}<em>%</em></strong>
              <div class="progress on-dark">
                <span :style="{ width: stats.completionRate + '%' }" />
              </div>
              <span class="hero-foot">
                近 7 天完成 {{ stats.periodDone }} / {{ stats.periodTotal }} 项任务
              </span>
            </div>
            <GamepadArt variant="green" :size="190" class="hero-art" />
          </button>

          <div class="hero-card trend">
            <div class="trend-head">
              <span class="hero-label">本周任务趋势</span>
              <span class="trend-legend">
                <i class="dot" /> 近 7 天完成 {{ stats.periodDone }} 项
              </span>
            </div>
            <div class="trend-body">
              <TrendChart
                :values="weekTrend.map((d) => d.done)"
                :labels="weekTrend.map((d) => d.label)"
                color="#ffffff"
                :height="86"
              />
            </div>
            <div class="trend-axis">
              <span v-for="d in weekTrend" :key="d.label">{{ d.label }}</span>
            </div>
            <GamepadArt variant="orange" :size="150" class="trend-art" />
          </div>
        </div>

        <!-- 今日待办 + 近期活动 -->
        <div class="lists-row">
          <section class="glass card todo-card">
            <div class="card-head">
              <div class="card-title">
                今日待办任务
                <span class="badge badge-blue">{{ stats.todayTodo }}</span>
              </div>
              <button class="link-more" @click="goTasks({ quick: 'today' })">
                查看全部 <AppIcon name="arrowRight" :size="13" />
              </button>
            </div>

            <ul v-if="tasksToday.length" class="todo-list">
              <li v-for="task in tasksToday" :key="task.id" class="todo-row">
                <button
                  class="check-btn"
                  :aria-label="`完成 ${task.name}`"
                  @click.stop="complete(task.id, task.name)"
                >
                  <AppIcon name="check" :size="11" :stroke="2.6" />
                </button>
                <button class="todo-main" @click="openTask(task.id)">
                  <span class="todo-name">{{ task.name }}</span>
                  <span class="todo-meta">
                    <span class="badge badge-gray">{{ businessById(state.activities.find(a => a.id === task.activityId)?.businessId ?? null)?.name ?? '未归属' }}</span>
                    <span class="todo-activity">{{ state.activities.find((a) => a.id === task.activityId)?.name }}</span>
                  </span>
                </button>
                <span class="todo-time" :class="{ late: displayStatus(task) === 'overdue' }">
                  <AppIcon name="bell" :size="12" />
                  {{ task.dueAt ? formatTime(task.dueAt) : '未设置' }}
                </span>
              </li>
            </ul>
            <EmptyState
              v-else
              compact
              title="今天没有待办任务"
              :desc="isEmptyWorkspace ? '先创建一个活动，再从模板批量生成任务。' : '可以在活动里从模板批量生成任务，或手动新建一条。'"
            >
              <button v-if="isEmptyWorkspace" class="btn btn-ghost btn-sm" @click="newActivity()">
                创建活动
              </button>
              <button v-else class="btn btn-ghost btn-sm" @click="newTask()">新建任务</button>
            </EmptyState>
          </section>

          <section class="glass card recent-card">
            <div class="card-head">
              <div class="card-title">近期活动</div>
              <button class="link-more" @click="goActivities()">
                查看全部 <AppIcon name="arrowRight" :size="13" />
              </button>
            </div>

            <ul v-if="upcomingActivities.length" class="recent-list">
              <li v-for="act in upcomingActivities" :key="act.id">
                <button class="recent-row" @click="openActivity(act.id)">
                  <span
                    class="thumb"
                    :style="{ background: `linear-gradient(140deg, ${businessById(act.businessId)?.color ?? '#9C7BF0'}, #b7c7ff)` }"
                  >
                    <img
                      v-if="businessById(act.businessId)?.iconUrl"
                      :src="businessById(act.businessId)!.iconUrl!"
                      alt=""
                      class="thumb-img"
                    />
                    <template v-else>{{ act.name.slice(0, 1) }}</template>
                  </span>
                  <span class="recent-main">
                    <span class="recent-title">
                      {{ act.name }}
                      <StatusPill :status="activityState(act)" />
                    </span>
                    <span class="recent-sub">
                      {{ formatDate(act.startAt) }} - {{ formatDate(act.endAt) }} ·
                      {{ businessById(act.businessId)?.name ?? '未归属' }}
                    </span>
                    <span class="recent-progress">
                      <span class="progress">
                        <span :style="{ width: activityProgress(act.id).percent + '%' }" />
                      </span>
                      <em>{{ activityProgress(act.id).percent }}%</em>
                    </span>
                  </span>
                </button>
              </li>
            </ul>
            <EmptyState v-else compact title="还没有近期活动" desc="创建第一个活动，从模板批量生成任务。">
              <button class="btn btn-ghost btn-sm" @click="newActivity()">创建活动</button>
            </EmptyState>
          </section>
        </div>

        <!-- 快捷操作 -->
        <section class="glass card quick-card">
          <div class="card-head">
            <div class="card-title">快捷操作</div>
            <span class="card-sub">常用入口一键直达</span>
          </div>
          <div class="quick-grid">
            <button class="quick-tile" @click="newActivity()">
              <span class="quick-icon green"><AppIcon name="plus" :size="19" /></span>
              <strong>创建活动</strong>
            </button>
            <button class="quick-tile" @click="newTask()">
              <span class="quick-icon orange"><AppIcon name="layers" :size="19" /></span>
              <strong>新建任务</strong>
            </button>
            <button class="quick-tile" @click="editTemplate(null)">
              <span class="quick-icon purple"><AppIcon name="folder" :size="19" /></span>
              <strong>任务模板</strong>
            </button>
            <button class="quick-tile" @click="nav.page = 'settings'">
              <span class="quick-icon blue"><AppIcon name="sliders" :size="19" /></span>
              <strong>属性配置</strong>
            </button>
          </div>
        </section>
      </div>

      <!-- 右列 -->
      <aside class="side-stack">
        <section class="glass card calendar-card">
          <div class="cal-head">
            <div class="cal-title">{{ monthLabel }}</div>
            <div class="cal-nav">
              <button aria-label="上个月" @click="shiftMonth(-1)"><AppIcon name="chevronLeft" :size="14" /></button>
              <button aria-label="下个月" @click="shiftMonth(1)"><AppIcon name="chevronRight" :size="14" /></button>
            </div>
          </div>
          <div class="cal-week">
            <span v-for="d in ['一', '二', '三', '四', '五', '六', '日']" :key="d">{{ d }}</span>
          </div>
          <div class="cal-grid">
            <button
              v-for="(day, idx) in weeks.flat()"
              :key="idx"
              class="cal-day"
              :class="{
                muted: day.getMonth() !== calendarCursor.getMonth(),
                today: isToday(day),
                marked: markedDays.has(dateKey(day)),
              }"
              @click="openDay(day)""
            >
              {{ day.getDate() }}
            </button>
          </div>
          <div class="cal-foot">
            <span class="foot-line">
              <i class="dot green" /> 今天有 {{ stats.todayTodo }} 项待办任务
            </span>
            <span class="foot-line danger" v-if="stats.overdue">
              <i class="dot red" /> {{ stats.overdue }} 项任务已逾期
            </span>
          </div>
        </section>

        <section class="glass card reminder-card">
          <div class="card-head">
            <div class="card-title">最近提醒</div>
            <button class="link-more" @click="goReminders('today')">全部</button>
          </div>
          <ul v-if="recentReminders.length" class="reminder-list">
            <li v-for="row in recentReminders" :key="row.reminder.id">
              <button class="reminder-row" @click="openTask(row.task.id)">
                <span
                  class="reminder-tag"
                  :class="reminderTone(row.reminder.remindAt)"
                >
                  {{ reminderLabel(row.reminder.remindAt) }}
                </span>
                <span class="reminder-name">{{ row.task.name }}</span>
                <span class="reminder-time">{{ formatDate(row.reminder.remindAt) }} {{ formatTime(row.reminder.remindAt) }}</span>
              </button>
            </li>
          </ul>
          <EmptyState v-else compact title="暂无待处理提醒" desc="任务设置提醒后会出现在这里。" />
        </section>

        <section class="promo-card">
          <GamepadArt variant="pink" :size="168" class="promo-art" />
          <div class="promo-text">
            <strong>高效 · 有序 · 不漏</strong>
            <span>你的游戏活动管理工作台</span>
          </div>
        </section>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.dash {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.hello {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}
.wave {
  display: inline-block;
  font-size: 22px;
  transform: translateY(1px);
}
.hello-actions {
  display: flex;
  gap: 8px;
}

.onboarding {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px;
  border-radius: var(--r-xl);
}
.onb-head {
  display: flex;
  align-items: center;
  gap: 12px;
}
.onb-icon {
  width: 42px;
  height: 42px;
  flex: none;
  border-radius: 14px;
  display: grid;
  place-items: center;
  color: #fff;
  background: linear-gradient(140deg, #bda6ff, #8a6bf0);
  box-shadow: 0 8px 18px rgba(138, 107, 240, 0.24);
}
.onb-text {
  flex: 1;
  min-width: 0;
}
.onb-text h2 {
  font-size: 15px;
  font-weight: 700;
}
.onb-text p {
  font-size: 12px;
  color: var(--text-secondary);
  margin-top: 3px;
}
.onb-actions {
  display: flex;
  gap: 8px;
  flex: none;
}
.onb-steps {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}
.onb-steps li {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 10px 12px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.6);
}
.onb-num {
  width: 20px;
  height: 20px;
  flex: none;
  border-radius: 7px;
  display: grid;
  place-items: center;
  font-size: 10.5px;
  font-weight: 700;
  color: #2f74e8;
  background: var(--primary-soft);
}
.onb-steps strong {
  display: block;
  font-size: 12.5px;
  font-weight: 600;
}
.onb-steps em {
  font-style: normal;
  font-size: 10.5px;
  color: var(--text-tertiary);
  line-height: 1.55;
}

.stat-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 12px;
}
.stat-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
  border-radius: var(--r-lg);
  text-align: left;
  background: rgba(255, 255, 255, 0.72);
  border: 1px solid var(--border);
}
.stat-icon {
  width: 42px;
  height: 42px;
  flex: none;
  border-radius: 13px;
  display: grid;
  place-items: center;
  color: #fff;
}
.stat-icon.green {
  background: linear-gradient(140deg, #8fe3bf, #42c99a);
  box-shadow: 0 8px 16px rgba(66, 201, 154, 0.26);
}
.stat-icon.blue {
  background: linear-gradient(140deg, #8fb9ff, #438bff);
  box-shadow: 0 8px 16px rgba(67, 139, 255, 0.26);
}
.stat-icon.sky {
  background: linear-gradient(140deg, #9bd7ff, #57a9f5);
  box-shadow: 0 8px 16px rgba(87, 169, 245, 0.24);
}
.stat-icon.violet {
  background: linear-gradient(140deg, #bda6ff, #8a6bf0);
  box-shadow: 0 8px 16px rgba(138, 107, 240, 0.24);
}
.stat-icon.rose {
  background: linear-gradient(140deg, #ffa3a3, #f06464);
  box-shadow: 0 8px 16px rgba(240, 100, 100, 0.24);
}
.stat-body {
  display: flex;
  flex-direction: column;
  line-height: 1.25;
  min-width: 0;
}
.stat-label {
  font-size: 11.5px;
  color: var(--text-secondary);
}
.stat-value {
  font-size: 25px;
  font-weight: 700;
  letter-spacing: -0.6px;
  margin-top: 2px;
  font-variant-numeric: tabular-nums;
}
.stat-value em {
  font-style: normal;
  font-size: 11.5px;
  font-weight: 500;
  color: var(--text-tertiary);
  margin-left: 3px;
}
.stat-note {
  font-size: 10.5px;
  color: var(--text-tertiary);
  margin-top: 1px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 阶段推进 */
.phase-card {
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.phase-countdown {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}
.count-tile {
  --tone: #438bff;
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 2px;
  align-items: flex-start;
  text-align: left;
  padding: 15px 14px 12px;
  border-radius: var(--r-md);
  border: 1px solid var(--border-soft);
  background: var(--surface-solid);
  overflow: hidden;
  transition: transform 0.14s ease, box-shadow 0.14s ease;
}
/* 顶部色条：三块之间一眼可分 */
.count-tile::before {
  content: '';
  position: absolute;
  inset: 0 0 auto 0;
  height: 3px;
  background: var(--tone);
}
.count-tile:hover {
  transform: translateY(-1px);
  box-shadow: 0 10px 22px rgba(45, 62, 94, 0.12);
}
.count-tile.tone-dev {
  --tone: #cf7a1f;
  background: linear-gradient(155deg, #fff4e6, #ffffff 78%);
  border-color: rgba(207, 122, 31, 0.28);
}
.count-tile.tone-test {
  --tone: #7550e6;
  background: linear-gradient(155deg, #f2ecff, #ffffff 78%);
  border-color: rgba(117, 80, 230, 0.26);
}
.count-tile.tone-online {
  --tone: #1c9469;
  background: linear-gradient(155deg, #e6f9f0, #ffffff 78%);
  border-color: rgba(28, 148, 105, 0.26);
}
.count-label {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  font-weight: 600;
  color: var(--text-secondary);
}
.count-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--tone);
}
.count-value {
  display: flex;
  align-items: baseline;
  gap: 3px;
}
.count-value strong {
  font-size: 28px;
  font-weight: 700;
  line-height: 1.05;
  letter-spacing: -0.6px;
  color: var(--tone);
  font-variant-numeric: tabular-nums;
}
.count-value em {
  font-style: normal;
  font-size: 11px;
  color: var(--text-secondary);
}
.count-value.empty {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-tertiary);
  padding: 8px 0 6px;
}
.count-foot {
  width: 100%;
  font-size: 10.5px;
  color: var(--text-tertiary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 两个分区用不同底色/边框区分：当前阶段=实线白卡，即将到来=浅底虚线 */
.phase-block {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border-radius: var(--r-md);
  border: 1px solid rgba(40, 51, 77, 0.08);
  background: var(--surface-solid);
  box-shadow: 0 1px 2px rgba(45, 62, 94, 0.04);
}
.phase-block.soon {
  background: rgba(245, 248, 254, 0.72);
  border-style: dashed;
  border-color: rgba(40, 51, 77, 0.12);
  box-shadow: none;
}
.phase-block-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.phase-block-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 700;
  color: var(--text-primary);
  letter-spacing: 0.2px;
}
.phase-block-title::before {
  content: '';
  width: 3px;
  height: 12px;
  border-radius: 2px;
  background: var(--primary);
}
.phase-block.soon .phase-block-title::before {
  background: var(--text-tertiary);
}
.phase-block-head em {
  font-style: normal;
  font-size: 10.5px;
  color: var(--text-tertiary);
  margin-left: auto;
}
.phase-columns {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.phase-col {
  --tone: #98a2b8;
  position: relative;
  display: flex;
  flex-direction: column;
  padding: 9px 10px 10px 13px;
  border-radius: var(--r-sm);
  border: 1px solid rgba(40, 51, 77, 0.07);
  background: rgba(248, 250, 254, 0.8);
  overflow: hidden;
}
/* 左色条：三列各自的阶段色 */
.phase-col::before {
  content: '';
  position: absolute;
  left: 0;
  top: 8px;
  bottom: 8px;
  width: 3px;
  border-radius: 0 3px 3px 0;
  background: var(--tone);
}
.phase-col.developing {
  --tone: #cf7a1f;
  background: rgba(255, 247, 237, 0.92);
  border-color: rgba(207, 122, 31, 0.16);
}
.phase-col.testing,
.phase-col.test {
  --tone: #7550e6;
  background: rgba(246, 242, 255, 0.92);
  border-color: rgba(117, 80, 230, 0.16);
}
.phase-col.online {
  --tone: #1c9469;
  background: rgba(240, 251, 246, 0.92);
  border-color: rgba(28, 148, 105, 0.16);
}
.phase-col.offline {
  --tone: #8f9db5;
  background: rgba(247, 249, 253, 0.92);
  border-color: rgba(143, 157, 181, 0.18);
}
.phase-block.soon .phase-col {
  background: rgba(255, 255, 255, 0.66);
}
.phase-col-head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--text-primary);
  margin-bottom: 6px;
}
.phase-col-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.phase-col-count {
  margin-left: auto;
  min-width: 16px;
  height: 16px;
  padding: 0 5px;
  border-radius: 8px;
  background: var(--tone);
  color: #fff;
  font-size: 9.5px;
  font-weight: 700;
  line-height: 16px;
  text-align: center;
  font-variant-numeric: tabular-nums;
}
.phase-biz {
  width: 18px;
  height: 18px;
  flex: none;
  border-radius: 6px;
  display: grid;
  place-items: center;
  overflow: hidden;
  color: #fff;
  font-size: 10px;
  font-weight: 700;
}
.phase-biz-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.phase-dot {
  width: 6px;
  height: 6px;
  flex: none;
  border-radius: 50%;
  background: var(--tone);
}
.phase-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.phase-row {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 5px 6px;
  border-radius: 8px;
  text-align: left;
  transition: background 0.14s ease, box-shadow 0.14s ease;
}
.phase-row:hover {
  background: rgba(255, 255, 255, 0.95);
  box-shadow: 0 2px 8px rgba(45, 62, 94, 0.07);
}
.phase-name {
  flex: 1;
  min-width: 0;
  font-size: 12px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.phase-days {
  flex: none;
  font-size: 10.5px;
  color: var(--text-secondary);
  font-variant-numeric: tabular-nums;
}
.phase-days.soon {
  color: #d97706;
  font-weight: 600;
}
.phase-empty {
  margin: 2px 0 0;
  padding: 9px 6px;
  text-align: center;
  font-size: 11px;
  color: var(--text-tertiary);
}

.dash-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 300px;
  gap: 14px;
  align-items: start;
}
.left-stack,
.side-stack {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.hero-row {
  display: grid;
  grid-template-columns: 0.9fr 1.1fr;
  gap: 14px;
}
.hero-card {
  position: relative;
  overflow: hidden;
  border-radius: var(--r-xl);
  padding: 16px;
  text-align: left;
  min-height: 140px;
  transition: transform 0.18s ease, box-shadow 0.18s ease;
}
.hero-card:hover {
  transform: translateY(-2px);
  box-shadow: var(--shadow-2);
}
.completion {
  background: linear-gradient(135deg, #b6df7d, #8cc94f 55%, #74b93c);
  box-shadow: 0 12px 26px rgba(124, 193, 66, 0.26);
  color: #fff;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
}
.hero-text {
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
}
.hero-label {
  font-size: 13px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.92);
}
.completion strong {
  font-size: 37px;
  font-weight: 700;
  line-height: 1;
  letter-spacing: -1px;
}
.completion strong em {
  font-style: normal;
  font-size: 17px;
  font-weight: 600;
  margin-left: 2px;
}
.completion .progress {
  width: 78%;
  margin-top: 6px;
}
.hero-foot {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.82);
}
.hero-art {
  position: absolute;
  right: -26px;
  bottom: -22px;
  opacity: 0.75;
}

.trend {
  background: linear-gradient(135deg, #ffbf92, #ff9d76 52%, #fb8b6c);
  box-shadow: 0 12px 26px rgba(255, 141, 108, 0.26);
  color: #fff;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.trend-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  position: relative;
  z-index: 2;
}
.trend-legend {
  font-size: 10.5px;
  color: rgba(255, 255, 255, 0.82);
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.trend-legend .dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #fff;
  margin-left: 6px;
}
.trend-legend .dot.soft {
  background: rgba(255, 255, 255, 0.45);
}
.trend-body {
  position: relative;
  z-index: 2;
  margin-top: 8px;
}
.trend-axis {
  position: relative;
  z-index: 2;
  display: flex;
  justify-content: space-between;
  font-size: 10px;
  color: rgba(255, 255, 255, 0.85);
  padding: 0 4px;
  margin-top: 2px;
}
.trend-art {
  position: absolute;
  right: -18px;
  bottom: -30px;
  opacity: 0.5;
}

.lists-row {
  display: grid;
  grid-template-columns: 1.05fr 0.95fr;
  gap: 14px;
  align-items: start;
}

.todo-list {
  display: flex;
  flex-direction: column;
}
.todo-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 5px 4px;
  border-radius: 10px;
  transition: background 0.14s ease;
}
.todo-row:hover {
  background: rgba(67, 139, 255, 0.045);
}
.check-btn {
  width: 18px;
  height: 18px;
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
.todo-main {
  flex: 1;
  min-width: 0;
  text-align: left;
  display: flex;
  align-items: center;
  gap: 8px;
}
.todo-name {
  font-size: 13px;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.todo-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.todo-meta .badge {
  height: 18px;
  font-size: 10px;
  padding: 0 6px;
}
.todo-activity {
  font-size: 10.5px;
  color: var(--text-tertiary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.todo-time {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11.5px;
  color: var(--text-secondary);
  font-variant-numeric: tabular-nums;
}
.todo-time.late {
  color: var(--danger);
}

.recent-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.recent-row {
  display: flex;
  gap: 11px;
  width: 100%;
  text-align: left;
  padding: 4px;
  border-radius: 14px;
  transition: background 0.14s ease, transform 0.14s ease;
}
.recent-row:hover {
  background: rgba(255, 255, 255, 0.7);
  transform: translateY(-1px);
}
.thumb {
  width: 40px;
  height: 40px;
  flex: none;
  border-radius: 12px;
  display: grid;
  place-items: center;
  color: #fff;
  font-size: 16px;
  font-weight: 700;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.4);
  overflow: hidden;
}
.thumb-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.recent-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.recent-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 600;
}
.recent-title .badge {
  height: 18px;
  font-size: 10px;
  padding: 0 6px;
}
.recent-sub {
  font-size: 10.5px;
  color: var(--text-tertiary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.recent-progress {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-top: 2px;
}
.recent-progress .progress {
  flex: 1;
  height: 5px;
}
.recent-progress em {
  font-style: normal;
  font-size: 10.5px;
  color: var(--text-secondary);
  font-variant-numeric: tabular-nums;
}

.quick-card {
  padding: 16px;
}
.quick-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px;
}
.quick-tile {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 12px 8px;
  border-radius: 14px;
  text-align: center;
  background: rgba(255, 255, 255, 0.62);
  border: 1px solid rgba(255, 255, 255, 0.8);
  text-align: left;
  transition: all 0.16s ease;
}
.quick-tile:hover {
  background: #fff;
  transform: translateY(-2px);
  box-shadow: var(--shadow-1);
}
.quick-icon {
  width: 32px;
  height: 32px;
  border-radius: 11px;
  display: grid;
  place-items: center;
}
.quick-icon.green {
  color: #1f9d78;
  background: var(--success-soft);
}
.quick-icon.orange {
  color: #c9761f;
  background: var(--warning-soft);
}
.quick-icon.purple {
  color: #7a58e0;
  background: var(--purple-soft);
}
.quick-icon.blue {
  color: #2f74e8;
  background: var(--primary-soft);
}
.quick-tile strong {
  font-size: 12.5px;
  font-weight: 600;
}

.calendar-card {
  padding: 16px;
}
.cal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}
.cal-title {
  font-size: 13.5px;
  font-weight: 600;
}
.cal-nav {
  display: flex;
  gap: 2px;
}
.cal-nav button {
  width: 24px;
  height: 24px;
  border-radius: 8px;
  display: grid;
  place-items: center;
  color: var(--text-secondary);
}
.cal-nav button:hover {
  background: rgba(40, 51, 77, 0.06);
  color: var(--text-primary);
}
.cal-week,
.cal-grid {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 2px;
}
.cal-week span {
  text-align: center;
  font-size: 10.5px;
  color: var(--text-tertiary);
  padding-bottom: 4px;
}
.cal-day {
  position: relative;
  height: 27px;
  border-radius: 9px;
  font-size: 11.5px;
  color: var(--text-primary);
  font-variant-numeric: tabular-nums;
  transition: background 0.14s ease, color 0.14s ease;
}
.cal-day:hover {
  background: rgba(67, 139, 255, 0.08);
}
.cal-day.muted {
  color: var(--text-tertiary);
  opacity: 0.55;
}
.cal-day.marked::after {
  content: '';
  position: absolute;
  bottom: 3px;
  left: 50%;
  transform: translateX(-50%);
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: var(--warning);
}
.cal-day.today {
  background: linear-gradient(140deg, #8fe3bf, #42c99a);
  color: #fff;
  font-weight: 600;
  box-shadow: 0 6px 12px rgba(66, 201, 154, 0.3);
}
.cal-day.today::after {
  display: none;
}
.cal-foot {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--border-line);
}
.foot-line {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: var(--text-secondary);
}
.foot-line.danger {
  color: var(--danger);
}
.foot-line .dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
}
.foot-line .dot.green {
  background: var(--success);
}
.foot-line .dot.red {
  background: var(--danger);
}

.reminder-card {
  padding: 16px;
}
.reminder-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.reminder-row {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 4px;
  border-radius: 9px;
  text-align: left;
}
.reminder-row:hover {
  background: rgba(255, 255, 255, 0.72);
}
.reminder-tag {
  flex: none;
  font-size: 10px;
  font-weight: 600;
  padding: 2px 6px;
  border-radius: 6px;
}
.reminder-tag.red {
  color: #d64d4d;
  background: var(--danger-soft);
}
.reminder-tag.orange {
  color: #c9761f;
  background: var(--warning-soft);
}
.reminder-tag.green {
  color: #1f9d78;
  background: var(--success-soft);
}
.reminder-name {
  flex: 1;
  min-width: 0;
  font-size: 12px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.reminder-time {
  flex: none;
  font-size: 10.5px;
  color: var(--text-tertiary);
  font-variant-numeric: tabular-nums;
}

.promo-card {
  position: relative;
  overflow: hidden;
  min-height: 104px;
  border-radius: var(--r-xl);
  padding: 16px;
  background: linear-gradient(145deg, #f6dfe9, #e6e1fb 48%, #d9e9fb);
  border: 1px solid rgba(255, 255, 255, 0.8);
  box-shadow: var(--shadow-1);
}
.promo-art {
  position: absolute;
  right: -22px;
  top: -14px;
  opacity: 0.75;
}
.promo-text {
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: column;
  gap: 3px;
  margin-top: 26px;
}
.promo-text strong {
  font-size: 14px;
  font-weight: 700;
  color: #4a4560;
}
.promo-text span {
  font-size: 11px;
  color: #8a86a3;
}

@media (max-width: 1440px) {
  .onboarding {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px;
  border-radius: var(--r-xl);
}
.onb-head {
  display: flex;
  align-items: center;
  gap: 12px;
}
.onb-icon {
  width: 42px;
  height: 42px;
  flex: none;
  border-radius: 14px;
  display: grid;
  place-items: center;
  color: #fff;
  background: linear-gradient(140deg, #bda6ff, #8a6bf0);
  box-shadow: 0 8px 18px rgba(138, 107, 240, 0.24);
}
.onb-text {
  flex: 1;
  min-width: 0;
}
.onb-text h2 {
  font-size: 15px;
  font-weight: 700;
}
.onb-text p {
  font-size: 12px;
  color: var(--text-secondary);
  margin-top: 3px;
}
.onb-actions {
  display: flex;
  gap: 8px;
  flex: none;
}
.onb-steps {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}
.onb-steps li {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 10px 12px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.6);
}
.onb-num {
  width: 20px;
  height: 20px;
  flex: none;
  border-radius: 7px;
  display: grid;
  place-items: center;
  font-size: 10.5px;
  font-weight: 700;
  color: #2f74e8;
  background: var(--primary-soft);
}
.onb-steps strong {
  display: block;
  font-size: 12.5px;
  font-weight: 600;
}
.onb-steps em {
  font-style: normal;
  font-size: 10.5px;
  color: var(--text-tertiary);
  line-height: 1.55;
}

.stat-grid {
    grid-template-columns: repeat(5, minmax(0, 1fr));
  }
  .stat-value {
    font-size: 22px;
  }
}
@media (max-width: 1400px) {
  .dash-grid {
    grid-template-columns: minmax(0, 1fr) 278px;
  }
  .dash-grid .todo-activity {
    display: none;
  }
  .stat-card {
    padding: 12px;
    gap: 9px;
  }
  .stat-icon {
    width: 38px;
    height: 38px;
  }
}
@media (max-width: 1180px) {
  .dash-grid {
    grid-template-columns: 1fr;
  }
  .lists-row {
    grid-template-columns: 1fr;
  }
  .quick-grid {
    grid-template-columns: repeat(2, 1fr);
  }
  .phase-countdown,
  .phase-columns {
    grid-template-columns: 1fr;
  }
}
</style>
