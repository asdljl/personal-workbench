<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import GlassDrawer from '../components/GlassDrawer.vue'
import AppIcon from '../components/AppIcon.vue'
import StatusPill from '../components/StatusPill.vue'
import EmptyState from '../components/EmptyState.vue'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import {
  closeDrawer,
  newTask,
  openTask,
  replaceTopDrawer,
} from '../composables/useNavigation'
import {
  selectableActivityStatuses,
  activityById,
  activityProgress,
  activityState,
  attributeValuesOf,
  businessById,
  createActivity,
  definitionsOfTemplates,
  deriveStatusFromTimes,
  setActivityAttributeValues,
  setActivityStatus,
  state,
  tasksOfActivity,
  templatesForBusiness,
  updateActivity,
} from '../store/workspace'
import type { Activity, AttributeDefinition, TaskTemplate } from '../types'
import { formatDate, formatDateTime, formatRange, formatTime, fromLocalInput, toLocalInput } from '../utils/date'
import { toastError, toastSuccess } from '../composables/useToast'
import { copyText } from '../utils/clipboard'
import { normalizeExternalUrl, openExternal } from '../utils/openExternal'

const props = defineProps<{
  drawerKey: string
  id: string | null
  mode: 'create' | 'edit' | 'view'
  payload?: Record<string, unknown>
  leaving: boolean
  isTop: boolean
}>()

const view = ref<'create' | 'edit' | 'view'>(props.mode)
const step = ref(1)
const activeTab = ref<'info' | 'tasks' | 'timeline' | 'logs'>('info')
const showDiscard = ref(false)
const submitting = ref(false)

const activity = computed<Activity | undefined>(() => activityById(props.id))

const form = reactive({
  name: '',
  businessId: null as string | null,
  description: '',
  startAt: '',
  endAt: '',
  devStartAt: '',
  devEndAt: '',
  testStartAt: '',
  testEndAt: '',
  onlineStartAt: '',
  onlineEndAt: '',
  status: 'planning',
  statusAuto: true,
  attributeTemplateIds: [] as string[],
})
const attributeValues = reactive<Record<string, string | number | string[] | null>>({})
const selections = reactive<Record<string, string[]>>({})
const errors = reactive<Record<string, string>>({})

function defaultStart() {
  const d = new Date()
  d.setHours(10, 0, 0, 0)
  return d.toISOString()
}
function defaultEnd() {
  const d = new Date()
  d.setDate(d.getDate() + 7)
  d.setHours(23, 59, 0, 0)
  return d.toISOString()
}

function loadActivity() {
  const a = activity.value
  if (!a) return
  form.name = a.name
  form.businessId = a.businessId
  form.description = a.description
  form.startAt = toLocalInput(a.startAt)
  form.endAt = toLocalInput(a.endAt)
  form.devStartAt = toLocalInput(a.devStartAt)
  form.devEndAt = toLocalInput(a.devEndAt)
  form.testStartAt = toLocalInput(a.testStartAt)
  form.testEndAt = toLocalInput(a.testEndAt)
  form.onlineStartAt = toLocalInput(a.onlineStartAt)
  form.onlineEndAt = toLocalInput(a.onlineEndAt)
  form.status = a.status
  form.statusAuto = a.statusAuto
  form.attributeTemplateIds = [
    ...(a.attributeTemplateIds?.length ? a.attributeTemplateIds : a.attributeTemplateId ? [a.attributeTemplateId] : []),
  ]

  Object.keys(attributeValues).forEach((k) => delete attributeValues[k])
  attributeValuesOf(a.id).forEach((v) => {
    attributeValues[v.definitionId] = v.value
  })
}

watch(
  () => props.id,
  () => {
    if (view.value !== 'create') loadActivity()
  },
  { immediate: true },
)

if (view.value === 'create') {
  const payloadBusiness = (props.payload?.businessId as string | null) ?? null
  form.businessId = payloadBusiness
  form.startAt = toLocalInput(defaultStart())
  form.endAt = toLocalInput(defaultEnd())
}

function resetStatusAuto() {
  form.statusAuto = true
  form.status = derivedStatus()
}

function derivedStatus(): string {
  return deriveStatusFromTimes({
    startAt: fromLocalInput(form.startAt),
    endAt: fromLocalInput(form.endAt),
    devStartAt: fromLocalInput(form.devStartAt),
    devEndAt: fromLocalInput(form.devEndAt),
    testStartAt: fromLocalInput(form.testStartAt),
    testEndAt: fromLocalInput(form.testEndAt),
    onlineStartAt: fromLocalInput(form.onlineStartAt),
    onlineEndAt: fromLocalInput(form.onlineEndAt),
  })
}

watch(
  () => [
    form.startAt,
    form.endAt,
    form.devStartAt,
    form.devEndAt,
    form.testStartAt,
    form.testEndAt,
    form.onlineStartAt,
    form.onlineEndAt,
  ],
  () => {
    if (form.statusAuto) form.status = derivedStatus()
  },
)

const initialSnapshot = ref('')


function snapshot() {
  return JSON.stringify({ form, attributeValues, selections })
}

watch(
  () => view.value,
  (v) => {
    if (v === 'edit') loadActivity()
    if (v !== 'create') {
      activeTab.value = 'info'
      setTimeout(() => (initialSnapshot.value = snapshot()), 0)
    }
  },
  { immediate: true },
)

const dirty = computed(() => view.value === 'create' && step.value > 1 ? true : snapshot() !== initialSnapshot.value)

function requestClose() {
  if ((view.value === 'create' || view.value === 'edit') && dirty.value) {
    showDiscard.value = true
    return
  }
  closeDrawer()
}

/* ---------------- 属性模板与动态字段 ---------------- */
const availableAttributeTemplates = computed(() =>
  state.attributeTemplates.filter(
    (t) => t.scope === 'global' || (form.businessId ? t.businessId === form.businessId : false),
  ),
)

const dynamicDefinitions = computed<AttributeDefinition[]>(() =>
  definitionsOfTemplates(form.attributeTemplateIds),
)

function toggleAttributeTemplate(id: string) {
  form.attributeTemplateIds = form.attributeTemplateIds.includes(id)
    ? form.attributeTemplateIds.filter((x) => x !== id)
    : [...form.attributeTemplateIds, id]
}

// 切换业务后清掉该业务下不再可用的模板，避免留下无来源的字段
watch(
  () => form.businessId,
  () => {
    if (!form.attributeTemplateIds.length) return
    const available = new Set(availableAttributeTemplates.value.map((t) => t.id))
    const removed = form.attributeTemplateIds.filter((id) => !available.has(id))
    form.attributeTemplateIds = form.attributeTemplateIds.filter((id) => available.has(id))
    if (!removed.length) return
    const validIds = new Set(dynamicDefinitions.value.map((d) => d.id))
    Object.keys(attributeValues).forEach((k) => {
      if (!validIds.has(k)) delete attributeValues[k]
    })
  },
)

function fieldValue(def: AttributeDefinition) {
  const v = attributeValues[def.id]
  if (def.type === 'multiselect') return Array.isArray(v) ? v : []
  return v ?? ''
}

function setFieldValue(def: AttributeDefinition, value: string | number | string[] | null) {
  attributeValues[def.id] = value
  if (errors[def.id]) delete errors[def.id]
}

function toggleMulti(def: AttributeDefinition, option: string) {
  const current = fieldValue(def) as string[]
  const next = current.includes(option) ? current.filter((o) => o !== option) : [...current, option]
  setFieldValue(def, next)
}

/* ---------------- 任务模板选择 ---------------- */
const availableTemplates = computed<TaskTemplate[]>(() => {
  const list = templatesForBusiness(form.businessId)
  return [...list].sort((a, b) => (a.scope === b.scope ? a.name.localeCompare(b.name, 'zh') : a.scope === 'global' ? -1 : 1))
})

const globalTemplates = computed(() => availableTemplates.value.filter((t) => t.scope === 'global'))
const businessTemplates = computed(() => availableTemplates.value.filter((t) => t.scope === 'business'))

const expandedTemplates = reactive<Record<string, boolean>>({})

function ensureExpanded() {
  availableTemplates.value.forEach((t, index) => {
    if (expandedTemplates[t.id] === undefined) expandedTemplates[t.id] = index < 2
  })
}

function toggleItem(templateId: string, itemId: string) {
  const list = selections[templateId] ?? []
  selections[templateId] = list.includes(itemId)
    ? list.filter((x) => x !== itemId)
    : [...list, itemId]
}

function selectAll(template: TaskTemplate) {
  const all = template.items.map((i) => i.id)
  const selected = selections[template.id] ?? []
  selections[template.id] = selected.length === all.length ? [] : all
}

function isAllSelected(template: TaskTemplate) {
  return (selections[template.id] ?? []).length === template.items.length && template.items.length > 0
}

const selectedCount = computed(() =>
  Object.values(selections).reduce((sum, list) => sum + list.length, 0),
)

const selectionsPayload = computed(() =>
  Object.entries(selections)
    .filter(([, ids]) => ids.length > 0)
    .map(([templateId, itemIds]) => ({ templateId, itemIds })),
)

/* ---------------- 校验与提交 ---------------- */
function validateStep1() {
  Object.keys(errors).forEach((k) => delete errors[k])
  if (!form.name.trim()) {
    errors.name = '请填写活动名称'
    return false
  }
  if (form.startAt && form.endAt && new Date(form.endAt) < new Date(form.startAt)) {
    errors.endAt = '结束时间不能早于开始时间'
    return false
  }
  const pairs: Array<[string, string, string, string]> = [
    [form.devStartAt, form.devEndAt, 'devEndAt', '开发周期'],
    [form.testStartAt, form.testEndAt, 'testEndAt', '测试周期'],
    [form.onlineStartAt, form.onlineEndAt, 'onlineEndAt', '上线周期'],
  ]
  for (const [start, end, errKey, label] of pairs) {
    if (start && end && new Date(end) < new Date(start)) {
      errors[errKey] = `${label}结束时间不能早于开始时间`
      return false
    }
  }
  return true
}

function validateStep2() {
  Object.keys(errors).forEach((k) => delete errors[k])
  let ok = true
  dynamicDefinitions.value.forEach((def) => {
    if (!def.required) return
    const value = attributeValues[def.id]
    const empty = value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length)
    if (empty) {
      errors[def.id] = `「${def.name}」为必填字段`
      ok = false
    }
  })
  return ok
}

function nextStep() {
  if (step.value === 1 && !validateStep1()) return
  if (step.value === 2 && !validateStep2()) return
  if (step.value === 2) ensureExpanded()
  step.value = Math.min(4, step.value + 1)
}

function prevStep() {
  step.value = Math.max(1, step.value - 1)
}

function submitCreate() {
  if (!validateStep1()) {
    step.value = 1
    return
  }
  if (!validateStep2()) {
    step.value = 2
    return
  }
  submitting.value = true
  try {
    const created = createActivity({
      activity: {
        name: form.name,
        businessId: form.businessId,
        description: form.description,
        startAt: fromLocalInput(form.startAt),
        endAt: fromLocalInput(form.endAt),
        devStartAt: fromLocalInput(form.devStartAt),
        devEndAt: fromLocalInput(form.devEndAt),
        testStartAt: fromLocalInput(form.testStartAt),
        testEndAt: fromLocalInput(form.testEndAt),
        onlineStartAt: fromLocalInput(form.onlineStartAt),
        onlineEndAt: fromLocalInput(form.onlineEndAt),
        status: form.status,
        statusAuto: form.statusAuto,
        attributeTemplateIds: [...form.attributeTemplateIds],
      },
      attributeValues: { ...attributeValues },
      selections: selectionsPayload.value,
    })
    toastSuccess('活动已创建', `已生成 ${selectedCount.value} 个活动任务`)
    replaceTopDrawer({ type: 'activity', id: created.id, mode: 'view' })
  } catch (err) {
    toastError('创建失败', err instanceof Error ? err.message : '未知错误')
  } finally {
    submitting.value = false
  }
}

function submitEdit() {
  if (!activity.value) return
  if (!validateStep1()) return
  if (!validateStep2()) return
  submitting.value = true
  updateActivity(activity.value.id, {
    name: form.name,
    businessId: form.businessId,
    description: form.description,
    startAt: fromLocalInput(form.startAt),
    endAt: fromLocalInput(form.endAt),
    devStartAt: fromLocalInput(form.devStartAt),
    devEndAt: fromLocalInput(form.devEndAt),
    testStartAt: fromLocalInput(form.testStartAt),
    testEndAt: fromLocalInput(form.testEndAt),
    onlineStartAt: fromLocalInput(form.onlineStartAt),
    onlineEndAt: fromLocalInput(form.onlineEndAt),
    status: form.status,
    statusAuto: form.statusAuto,
    attributeTemplateIds: [...form.attributeTemplateIds],
  })
  setActivityAttributeValues(activity.value.id, { ...attributeValues })
  submitting.value = false
  toastSuccess('活动已保存', form.name)
  view.value = 'view'
}

function archiveActivity() {
  if (!activity.value) return
  setActivityStatus(activity.value.id, 'archived')
  toastSuccess('活动已归档', activity.value.name)
  closeDrawer()
}

function restoreActivity() {
  if (!activity.value) return
  setActivityStatus(activity.value.id, 'planning')
  toastSuccess('活动已恢复', '状态改为筹备中')
}

/* ---------------- 详情数据 ---------------- */
const activityTasks = computed(() => (props.id ? tasksOfActivity(props.id) : []))
const progress = computed(() => (props.id ? activityProgress(props.id) : { done: 0, total: 0, percent: 0 }))

const activityLogs = computed(() => {
  const ids = new Set(activityTasks.value.map((t) => t.id))
  return state.logs
    .filter((l) => ids.has(l.taskId))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 30)
    .map((log) => ({ ...log, taskName: state.tasks.find((t) => t.id === log.taskId)?.name ?? '任务' }))
})

const timelineItems = computed(() => {
  const a = activity.value
  if (!a) return []
  const items: { at: string; title: string; desc: string; tone: string }[] = []
  if (a.devStartAt) items.push({ at: a.devStartAt, title: '开发开始', desc: '进入开发周期', tone: 'orange' })
  if (a.devEndAt) items.push({ at: a.devEndAt, title: '开发完成', desc: '开发周期结束', tone: 'orange' })
  if (a.testStartAt) items.push({ at: a.testStartAt, title: '测试开始', desc: '进入测试周期', tone: 'purple' })
  if (a.testEndAt) items.push({ at: a.testEndAt, title: '测试完成', desc: '测试周期结束', tone: 'purple' })
  if (a.onlineStartAt) items.push({ at: a.onlineStartAt, title: '上线', desc: '进入上线周期', tone: 'green' })
  if (a.onlineEndAt) items.push({ at: a.onlineEndAt, title: '下线', desc: '上线周期结束', tone: 'gray' })
  if (a.startAt) items.push({ at: a.startAt, title: '活动开始', desc: '活动进入可参与状态', tone: 'green' })
  activityTasks.value
    .filter((t) => t.dueAt)
    .forEach((t) =>
      items.push({
        at: t.dueAt!,
        title: t.name,
        desc: `任务截止 · ${t.status === 'done' ? '已完成' : t.status === 'cancelled' ? '已取消' : '待处理'}`,
        tone: t.status === 'done' ? 'gray' : 'orange',
      }),
    )
  if (a.endAt) items.push({ at: a.endAt, title: '活动结束', desc: '活动周期结束', tone: 'purple' })
  return items.sort((x, y) => new Date(x.at).getTime() - new Date(y.at).getTime())
})

const businessName = computed(() => businessById(form.businessId)?.name ?? '未归属业务')

const attrSummary = computed(() => {
  const defs = definitionsOfTemplates(form.attributeTemplateIds)
  return defs.map((def) => ({
    def,
    value: attributeValues[def.id],
  }))
})

function formatAttrValue(def: AttributeDefinition, value: unknown) {
  if (value === undefined || value === null || value === '') return '未填写'
  if (Array.isArray(value)) return value.join('、') || '未填写'
  if (def.type === 'datetime' && typeof value === 'string') return formatDateTime(value)
  return String(value)
}

const templateNames = computed(
  () =>
    form.attributeTemplateIds
      .map((id) => state.attributeTemplates.find((t) => t.id === id)?.name)
      .filter((name): name is string => Boolean(name))
      .join('、') || '未使用',
)

async function copyAttrValue(value: unknown) {
  const text = Array.isArray(value) ? value.join('、') : value === undefined || value === null ? '' : String(value)
  if (!text) {
    toastError('复制失败', '该字段没有内容')
    return
  }
  const ok = await copyText(text)
  if (ok) toastSuccess('已复制', text.length > 30 ? `${text.slice(0, 30)}…` : text)
  else toastError('复制失败', '未能访问剪贴板')
}

async function openAttrUrl(value: unknown) {
  const raw = Array.isArray(value) ? value[0] : value
  if (typeof raw !== 'string' || !raw.trim()) {
    toastError('打开失败', '该字段没有链接')
    return
  }
  const ok = await openExternal(raw)
  if (ok) toastSuccess('已打开链接', normalizeExternalUrl(raw.trim()))
  else toastError('打开失败', '无法调用系统浏览器')
}

function startEdit() {
  view.value = 'edit'
  step.value = 1
}
</script>

<template>
  <GlassDrawer
    :title="view === 'create' ? '创建活动' : view === 'edit' ? '编辑活动' : form.name || activity?.name || '活动详情'"
    :subtitle="
      view === 'create'
        ? `第 ${step} 步 / 共 4 步`
        : `${businessName} · ${formatRange(fromLocalInput(form.startAt), fromLocalInput(form.endAt))}`
    "
    icon="calendar"
    :width="view === 'view' ? 520 : 520"
    :leaving="leaving"
    :is-top="isTop"
    @request-close="requestClose"
  >
    <!-- 创建：步骤指示 -->
    <template v-if="view === 'create'" #overview>
      <div class="steps">
        <div v-for="(label, i) in ['基础信息', '自定义属性', '任务模板', '确认创建']" :key="label" class="step-item" :class="{ on: step === i + 1, done: step > i + 1 }">
          <span class="step-dot">{{ step > i + 1 ? '✓' : i + 1 }}</span>
          <span class="step-label">{{ label }}</span>
          <span v-if="i < 3" class="step-line" />
        </div>
      </div>
    </template>

    <!-- 概览：详情模式 -->
    <template v-else-if="view === 'view'" #overview>
      <div class="overview">
        <div class="ov-item">
          <span>任务完成</span>
          <strong>{{ progress.done }}/{{ progress.total }}</strong>
        </div>
        <div class="ov-item">
          <span>完成进度</span>
          <strong>{{ progress.percent }}%</strong>
        </div>
        <div class="ov-item">
          <span>状态</span>
          <StatusPill :status="activity ? activityState(activity) : 'planning'" dot />
        </div>
        <div class="ov-progress">
          <div class="progress"><span :style="{ width: progress.percent + '%' }" /></div>
        </div>
      </div>
    </template>

    <!-- ============ 创建 / 编辑 表单 ============ -->
    <div v-if="view !== 'view'" class="form-body">
      <!-- Step 1 -->
      <template v-if="view === 'edit' || step === 1">
        <div class="field">
          <label class="field-label">活动名称 <span class="req">*</span></label>
          <input
            v-model="form.name"
            class="input"
            :class="{ invalid: errors.name }"
            placeholder="例如：春日狂欢活动"
            maxlength="40"
          />
          <span v-if="errors.name" class="field-error">{{ errors.name }}</span>
        </div>

        <div class="field">
          <label class="field-label">所属游戏业务</label>
          <select v-model="form.businessId" class="select">
            <option :value="null">未归属业务</option>
            <option
              v-for="b in state.businesses.filter((x) => x.status === 'active')"
              :key="b.id"
              :value="b.id"
            >
              {{ b.name }}
            </option>
          </select>
          <span class="field-hint">活动可以不归属任何业务，后续也可以调整。</span>
        </div>

        <div class="field-row">
          <div class="field">
            <label class="field-label">活动总周期 · 开始</label>
            <input v-model="form.startAt" type="datetime-local" class="input" />
          </div>
          <div class="field">
            <label class="field-label">活动总周期 · 结束</label>
            <input v-model="form.endAt" type="datetime-local" class="input" :class="{ invalid: errors.endAt }" />
            <span v-if="errors.endAt" class="field-error">{{ errors.endAt }}</span>
          </div>
        </div>

        <div class="section-divider">阶段周期（可选，用于自动推导状态）</div>

        <div class="field-row">
          <div class="field">
            <label class="field-label">开发周期 · 开始</label>
            <input v-model="form.devStartAt" type="datetime-local" class="input" />
          </div>
          <div class="field">
            <label class="field-label">开发周期 · 结束</label>
            <input v-model="form.devEndAt" type="datetime-local" class="input" :class="{ invalid: errors.devEndAt }" />
            <span v-if="errors.devEndAt" class="field-error">{{ errors.devEndAt }}</span>
          </div>
        </div>

        <div class="field-row">
          <div class="field">
            <label class="field-label">测试周期 · 开始</label>
            <input v-model="form.testStartAt" type="datetime-local" class="input" />
          </div>
          <div class="field">
            <label class="field-label">测试周期 · 结束</label>
            <input v-model="form.testEndAt" type="datetime-local" class="input" :class="{ invalid: errors.testEndAt }" />
            <span v-if="errors.testEndAt" class="field-error">{{ errors.testEndAt }}</span>
          </div>
        </div>

        <div class="field-row">
          <div class="field">
            <label class="field-label">上线周期 · 开始</label>
            <input v-model="form.onlineStartAt" type="datetime-local" class="input" />
          </div>
          <div class="field">
            <label class="field-label">上线周期 · 结束</label>
            <input v-model="form.onlineEndAt" type="datetime-local" class="input" :class="{ invalid: errors.onlineEndAt }" />
            <span v-if="errors.onlineEndAt" class="field-error">{{ errors.onlineEndAt }}</span>
          </div>
        </div>
        <span class="field-hint">配置阶段周期后，状态会按当前时间自动显示为开发中 / 测试中 / 上线中 / 已下线。</span>

        <div class="field">
          <label class="field-label">活动状态</label>
          <select v-model="form.status" class="select" @change="form.statusAuto = false">
            <option v-for="status in selectableActivityStatuses" :key="status.key" :value="status.key">
              {{ status.label }}
            </option>
            <option v-if="!selectableActivityStatuses.some((s) => s.key === form.status)" :value="form.status">
              {{ form.status }}
            </option>
          </select>
          <div class="status-hint">
            <span>{{ form.statusAuto ? '默认按起止时间自动推导' : '已手动指定，不再随起止时间变化' }}</span>
            <button v-if="!form.statusAuto" type="button" class="link-btn" @click="resetStatusAuto">恢复自动</button>
          </div>
        </div>

        <div class="field">
          <label class="field-label">活动描述</label>
          <textarea v-model="form.description" class="textarea" placeholder="活动目标、主推玩法、投放节奏等" />
        </div>
      </template>

      <!-- Step 2 -->
      <template v-if="view === 'edit' || step === 2">
        <div v-if="view === 'edit'" class="section-divider">自定义属性</div>
        <div class="field">
          <label class="field-label">属性模板（可多选组合）</label>
          <div v-if="availableAttributeTemplates.length" class="tpl-choose">
            <button
              v-for="tpl in availableAttributeTemplates"
              :key="tpl.id"
              type="button"
              class="chip"
              :class="{ on: form.attributeTemplateIds.includes(tpl.id) }"
              @click="toggleAttributeTemplate(tpl.id)"
            >
              {{ tpl.name }}<em v-if="tpl.scope === 'business'">业务专属</em>
            </button>
          </div>
          <EmptyState v-else compact title="暂无属性模板" desc="可到配置中心创建，或不使用模板直接继续。" />
          <span class="field-hint">选中的模板字段会合并到下方，再次点击可取消；未选择时仍可保存基础信息。</span>
        </div>

        <div v-if="dynamicDefinitions.length" class="dynamic-fields">
          <div v-for="def in dynamicDefinitions" :key="def.id" class="field">
            <label class="field-label">
              {{ def.name }}
              <span v-if="def.required" class="req">*</span>
            </label>

            <select
              v-if="def.type === 'select'"
              class="select"
              :class="{ invalid: errors[def.id] }"
              :value="(fieldValue(def) as string)"
              @change="setFieldValue(def, ($event.target as HTMLSelectElement).value)"
            >
              <option value="">请选择</option>
              <option v-for="opt in def.options" :key="opt" :value="opt">{{ opt }}</option>
            </select>

            <div v-else-if="def.type === 'multiselect'" class="chip-group">
              <button
                v-for="opt in def.options"
                :key="opt"
                type="button"
                class="chip"
                :class="{ on: (fieldValue(def) as string[]).includes(opt) }"
                @click="toggleMulti(def, opt)"
              >
                {{ opt }}
              </button>
            </div>

            <textarea
              v-else-if="def.type === 'textarea'"
              class="textarea"
              :class="{ invalid: errors[def.id] }"
              :value="(fieldValue(def) as string)"
              @input="setFieldValue(def, ($event.target as HTMLTextAreaElement).value)"
            />

            <input
              v-else
              class="input"
              :class="{ invalid: errors[def.id] }"
              :type="def.type === 'number' ? 'number' : def.type === 'datetime' ? 'datetime-local' : 'text'"
              :value="(fieldValue(def) as string)"
              :placeholder="def.type === 'url' ? 'https://' : '请输入'"
              @input="setFieldValue(def, def.type === 'number' ? Number(($event.target as HTMLInputElement).value) : ($event.target as HTMLInputElement).value)"
            />

            <span v-if="errors[def.id]" class="field-error">{{ errors[def.id] }}</span>
          </div>
        </div>
        <EmptyState
          v-else
          compact
          title="未选择属性模板"
          desc="可以直接下一步；需要更多字段时先到配置中心创建属性模板。"
        />
      </template>

      <!-- Step 3 -->
      <template v-if="step === 3">
        <div class="template-summary">
          <AppIcon name="layers" :size="15" />
          已选择 <strong>{{ selectedCount }}</strong> 个任务项 · 生成后为独立任务，模板后续修改不会影响它们
        </div>

        <div v-if="availableTemplates.length" class="template-list">
          <div v-if="globalTemplates.length" class="template-group">
            <div class="group-label">全局模板</div>
            <div v-for="tpl in globalTemplates" :key="tpl.id" class="template-block">
              <div class="template-head">
                <button class="expand-btn" @click="expandedTemplates[tpl.id] = !expandedTemplates[tpl.id]">
                  <AppIcon :name="expandedTemplates[tpl.id] ? 'chevronDown' : 'chevronRight'" :size="14" />
                </button>
                <div class="template-info">
                  <strong>{{ tpl.name }}</strong>
                  <em>{{ tpl.description || `${tpl.items.length} 个任务项` }}</em>
                </div>
                <button class="btn btn-quiet btn-sm" @click="selectAll(tpl)">
                  {{ isAllSelected(tpl) ? '取消全选' : '全选' }}
                </button>
              </div>
              <div v-if="expandedTemplates[tpl.id]" class="template-items">
                <label v-for="item in tpl.items" :key="item.id" class="template-item">
                  <input
                    type="checkbox"
                    :checked="(selections[tpl.id] ?? []).includes(item.id)"
                    @change="toggleItem(tpl.id, item.id)"
                  />
                  <span class="item-text">
                    <strong>{{ item.name }}</strong>
                    <em>{{ item.description || '无说明' }}</em>
                  </span>
                  <span class="item-time">
                    {{ item.dueOffsetDays === null ? '无默认截止' : `D${item.dueOffsetDays >= 0 ? '+' : ''}${item.dueOffsetDays} ${item.dueTime ?? ''}` }}
                  </span>
                </label>
              </div>
            </div>
          </div>

          <div v-if="businessTemplates.length" class="template-group">
            <div class="group-label">{{ businessName }} 专属</div>
            <div v-for="tpl in businessTemplates" :key="tpl.id" class="template-block">
              <div class="template-head">
                <button class="expand-btn" @click="expandedTemplates[tpl.id] = !expandedTemplates[tpl.id]">
                  <AppIcon :name="expandedTemplates[tpl.id] ? 'chevronDown' : 'chevronRight'" :size="14" />
                </button>
                <div class="template-info">
                  <strong>{{ tpl.name }}</strong>
                  <em>{{ tpl.description || `${tpl.items.length} 个任务项` }}</em>
                </div>
                <button class="btn btn-quiet btn-sm" @click="selectAll(tpl)">
                  {{ isAllSelected(tpl) ? '取消全选' : '全选' }}
                </button>
              </div>
              <div v-if="expandedTemplates[tpl.id]" class="template-items">
                <label v-for="item in tpl.items" :key="item.id" class="template-item">
                  <input
                    type="checkbox"
                    :checked="(selections[tpl.id] ?? []).includes(item.id)"
                    @change="toggleItem(tpl.id, item.id)"
                  />
                  <span class="item-text">
                    <strong>{{ item.name }}</strong>
                    <em>{{ item.description || '无说明' }}</em>
                  </span>
                  <span class="item-time">
                    {{ item.dueOffsetDays === null ? '无默认截止' : `D${item.dueOffsetDays >= 0 ? '+' : ''}${item.dueOffsetDays} ${item.dueTime ?? ''}` }}
                  </span>
                </label>
              </div>
            </div>
          </div>
        </div>

        <EmptyState
          v-else
          compact
          title="当前业务没有可用模板"
          desc="可以先去配置中心创建任务模板，或直接创建空活动后手动添加任务。"
        />
      </template>

      <!-- Step 4 -->
      <template v-if="step === 4">
        <div class="confirm-block">
          <div class="confirm-row">
            <span>活动名称</span>
            <strong>{{ form.name || '未填写' }}</strong>
          </div>
          <div class="confirm-row">
            <span>归属业务</span>
            <strong>{{ businessName }}</strong>
          </div>
          <div class="confirm-row">
            <span>活动总周期</span>
            <strong>{{ formatRange(fromLocalInput(form.startAt), fromLocalInput(form.endAt)) }}</strong>
          </div>
          <div v-if="form.devStartAt || form.devEndAt" class="confirm-row">
            <span>开发周期</span>
            <strong>{{ formatRange(fromLocalInput(form.devStartAt), fromLocalInput(form.devEndAt)) }}</strong>
          </div>
          <div v-if="form.testStartAt || form.testEndAt" class="confirm-row">
            <span>测试周期</span>
            <strong>{{ formatRange(fromLocalInput(form.testStartAt), fromLocalInput(form.testEndAt)) }}</strong>
          </div>
          <div v-if="form.onlineStartAt || form.onlineEndAt" class="confirm-row">
            <span>上线周期</span>
            <strong>{{ formatRange(fromLocalInput(form.onlineStartAt), fromLocalInput(form.onlineEndAt)) }}</strong>
          </div>
          <div class="confirm-row">
            <span>属性模板</span>
            <strong>
              {{ templateNames }}
              <template v-if="attrSummary.length">（{{ attrSummary.length }} 个字段）</template>
            </strong>
          </div>
          <div class="confirm-row">
            <span>将生成任务</span>
            <strong class="accent">{{ selectedCount }} 个</strong>
          </div>
        </div>

        <ul v-if="selectedCount" class="confirm-tasks">
          <li v-for="(sel, idx) in selectionsPayload" :key="idx">
            <span class="tpl-name">{{ state.taskTemplates.find((t) => t.id === sel.templateId)?.name }}</span>
            <span class="tpl-count">{{ sel.itemIds.length }} 项</span>
          </li>
        </ul>
        <p v-else class="warn-text">
          <AppIcon name="info" :size="13" />
          未选择模板任务，创建后再到活动详情里添加也可以。
        </p>
      </template>
    </div>

    <!-- ============ 详情 ============ -->
    <div v-else class="detail-body">
      <div class="tabs">
        <button :class="{ active: activeTab === 'info' }" @click="activeTab = 'info'">基本信息</button>
        <button :class="{ active: activeTab === 'tasks' }" @click="activeTab = 'tasks'">
          任务清单 {{ activityTasks.length }}
        </button>
        <button :class="{ active: activeTab === 'timeline' }" @click="activeTab = 'timeline'">时间计划</button>
        <button :class="{ active: activeTab === 'logs' }" @click="activeTab = 'logs'">活动记录</button>
      </div>

      <template v-if="activeTab === 'info'">
        <div class="info-card">
          <div class="info-row">
            <span>归属业务</span>
            <strong>{{ businessName }}</strong>
          </div>
          <div class="info-row">
            <span>活动总周期</span>
            <strong>{{ formatRange(activity?.startAt ?? null, activity?.endAt ?? null) }}</strong>
          </div>
          <div v-if="activity?.devStartAt || activity?.devEndAt" class="info-row">
            <span>开发周期</span>
            <strong>{{ formatRange(activity?.devStartAt ?? null, activity?.devEndAt ?? null) }}</strong>
          </div>
          <div v-if="activity?.testStartAt || activity?.testEndAt" class="info-row">
            <span>测试周期</span>
            <strong>{{ formatRange(activity?.testStartAt ?? null, activity?.testEndAt ?? null) }}</strong>
          </div>
          <div v-if="activity?.onlineStartAt || activity?.onlineEndAt" class="info-row">
            <span>上线周期</span>
            <strong>{{ formatRange(activity?.onlineStartAt ?? null, activity?.onlineEndAt ?? null) }}</strong>
          </div>
          <div class="info-row">
            <span>活动状态</span>
            <StatusPill :status="activity ? activityState(activity) : 'planning'" dot />
          </div>
          <div class="info-row">
            <span>属性模板</span>
            <strong>{{ templateNames }}</strong>
          </div>
        </div>

        <h4 class="block-title">活动描述</h4>
        <p class="desc-text">{{ activity?.description || '暂无描述' }}</p>

        <h4 class="block-title">自定义属性</h4>
        <div v-if="attrSummary.length" class="attr-grid">
          <div v-for="row in attrSummary" :key="row.def.id" class="attr-item">
            <span>{{ row.def.name }}</span>
            <div class="attr-value-line">
              <strong>{{ formatAttrValue(row.def, row.value) }}</strong>
              <span v-if="['text', 'textarea', 'url'].includes(row.def.type)" class="attr-actions">
                <button class="attr-action" title="复制" @click="copyAttrValue(row.value)">
                  <AppIcon name="link" :size="12" />
                </button>
                <button
                  v-if="row.def.type === 'url' && row.value"
                  class="attr-action"
                  title="打开链接"
                  @click="openAttrUrl(row.value)"
                >
                  <AppIcon name="external" :size="12" />
                </button>
              </span>
            </div>
          </div>
        </div>
        <p v-else class="muted-text">该活动未使用属性模板。</p>
      </template>

      <template v-else-if="activeTab === 'tasks'">
        <div class="task-list-head">
          <span>共 {{ activityTasks.length }} 个任务 · 完成 {{ progress.done }}</span>
          <button class="btn btn-ghost btn-sm" @click="newTask(props.id)">
            <AppIcon name="plus" :size="13" />
            添加任务
          </button>
        </div>
        <ul v-if="activityTasks.length" class="task-list">
          <li v-for="task in activityTasks" :key="task.id">
            <button class="task-row" @click="openTask(task.id)">
              <span class="task-status-dot" :class="task.status" />
              <span class="task-main">
                <strong>{{ task.name }}</strong>
                <em v-if="task.dueAt">截止 {{ formatDate(task.dueAt) }} {{ formatTime(task.dueAt) }}</em>
                <em v-else>未设置截止时间</em>
              </span>
              <StatusPill :status="task.status" />
            </button>
          </li>
        </ul>
        <EmptyState v-else compact title="这个活动还没有任务" desc="可以从任务模板批量生成，或手动添加。">
          <button class="btn btn-ghost btn-sm" @click="newTask(props.id)">添加任务</button>
        </EmptyState>
      </template>

      <template v-else-if="activeTab === 'timeline'">
        <ul class="timeline">
          <li v-for="(item, idx) in timelineItems" :key="idx" class="timeline-item" :class="item.tone">
            <span class="timeline-dot" />
            <div class="timeline-body">
              <strong>{{ item.title }}</strong>
              <em>{{ item.desc }}</em>
              <span class="timeline-time">{{ formatDateTime(item.at) }}</span>
            </div>
          </li>
        </ul>
        <EmptyState v-if="!timelineItems.length" compact title="暂无时间计划" desc="为活动或任务设置时间后会生成时间轴。" />
      </template>

      <template v-else>
        <ul v-if="activityLogs.length" class="log-list">
          <li v-for="log in activityLogs" :key="log.id" class="log-item">
            <span class="log-dot" :class="log.actionType" />
            <div class="log-body">
              <div class="log-head">
                <strong>{{ log.taskName }}</strong>
                <span>{{ formatDateTime(log.createdAt) }}</span>
              </div>
              <p>{{ log.content }}</p>
            </div>
          </li>
        </ul>
        <EmptyState v-else compact title="暂无操作记录" desc="任务状态变更、延期和备注会记录在这里。" />
      </template>
    </div>

    <!-- Footer -->
    <template #footer>
      <template v-if="view === 'create'">
        <button class="btn btn-ghost" @click="requestClose">取消</button>
        <button v-if="step > 1" class="btn btn-ghost" @click="prevStep">上一步</button>
        <button v-if="step < 4" class="btn btn-primary" @click="nextStep">下一步</button>
        <button v-else class="btn btn-primary" :disabled="submitting" @click="submitCreate">
          {{ submitting ? '创建中…' : `确认创建${selectedCount ? ` · ${selectedCount} 个任务` : ''}` }}
        </button>
      </template>

      <template v-else-if="view === 'edit'">
        <button class="btn btn-ghost" @click="requestClose">取消</button>
        <button class="btn btn-primary" :disabled="submitting" @click="submitEdit">保存修改</button>
      </template>

      <template v-else>
        <button
          v-if="activity?.status !== 'archived'"
          class="btn btn-danger-ghost"
          style="margin-right: auto"
          @click="archiveActivity"
        >
          归档活动
        </button>
        <button v-else class="btn btn-ghost" style="margin-right: auto" @click="restoreActivity">
          恢复活动
        </button>
        <button class="btn btn-ghost" @click="newTask(props.id)">添加任务</button>
        <button class="btn btn-primary" @click="startEdit">编辑活动</button>
      </template>
    </template>
  </GlassDrawer>

  <ConfirmDialog
    v-if="showDiscard"
    title="放弃未保存的修改？"
    description="关闭后本次填写的内容不会保留。"
    confirm-text="放弃修改"
    tone="danger"
    @cancel="showDiscard = false"
    @confirm="showDiscard = false; closeDrawer()"
  />
</template>

<style scoped>
.steps {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 10px 12px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.62);
  border: 1px solid rgba(255, 255, 255, 0.8);
}
.step-item {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1;
  min-width: 0;
}
.step-dot {
  width: 20px;
  height: 20px;
  flex: none;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 10.5px;
  font-weight: 700;
  color: var(--text-tertiary);
  background: rgba(40, 51, 77, 0.06);
}
.step-item.on .step-dot {
  color: #fff;
  background: linear-gradient(140deg, #6fa8ff, var(--primary));
  box-shadow: 0 4px 10px rgba(67, 139, 255, 0.3);
}
.step-item.done .step-dot {
  color: #fff;
  background: var(--success);
}
.step-label {
  font-size: 11px;
  color: var(--text-tertiary);
  white-space: nowrap;
}
.step-item.on .step-label {
  color: var(--text-primary);
  font-weight: 600;
}
.step-line {
  flex: 1;
  height: 1px;
  background: rgba(40, 51, 77, 0.1);
  margin: 0 2px;
}

.overview {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  padding: 12px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.66);
  border: 1px solid rgba(255, 255, 255, 0.8);
}
.ov-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.ov-item > span {
  font-size: 10.5px;
  color: var(--text-tertiary);
}
.ov-item strong {
  font-size: 15px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.ov-progress {
  grid-column: span 3;
}
.ov-progress .progress {
  height: 5px;
}

.form-body,
.detail-body {
  display: flex;
  flex-direction: column;
}
.section-divider {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--text-tertiary);
  margin: 4px 0 12px;
  padding-top: 12px;
  border-top: 1px dashed var(--border-line);
}
.dynamic-fields {
  padding: 12px 14px 2px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.5);
  border: 1px solid var(--border-line);
}
.chip-group {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.chip {
  padding: 6px 11px;
  border-radius: 9px;
  font-size: 12px;
  color: var(--text-secondary);
  background: rgba(255, 255, 255, 0.9);
  border: 1px solid var(--border-soft);
  transition: all 0.14s ease;
}
.chip.on {
  color: #2f74e8;
  background: var(--primary-soft);
  border-color: rgba(67, 139, 255, 0.35);
  font-weight: 600;
}
.tpl-choose {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.tpl-choose .chip em {
  font-style: normal;
  font-size: 10px;
  margin-left: 5px;
  color: var(--text-tertiary);
}

.template-summary {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 10px 12px;
  margin-bottom: 12px;
  border-radius: 12px;
  font-size: 11.5px;
  color: #7a58e0;
  background: var(--purple-soft);
}
.template-summary strong {
  font-weight: 700;
}
.template-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.group-label {
  font-size: 11px;
  font-weight: 600;
  color: var(--text-tertiary);
  margin-bottom: 6px;
  padding-left: 2px;
}
.template-block {
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.7);
  border: 1px solid rgba(255, 255, 255, 0.85);
  overflow: hidden;
  margin-bottom: 8px;
}
.template-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
}
.expand-btn {
  width: 20px;
  height: 20px;
  display: grid;
  place-items: center;
  color: var(--text-tertiary);
  border-radius: 6px;
}
.expand-btn:hover {
  background: rgba(40, 51, 77, 0.06);
}
.template-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.template-info strong {
  font-size: 12.5px;
  font-weight: 600;
}
.template-info em {
  font-style: normal;
  font-size: 10.5px;
  color: var(--text-tertiary);
}
.template-items {
  border-top: 1px solid var(--border-line);
  padding: 4px 8px 8px;
}
.template-item {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 8px;
  border-radius: 9px;
  cursor: pointer;
}
.template-item:hover {
  background: rgba(67, 139, 255, 0.05);
}
.template-item input {
  accent-color: var(--primary);
}
.item-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.item-text strong {
  font-size: 12px;
  font-weight: 500;
}
.item-text em {
  font-style: normal;
  font-size: 10.5px;
  color: var(--text-tertiary);
}
.item-time {
  font-size: 10px;
  color: var(--text-tertiary);
  white-space: nowrap;
}

.confirm-block {
  padding: 14px 16px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.72);
  border: 1px solid rgba(255, 255, 255, 0.85);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.confirm-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 12.5px;
}
.confirm-row > span {
  color: var(--text-secondary);
}
.confirm-row strong {
  font-weight: 600;
  text-align: right;
}
.accent {
  color: var(--primary);
  font-size: 15px;
}
.confirm-tasks {
  margin-top: 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.confirm-tasks li {
  display: flex;
  justify-content: space-between;
  padding: 8px 12px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.55);
  font-size: 12px;
}
.tpl-count {
  color: var(--text-secondary);
}
.warn-text {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 12px;
  font-size: 11.5px;
  color: #a5641c;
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
}
.info-row > span {
  color: var(--text-secondary);
}
.info-row strong {
  font-weight: 600;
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
  color: var(--text-primary);
  padding: 12px 14px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.6);
}
.attr-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.attr-item {
  padding: 10px 12px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.65);
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.attr-item span {
  font-size: 10.5px;
  color: var(--text-tertiary);
}
.attr-item strong {
  font-size: 12.5px;
  font-weight: 600;
  word-break: break-all;
}
.attr-value-line {
  display: flex;
  align-items: flex-start;
  gap: 6px;
}
.attr-value-line strong {
  flex: 1;
  min-width: 0;
}
.attr-actions {
  display: flex;
  gap: 4px;
  flex: none;
}
.attr-action {
  width: 20px;
  height: 20px;
  display: grid;
  place-items: center;
  border-radius: 6px;
  color: var(--primary);
  background: rgba(67, 139, 255, 0.1);
}
.attr-action:hover {
  background: rgba(67, 139, 255, 0.2);
}
.muted-text {
  font-size: 12px;
  color: var(--text-tertiary);
}

.task-list-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
  font-size: 11.5px;
  color: var(--text-secondary);
}
.task-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.task-row {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.6);
  text-align: left;
  transition: background 0.14s ease;
}
.task-row:hover {
  background: #fff;
}
.task-status-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex: none;
  background: var(--text-tertiary);
}
.task-status-dot.done {
  background: var(--success);
}
.task-status-dot.doing {
  background: var(--primary);
}
.task-status-dot.todo {
  background: var(--warning);
}
.task-status-dot.cancelled {
  background: rgba(40, 51, 77, 0.2);
}
.task-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.task-main strong {
  font-size: 12.5px;
  font-weight: 500;
}
.task-main em {
  font-style: normal;
  font-size: 10.5px;
  color: var(--text-tertiary);
}

.timeline {
  position: relative;
  padding-left: 18px;
}
.timeline::before {
  content: '';
  position: absolute;
  left: 5px;
  top: 6px;
  bottom: 6px;
  width: 1px;
  background: var(--border-line);
}
.timeline-item {
  position: relative;
  padding: 0 0 16px 4px;
}
.timeline-dot {
  position: absolute;
  left: -17px;
  top: 5px;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: #fff;
  border: 2px solid var(--primary);
}
.timeline-item.green .timeline-dot {
  border-color: var(--success);
}
.timeline-item.orange .timeline-dot {
  border-color: var(--warning);
}
.timeline-item.purple .timeline-dot {
  border-color: var(--purple);
}
.timeline-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.timeline-body strong {
  font-size: 12.5px;
  font-weight: 600;
}
.timeline-body em {
  font-style: normal;
  font-size: 11px;
  color: var(--text-secondary);
}
.timeline-time {
  font-size: 10.5px;
  color: var(--text-tertiary);
}

.log-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.log-item {
  display: flex;
  gap: 10px;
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
  gap: 8px;
}
.log-head strong {
  font-size: 12px;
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
