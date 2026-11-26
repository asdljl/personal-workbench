<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import GlassDrawer from '../components/GlassDrawer.vue'
import AppIcon from '../components/AppIcon.vue'
import StatusPill from '../components/StatusPill.vue'
import EmptyState from '../components/EmptyState.vue'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import DelayDialog from '../components/DelayDialog.vue'
import { closeDrawer, openActivity } from '../composables/useNavigation'
import {
  addTaskNote,
  createTask,
  delayTask,
  displayStatus,
  isOverdue,
  logsOfTask,
  remindersOfTask,
  setTaskStatus,
  state,
  taskById,
  updateTask,
} from '../store/workspace'
import type { ActivityTask, ReminderDraft, ReminderType, TaskStatus } from '../types'
import {
  formatDate,
  formatDateTime,
  formatTime,
  fromLocalInput,
  toLocalInput,
} from '../utils/date'
import { toastError, toastSuccess, toastWarning } from '../composables/useToast'

const props = defineProps<{
  drawerKey: string
  id: string | null
  mode: 'create' | 'edit' | 'view'
  payload?: Record<string, unknown>
  leaving: boolean
  isTop: boolean
}>()

const view = ref(props.mode)
const nameInput = ref<HTMLInputElement | null>(null)

// 新建任务（含 Ctrl+Alt+N 快捷唤起）时自动聚焦名称，少点一次
onMounted(() => {
  if (props.mode !== 'create') return
  void nextTick(() => nameInput.value?.focus())
})
const showDiscard = ref(false)
const showDelay = ref(false)
const submitting = ref(false)
const noteDraft = ref('')

const task = computed<ActivityTask | undefined>(() => taskById(props.id))

const form = reactive({
  activityId: (props.payload?.activityId as string | null) ?? '',
  name: '',
  description: '',
  status: 'todo' as TaskStatus,
  startAt: '',
  dueAt: '',
  notes: '',
})
const reminders = ref<ReminderDraft[]>([])
const errors = reactive<Record<string, string>>({})
const initialSnapshot = ref('')

const activityOptions = computed(() =>
  state.activities.filter((a) => a.status !== 'archived').sort((a, b) => a.name.localeCompare(b.name, 'zh')),
)

const activity = computed(() => state.activities.find((a) => a.id === form.activityId))

function uidDraft() {
  return `draft_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

function loadTask() {
  const t = task.value
  if (!t) return
  form.activityId = t.activityId
  form.name = t.name
  form.description = t.description
  form.status = t.status
  form.startAt = toLocalInput(t.startAt)
  form.dueAt = toLocalInput(t.dueAt)
  form.notes = t.notes
  reminders.value = remindersOfTask(t.id).map((r) => ({
    id: r.id,
    remindAt: r.remindAt,
    type: r.type,
  }))
}

watch(
  () => props.id,
  () => {
    if (view.value !== 'create') loadTask()
  },
  { immediate: true },
)

watch(
  view,
  (v) => {
    if (v === 'edit') loadTask()
    if (v === 'view') noteDraft.value = ''
    setTimeout(() => (initialSnapshot.value = snapshot()), 0)
  },
  { immediate: true },
)

const snapshot = () =>
  JSON.stringify({ form, reminders: reminders.value.map((r) => [r.remindAt, r.type]) })

const dirty = computed(() => (view.value === 'edit' ? snapshot() !== initialSnapshot.value : false))

function requestClose() {
  if (view.value === 'edit' && dirty.value) {
    showDiscard.value = true
    return
  }
  closeDrawer()
}

/* ---------- 提醒草稿 ---------- */
const typeOptions: { value: ReminderType; label: string }[] = [
  { value: 'custom', label: '自定义提醒' },
  { value: 'start', label: '开始提醒' },
  { value: 'due', label: '截止提醒' },
  { value: 'overdue', label: '逾期提醒' },
]

function addReminder() {
  const base = form.dueAt ? new Date(form.dueAt).getTime() - 30 * 60000 : Date.now() + 3600000
  const iso = new Date(Math.max(base, Date.now() + 60000)).toISOString()
  reminders.value.push({ id: uidDraft(), remindAt: iso, type: 'custom' })
}

function removeReminder(id: string) {
  reminders.value = reminders.value.filter((r) => r.id !== id)
}

function setReminderTime(id: string, value: string) {
  const iso = fromLocalInput(value)
  const item = reminders.value.find((r) => r.id === id)
  if (item && iso) item.remindAt = iso
}

/* ---------- 校验与保存 ---------- */
function validate(): boolean {
  Object.keys(errors).forEach((k) => delete errors[k])
  if (!form.name.trim()) errors.name = '请填写任务名称'
  if (!form.activityId) errors.activityId = '任务必须关联一个活动'
  if (form.startAt && form.dueAt && new Date(form.dueAt) < new Date(form.startAt)) {
    errors.dueAt = '截止时间不能早于开始时间'
  }
  const times = reminders.value.map((r) => new Date(r.remindAt).getTime())
  if (new Set(times).size !== times.length) {
    errors.reminders = '存在重复的提醒时间，请去重后再保存'
  }
  return Object.keys(errors).length === 0
}

function buildInput() {
  return {
    activityId: form.activityId,
    name: form.name,
    description: form.description,
    status: form.status,
    startAt: fromLocalInput(form.startAt),
    dueAt: fromLocalInput(form.dueAt),
    notes: form.notes,
    reminders: [...reminders.value],
  }
}

function save() {
  if (!validate()) {
    toastWarning('请检查表单', Object.values(errors)[0])
    return
  }
  submitting.value = true
  try {
    if (view.value === 'create') {
      const created = createTask(buildInput())
      toastSuccess('任务已创建', created.name)
      closeDrawer()
    } else if (task.value) {
      updateTask(task.value.id, buildInput())
      toastSuccess('任务已保存', form.name)
      view.value = 'view'
    }
  } catch (err) {
    toastError('保存失败', err instanceof Error ? err.message : '未知错误')
  } finally {
    submitting.value = false
  }
}

/* ---------- 详情操作 ---------- */
const taskReminders = computed(() => (props.id ? remindersOfTask(props.id) : []))
const logs = computed(() => (props.id ? logsOfTask(props.id) : []))
const pendingCount = computed(() => taskReminders.value.filter((r) => r.status === 'pending').length)

function complete() {
  if (!task.value) return
  setTaskStatus(task.value.id, 'done')
  toastSuccess('任务已完成', '未触发的提醒已自动失效')
}

function cancelTask() {
  if (!task.value) return
  setTaskStatus(task.value.id, 'cancelled', '用户取消任务')
  toastSuccess('任务已取消')
}

function reopen() {
  if (!task.value) return
  setTaskStatus(task.value.id, 'todo', '重新打开任务')
  toastSuccess('任务已重新打开')
}

function onDelay(dueAt: string, reshift: boolean) {
  if (!task.value) return
  delayTask(task.value.id, dueAt, reshift)
  toastSuccess('已延期', `新的截止时间：${formatDateTime(dueAt)}`)
  showDelay.value = false
}

function saveNote() {
  if (!task.value || !noteDraft.value.trim()) return
  addTaskNote(task.value.id, noteDraft.value)
  noteDraft.value = ''
  toastSuccess('已记录执行备注')
}

const statusLabel: Record<string, string> = {
  pending: '待触发',
  triggered: '已触发',
  handled: '已处理',
  cancelled: '已失效',
}
const reminderTypeLabel: Record<string, string> = {
  start: '开始',
  due: '截止',
  custom: '自定义',
  overdue: '逾期',
}

const businessName = computed(() => {
  const bid = activity.value?.businessId ?? null
  return state.businesses.find((b) => b.id === bid)?.name ?? '未归属业务'
})
</script>

<template>
  <GlassDrawer
    :title="view === 'create' ? '新建任务' : form.name || '任务详情'"
    :subtitle="
      view === 'create'
        ? '任务必须归属一个活动'
        : `${activity?.name ?? '未知活动'} · ${businessName}`
    "
    icon="tasks"
    :width="view === 'view' ? 480 : 480"
    :tone="view === 'view' && task && displayStatus(task) === 'overdue' ? 'orange' : 'default'"
    :leaving="leaving"
    :is-top="isTop"
    @request-close="requestClose"
  >
    <template v-if="view === 'view' && task" #overview>
      <div class="task-overview">
        <StatusPill :status="displayStatus(task)" dot />
        <span class="ov-chip">
          <AppIcon name="calendar" :size="12" />
          {{ task.dueAt ? `截止 ${formatDate(task.dueAt)} ${formatTime(task.dueAt)}` : '未设置截止' }}
        </span>
        <span class="ov-chip">
          <AppIcon name="bell" :size="12" />
          待触发 {{ pendingCount }}
        </span>
      </div>
    </template>

    <!-- ===== 表单 ===== -->
    <div v-if="view !== 'view'" class="form-body">
      <div class="field">
        <label class="field-label">任务名称 <span class="req">*</span></label>
        <input
          ref="nameInput"
          v-model="form.name"
          class="input"
          :class="{ invalid: errors.name }"
          placeholder="例如：完成活动页开发"
        />
        <span v-if="errors.name" class="field-error">{{ errors.name }}</span>
      </div>

      <div class="field">
        <label class="field-label">所属活动 <span class="req">*</span></label>
        <select v-model="form.activityId" class="select" :class="{ invalid: errors.activityId }">
          <option value="">请选择活动</option>
          <option v-for="a in activityOptions" :key="a.id" :value="a.id">
            {{ a.name }}{{ a.businessId ? '' : '（未归属业务）' }}
          </option>
        </select>
        <span v-if="errors.activityId" class="field-error">{{ errors.activityId }}</span>
      </div>

      <div class="field-row">
        <div class="field">
          <label class="field-label">开始时间</label>
          <input v-model="form.startAt" type="datetime-local" class="input" />
        </div>
        <div class="field">
          <label class="field-label">截止时间</label>
          <input v-model="form.dueAt" type="datetime-local" class="input" :class="{ invalid: errors.dueAt }" />
        </div>
      </div>
      <span v-if="errors.dueAt" class="field-error block">{{ errors.dueAt }}</span>

      <div class="field">
        <label class="field-label">任务状态</label>
        <select v-model="form.status" class="select">
          <option value="todo">待开始</option>
          <option value="doing">进行中</option>
          <option value="done">已完成</option>
          <option value="cancelled">已取消</option>
        </select>
      </div>

      <div class="field">
        <label class="field-label">任务描述</label>
        <textarea v-model="form.description" class="textarea" placeholder="任务范围、验收标准等" />
      </div>

      <div class="field">
        <div class="reminder-head">
          <label class="field-label">提醒时间</label>
          <button class="btn btn-ghost btn-sm" @click="addReminder">
            <AppIcon name="plus" :size="13" />
            添加提醒
          </button>
        </div>

        <div v-if="reminders.length" class="reminder-editor">
          <div v-for="item in reminders" :key="item.id" class="reminder-edit-row">
            <input
              type="datetime-local"
              class="input input-sm"
              :value="toLocalInput(item.remindAt)"
              @change="setReminderTime(item.id, ($event.target as HTMLInputElement).value)"
            />
            <select
              class="select select-xs"
              :value="item.type"
              @change="item.type = ($event.target as HTMLSelectElement).value as ReminderType"
            >
              <option v-for="o in typeOptions" :key="o.value" :value="o.value">{{ o.label }}</option>
            </select>
            <button class="icon-del" aria-label="删除提醒" @click="removeReminder(item.id)">
              <AppIcon name="close" :size="13" />
            </button>
          </div>
          <span v-if="errors.reminders" class="field-error">{{ errors.reminders }}</span>
        </div>
        <span v-else class="field-hint">
          未添加自定义提醒。保存时会按提醒偏好自动生成开始/截止提醒。
        </span>
      </div>

      <div class="field">
        <label class="field-label">备注</label>
        <textarea v-model="form.notes" class="textarea" placeholder="执行记录、上下文说明" />
      </div>
    </div>

    <!-- ===== 详情 ===== -->
    <div v-else-if="task" class="detail-body">
      <div class="detail-actions">
        <button v-if="task.status !== 'done'" class="btn btn-primary btn-sm" @click="complete">
          <AppIcon name="check" :size="14" />
          标记完成
        </button>
        <button v-else class="btn btn-ghost btn-sm" @click="reopen">
          <AppIcon name="refresh" :size="14" />
          重新打开
        </button>
        <button
          v-if="task.status !== 'done' && task.status !== 'cancelled'"
          class="btn btn-ghost btn-sm"
          @click="showDelay = true"
        >
          <AppIcon name="clock" :size="14" />
          延期
        </button>
        <button
          v-if="task.status !== 'cancelled'"
          class="btn btn-quiet btn-sm"
          @click="cancelTask"
        >
          取消任务
        </button>
      </div>

      <div class="info-card">
        <div class="info-row">
          <span>所属活动</span>
          <button class="link-inline" @click="openActivity(task.activityId)">
            {{ activity?.name }} <AppIcon name="chevronRight" :size="12" />
          </button>
        </div>
        <div class="info-row">
          <span>开始时间</span>
          <strong>{{ task.startAt ? formatDateTime(task.startAt) : '未设置' }}</strong>
        </div>
        <div class="info-row">
          <span>截止时间</span>
          <strong :class="{ danger: isOverdue(task) }">
            {{ task.dueAt ? formatDateTime(task.dueAt) : '未设置' }}
          </strong>
        </div>
        <div class="info-row" v-if="task.completedAt">
          <span>完成时间</span>
          <strong>{{ formatDateTime(task.completedAt) }}</strong>
        </div>
        <div class="info-row">
          <span>来源</span>
          <strong>{{ task.sourceTemplateId ? '任务模板生成' : '手动创建' }}</strong>
        </div>
      </div>

      <h4 class="block-title">任务描述</h4>
      <p class="desc-text">{{ task.description || '暂无描述' }}</p>

      <h4 class="block-title">提醒（{{ taskReminders.length }}）</h4>
      <ul v-if="taskReminders.length" class="reminder-list">
        <li v-for="r in taskReminders" :key="r.id" class="reminder-item">
          <span class="reminder-type">{{ reminderTypeLabel[r.type] }}</span>
          <span class="reminder-time">{{ formatDateTime(r.remindAt) }}</span>
          <span
            class="badge"
            :class="
              r.status === 'pending'
                ? 'badge-blue'
                : r.status === 'triggered'
                  ? 'badge-orange'
                  : r.status === 'handled'
                    ? 'badge-green'
                    : 'badge-gray'
            "
          >
            {{ statusLabel[r.status] }}
          </span>
        </li>
      </ul>
      <p v-else class="muted-text">该任务没有提醒记录。</p>

      <h4 class="block-title">执行记录</h4>
      <div class="note-editor">
        <textarea v-model="noteDraft" class="textarea" placeholder="补充一条执行备注，会写入任务记录" />
        <button class="btn btn-ghost btn-sm" :disabled="!noteDraft.trim()" @click="saveNote">添加备注</button>
      </div>

      <ul v-if="logs.length" class="log-list">
        <li v-for="log in logs" :key="log.id" class="log-item">
          <span class="log-dot" :class="log.actionType" />
          <div class="log-body">
            <div class="log-head">
              <strong>
                {{
                  log.actionType === 'status'
                    ? '状态变更'
                    : log.actionType === 'delay'
                      ? '延期'
                      : log.actionType === 'note'
                        ? '备注'
                        : log.actionType === 'create'
                          ? '创建'
                          : '更新'
                }}
              </strong>
              <span>{{ formatDateTime(log.createdAt) }}</span>
            </div>
            <p>{{ log.content }}</p>
          </div>
        </li>
      </ul>
      <EmptyState v-else compact title="暂无执行记录" desc="状态变更、延期和备注都会记录在这里。" />
    </div>

    <template #footer>
      <template v-if="view === 'create'">
        <button class="btn btn-ghost" @click="requestClose">取消</button>
        <button class="btn btn-primary" :disabled="submitting" @click="save">创建任务</button>
      </template>
      <template v-else-if="view === 'edit'">
        <button class="btn btn-ghost" @click="requestClose">取消</button>
        <button class="btn btn-primary" :disabled="submitting" @click="save">保存修改</button>
      </template>
      <template v-else>
        <button class="btn btn-ghost" style="margin-right: auto" @click="closeDrawer">关闭</button>
        <button class="btn btn-primary" @click="view = 'edit'">编辑任务</button>
      </template>
    </template>
  </GlassDrawer>

  <DelayDialog
    v-if="showDelay && task"
    :task-name="task.name"
    :current-due="task.dueAt"
    :pending-reminders="pendingCount"
    @cancel="showDelay = false"
    @confirm="onDelay"
  />

  <ConfirmDialog
    v-if="showDiscard"
    title="放弃未保存的修改？"
    description="关闭后本次修改不会保留。"
    confirm-text="放弃修改"
    tone="danger"
    @cancel="showDiscard = false"
    @confirm="showDiscard = false; closeDrawer()"
  />
</template>

<style scoped>
.task-overview {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 10px 12px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.66);
  border: 1px solid rgba(255, 255, 255, 0.8);
}
.ov-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--text-secondary);
}

.form-body,
.detail-body {
  display: flex;
  flex-direction: column;
}
.field-error.block {
  margin-top: -10px;
  margin-bottom: 12px;
}
.reminder-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.reminder-editor {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 10px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.55);
  border: 1px solid var(--border-line);
}
.reminder-edit-row {
  display: flex;
  align-items: center;
  gap: 7px;
}
.input-sm {
  height: 36px;
  min-height: 36px;
  font-size: 12px;
  flex: 1;
}
.select-xs {
  width: 108px;
  min-height: 36px;
  height: 36px;
  font-size: 11.5px;
  padding: 0 26px 0 8px;
}
.icon-del {
  width: 28px;
  height: 28px;
  flex: none;
  border-radius: 8px;
  display: grid;
  place-items: center;
  color: var(--text-tertiary);
}
.icon-del:hover {
  background: var(--danger-soft);
  color: var(--danger);
}

.detail-actions {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}
.info-card {
  padding: 12px 14px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.7);
  border: 1px solid rgba(255, 255, 255, 0.85);
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.info-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12.5px;
  gap: 12px;
}
.info-row > span {
  color: var(--text-secondary);
}
.info-row strong {
  font-weight: 600;
  text-align: right;
}
.info-row strong.danger {
  color: var(--danger);
}
.link-inline {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: 12.5px;
  color: var(--primary);
}
.link-inline:hover {
  text-decoration: underline;
}
.block-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-secondary);
  margin: 16px 0 8px;
}
.desc-text {
  font-size: 12.5px;
  line-height: 1.75;
  padding: 12px 14px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.6);
}
.muted-text {
  font-size: 12px;
  color: var(--text-tertiary);
}
.reminder-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.reminder-item {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 8px 12px;
  border-radius: 11px;
  background: rgba(255, 255, 255, 0.62);
  font-size: 12px;
}
.reminder-type {
  font-size: 10.5px;
  color: #2f74e8;
  background: var(--primary-soft);
  padding: 2px 6px;
  border-radius: 6px;
}
.reminder-time {
  flex: 1;
  font-variant-numeric: tabular-nums;
  color: var(--text-secondary);
}
.note-editor {
  display: flex;
  gap: 8px;
  align-items: flex-start;
}
.note-editor .textarea {
  min-height: 62px;
}
.log-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 12px;
}
.log-item {
  display: flex;
  gap: 9px;
}
.log-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  margin-top: 6px;
  flex: none;
  background: var(--primary);
}
.log-dot.status {
  background: var(--success);
}
.log-dot.delay {
  background: var(--warning);
}
.log-dot.note {
  background: var(--purple);
}
.log-body {
  flex: 1;
  padding: 9px 12px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.6);
}
.log-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.log-head strong {
  font-size: 11.5px;
  font-weight: 600;
}
.log-head span {
  font-size: 10px;
  color: var(--text-tertiary);
}
.log-body p {
  font-size: 11.5px;
  color: var(--text-secondary);
  margin-top: 3px;
  line-height: 1.6;
}
</style>
