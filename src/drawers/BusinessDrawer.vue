<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import GlassDrawer from '../components/GlassDrawer.vue'
import AppIcon from '../components/AppIcon.vue'
import StatusPill from '../components/StatusPill.vue'
import EmptyState from '../components/EmptyState.vue'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import { closeDrawer, editTemplate, newActivity, openActivity } from '../composables/useNavigation'
import {
  activityProgress,
  activityState,
  businessById,
  createBusiness,
  isOverdue,
  setBusinessStatus,
  state,
  updateBusiness, businessFields, businessFieldValuesOf } from '../store/workspace'
import { formatDate, formatRange } from '../utils/date'
import { toastSuccess, toastWarning } from '../composables/useToast'

const props = defineProps<{
  drawerKey: string
  id: string | null
  mode: 'create' | 'edit' | 'view'
  leaving: boolean
  isTop: boolean
}>()

const view = ref(props.mode)
const activeTab = ref<'activities' | 'templates'>('activities')
const showArchive = ref(false)
const showDiscard = ref(false)

const palette = ['#5B8DEF', '#F2A65A', '#9C7BF0', '#42C99A', '#F28DAE', '#57A9F5', '#E9B949']

const business = computed(() => businessById(props.id))
const iconBroken = ref(false)
const iconPreview = computed(() => {
  const url = form.iconUrl.trim()
  return /^(https?:)?\/\//.test(url) && !iconBroken.value ? url : ''
})

const form = reactive({
  name: '',
  color: palette[0],
  iconUrl: '',
  description: '',
  fieldValues: {} as Record<string, string | boolean>,
})
const errors = reactive<Record<string, string>>({})
const initialSnapshot = ref('')

function load() {
  const b = business.value
  if (!b) return
  form.name = b.name
  form.color = b.color
  form.iconUrl = b.iconUrl ?? ''
  form.description = b.description
  form.fieldValues = {}
  for (const [fieldId, value] of Object.entries(businessFieldValuesOf(b.id))) {
    const field = businessFields.value.find((f) => f.id === fieldId)
    if (field?.type === 'boolean') form.fieldValues[fieldId] = Boolean(value)
    else form.fieldValues[fieldId] = value === null || value === undefined ? '' : String(value)
  }
  initialSnapshot.value = JSON.stringify(form)
}

watch(
  () => props.id,
  () => {
    if (view.value !== 'create') load()
  },
  { immediate: true },
)

watch(view, (v) => {
  if (v === 'edit') load()
  setTimeout(() => (initialSnapshot.value = JSON.stringify(form)), 0)
})

const dirty = computed(() => JSON.stringify(form) !== initialSnapshot.value)

function requestClose() {
  if ((view.value === 'edit' || view.value === 'create') && dirty.value) {
    showDiscard.value = true
    return
  }
  closeDrawer()
}

function save() {
  Object.keys(errors).forEach((k) => delete errors[k])
  if (!form.name.trim()) {
    errors.name = '请填写业务名称'
    return
  }
  if (state.businesses.some((b) => b.name === form.name.trim() && b.id !== props.id)) {
    errors.name = '已存在同名业务'
    return
  }
  // 自定义字段必填校验
  const missing = businessFields.value.find(
    (f) => f.required && !String(form.fieldValues[f.id] ?? '').trim(),
  )
  if (missing) {
    toastWarning(`请填写「${missing.name}」`)
    return
  }
  if (view.value === 'create') {
    const created = createBusiness({
      name: form.name,
      color: form.color,
      iconUrl: form.iconUrl,
      description: form.description,
      fieldValues: normalizedFieldValues(),
    })
    toastSuccess('业务已创建', created.name)
    closeDrawer()
  } else if (business.value) {
    updateBusiness(business.value.id, {
      name: form.name,
      color: form.color,
      iconUrl: form.iconUrl,
      description: form.description,
      fieldValues: normalizedFieldValues(),
    })
    toastSuccess('业务已保存', form.name)
    view.value = 'view'
  }
}

/** 按字段类型把表单里的字符串转成存储值 */
function normalizedFieldValues() {
  const result: Record<string, string | number | boolean> = {}
  for (const field of businessFields.value) {
    const raw = form.fieldValues[field.id]
    if (field.type === 'boolean') {
      result[field.id] = Boolean(raw)
      continue
    }
    const text = String(raw ?? '').trim()
    if (!text) continue
    result[field.id] = field.type === 'number' ? Number(text) : text
  }
  return result
}

const customInfo = computed(() => {
  const b = business.value
  if (!b) return []
  const values = businessFieldValuesOf(b.id)
  return businessFields.value
    .map((field) => {
      const value = values[field.id]
      let text = ''
      if (field.type === 'boolean') text = value ? '是' : ''
      else text = value === null || value === undefined ? '' : String(value)
      return { name: field.name, value: text }
    })
    .filter((item) => item.value)
})

const activities = computed(() =>
  state.activities.filter((a) => a.businessId === props.id && a.status !== 'archived'),
)

const templates = computed(() =>
  state.taskTemplates.filter((t) => t.scope === 'business' && t.businessId === props.id),
)

const metrics = computed(() => {
  const ids = new Set(activities.value.map((a) => a.id))
  const tasks = state.tasks.filter((t) => ids.has(t.activityId) && !t.archivedAt)
  return {
    activities: activities.value.length,
    pending: tasks.filter((t) => t.status !== 'done' && t.status !== 'cancelled').length,
    overdue: tasks.filter((t) => isOverdue(t)).length,
    templates: templates.value.length,
  }
})

function archive() {
  if (!business.value) return
  setBusinessStatus(business.value.id, 'archived')
  showArchive.value = false
  toastSuccess('业务已归档', business.value.name)
  closeDrawer()
}

function restore() {
  if (!business.value) return
  setBusinessStatus(business.value.id, 'active')
  toastSuccess('业务已恢复')
}
</script>

<template>
  <GlassDrawer
    :title="view === 'create' ? '新增游戏业务' : form.name || '业务详情'"
    :subtitle="
      view === 'create'
        ? '业务用于归组活动，并可拥有专属模板'
        : business?.status === 'archived'
          ? '已归档业务'
          : '运营中业务'
    "
    icon="gamepad"
    :width="480"
    :tone="'purple'"
    :leaving="leaving"
    :is-top="isTop"
    @request-close="requestClose"
  >
    <template v-if="view === 'view'" #overview>
      <div class="biz-overview">
        <div class="ov-item">
          <span>关联活动</span>
          <strong>{{ metrics.activities }}</strong>
        </div>
        <div class="ov-item">
          <span>待办任务</span>
          <strong>{{ metrics.pending }}</strong>
        </div>
        <div class="ov-item">
          <span>逾期</span>
          <strong :class="{ danger: metrics.overdue }">{{ metrics.overdue }}</strong>
        </div>
        <div class="ov-item">
          <span>专属模板</span>
          <strong>{{ metrics.templates }}</strong>
        </div>
      </div>
    </template>

    <!-- 表单 -->
    <div v-if="view !== 'view'" class="form-body">
      <div class="field">
        <label class="field-label">业务名称 <span class="req">*</span></label>
        <input v-model="form.name" class="input" :class="{ invalid: errors.name }" placeholder="例如：游戏A" maxlength="20" />
        <span v-if="errors.name" class="field-error">{{ errors.name }}</span>
      </div>

      <div class="field">
        <label class="field-label">标识色</label>
        <div class="palette">
          <button
            v-for="c in palette"
            :key="c"
            class="swatch"
            :class="{ on: form.color === c }"
            :style="{ background: c }"
            :aria-label="`选择颜色 ${c}`"
            @click="form.color = c"
          >
            <AppIcon v-if="form.color === c" name="check" :size="12" :stroke="3" />
          </button>
        </div>
      </div>

      <div class="field">
        <label class="field-label">业务图标（在线图片 URL）</label>
        <div class="icon-row">
          <span class="icon-preview" :style="{ background: form.color }">
            <img v-if="iconPreview" :src="iconPreview" alt="" @error="iconBroken = true" @load="iconBroken = false" />
            <template v-else>{{ form.name.trim().slice(0, 1) || '业' }}</template>
          </span>
          <input
            v-model="form.iconUrl"
            class="input"
            placeholder="https://example.com/icon.png（留空则用首字母色块）"
            @input="iconBroken = false"
          />
        </div>
        <span v-if="iconBroken" class="field-error">图片加载失败，请检查链接是否可公网访问</span>
        <span v-else class="field-hint">支持 png / jpg / svg / webp 等在线图片；纯图标效果最好（正方形）</span>
      </div>

      <div class="field">
        <label class="field-label">业务描述</label>
        <textarea v-model="form.description" class="textarea" placeholder="产品线定位、活动节奏、负责范围" />
      </div>

      <template v-if="businessFields.length">
        <div class="section-divider">自定义信息</div>
        <div v-for="field in businessFields" :key="field.id" class="field">
          <label class="field-label">
            {{ field.name }}
            <span v-if="field.required" class="req">*</span>
          </label>

          <select
            v-if="field.type === 'select'"
            class="select"
            :value="form.fieldValues[field.id] ?? ''"
            @change="form.fieldValues[field.id] = ($event.target as HTMLSelectElement).value"
          >
            <option value="">请选择</option>
            <option v-for="option in field.options" :key="option" :value="option">{{ option }}</option>
          </select>

          <label v-else-if="field.type === 'boolean'" class="check-line">
            <input
              type="checkbox"
              :checked="Boolean(form.fieldValues[field.id])"
              @change="form.fieldValues[field.id] = ($event.target as HTMLInputElement).checked"
            />
            是
          </label>

          <input
            v-else
            v-model="form.fieldValues[field.id]"
            :type="field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : 'text'"
            class="input"
            :placeholder="field.type === 'url' ? 'https://' : field.type === 'date' ? '选择日期' : `填写${field.name}`"
          />
        </div>
      </template>
    </div>

    <!-- 详情 -->
    <div v-else class="detail-body">
      <div v-if="business" class="biz-headline">
        <span class="icon-preview" :style="{ background: business.color }">
          <img v-if="business.iconUrl" :src="business.iconUrl" alt="" />
          <template v-else>{{ business.name.slice(0, 1) }}</template>
        </span>
        <div>
          <strong>{{ business.name }}</strong>
          <span>创建于 {{ formatDate(business.createdAt) }}</span>
        </div>
      </div>

      <div v-if="customInfo.length" class="custom-info">
        <div v-for="item in customInfo" :key="item.name" class="custom-item">
          <span>{{ item.name }}</span>
          <strong>{{ item.value }}</strong>
        </div>
      </div>

      <div class="desc-block">
        <p>{{ business?.description || '暂无业务描述' }}</p>
        <div class="biz-meta">
          <span class="badge" :class="business?.status === 'active' ? 'badge-green' : 'badge-gray'">
            <i class="badge-dot" />{{ business?.status === 'active' ? '运营中' : '已归档' }}
          </span>
          <span v-if="business?.archivedAt" class="meta-text">归档于 {{ formatDate(business.archivedAt) }}</span>
        </div>
      </div>

      <button class="btn btn-ghost create-inline" @click="newActivity(props.id)">
        <AppIcon name="plus" :size="14" />
        在该业务下创建活动
      </button>

      <div class="tabs">
        <button :class="{ active: activeTab === 'activities' }" @click="activeTab = 'activities'">
          关联活动 {{ activities.length }}
        </button>
        <button :class="{ active: activeTab === 'templates' }" @click="activeTab = 'templates'">
          专属模板 {{ templates.length }}
        </button>
      </div>

      <template v-if="activeTab === 'activities'">
        <ul v-if="activities.length" class="act-list">
          <li v-for="act in activities" :key="act.id">
            <button class="act-row" @click="openActivity(act.id)">
              <span class="act-mark" :style="{ background: business?.color }" />
              <span class="act-main">
                <strong>{{ act.name }}</strong>
                <em>{{ formatRange(act.startAt, act.endAt) }}</em>
              </span>
              <span class="act-progress">
                <span class="progress"><span :style="{ width: activityProgress(act.id).percent + '%' }" /></span>
                <em>{{ activityProgress(act.id).percent }}%</em>
              </span>
              <StatusPill :status="activityState(act)" />
            </button>
          </li>
        </ul>
        <EmptyState v-else compact title="该业务还没有活动" desc="创建活动时可以同时从模板生成任务。">
          <button class="btn btn-ghost btn-sm" @click="newActivity(props.id)">创建活动</button>
        </EmptyState>
      </template>

      <template v-else>
        <ul v-if="templates.length" class="tpl-list">
          <li v-for="tpl in templates" :key="tpl.id" class="tpl-row">
            <div class="tpl-main">
              <strong>{{ tpl.name }}</strong>
              <em>{{ tpl.items.length }} 个任务项 · {{ tpl.status === 'active' ? '启用中' : '已停用' }}</em>
            </div>
            <button class="link-btn" @click="editTemplate(tpl.id)">编辑</button>
          </li>
        </ul>
        <EmptyState v-else compact title="暂无业务专属模板" desc="业务专属模板只在创建该业务的活动时出现。">
          <button class="btn btn-ghost btn-sm" @click="editTemplate(null)">新建任务模板</button>
        </EmptyState>
      </template>
    </div>

    <template #footer>
      <template v-if="view === 'create'">
        <button class="btn btn-ghost" @click="requestClose">取消</button>
        <button class="btn btn-primary" @click="save">创建业务</button>
      </template>
      <template v-else-if="view === 'edit'">
        <button class="btn btn-ghost" @click="requestClose">取消</button>
        <button class="btn btn-primary" @click="save">保存修改</button>
      </template>
      <template v-else>
        <button
          v-if="business?.status === 'active'"
          class="btn btn-danger-ghost"
          style="margin-right: auto"
          @click="showArchive = true"
        >
          归档业务
        </button>
        <button v-else class="btn btn-ghost" style="margin-right: auto" @click="restore">恢复业务</button>
        <button class="btn btn-ghost" @click="newActivity(props.id)">创建活动</button>
        <button class="btn btn-primary" @click="view = 'edit'">编辑业务</button>
      </template>
    </template>
  </GlassDrawer>

  <ConfirmDialog
    v-if="showArchive"
    title="归档该业务？"
    description="归档后业务不再出现在运营列表，关联活动与任务数据保留，但不再计入首页统计。"
    confirm-text="确认归档"
    tone="danger"
    icon="archive"
    @cancel="showArchive = false"
    @confirm="archive"
  />

  <ConfirmDialog
    v-if="showDiscard"
    title="放弃未保存的修改？"
    description="关闭后本次填写内容不会保留。"
    confirm-text="放弃修改"
    tone="danger"
    @cancel="showDiscard = false"
    @confirm="showDiscard = false; closeDrawer()"
  />
</template>

<style scoped>
.biz-overview {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
  padding: 12px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.66);
  border: 1px solid rgba(255, 255, 255, 0.8);
}
.ov-item {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.ov-item span {
  font-size: 10.5px;
  color: var(--text-tertiary);
}
.ov-item strong {
  font-size: 17px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.ov-item strong.danger {
  color: var(--danger);
}

.form-body {
  display: flex;
  flex-direction: column;
}
.biz-headline {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
}
.biz-headline strong {
  display: block;
  font-size: 14px;
  font-weight: 700;
}
.biz-headline span {
  font-size: 11px;
  color: var(--text-tertiary);
}
.detail-body {
  display: flex;
  flex-direction: column;
}
.section-divider {
  margin: 6px 0 2px;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--text-tertiary);
}
.check-line {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 38px;
  font-size: 13px;
  color: var(--text-secondary);
}
.custom-info {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-bottom: 12px;
}
.custom-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 12px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.6);
}
.custom-item span {
  font-size: 11px;
  color: var(--text-tertiary);
}
.custom-item strong {
  font-size: 13px;
  font-weight: 600;
  word-break: break-all;
}
.icon-row {
  display: flex;
  align-items: center;
  gap: 10px;
}
.icon-preview {
  width: 38px;
  height: 38px;
  flex: none;
  border-radius: 12px;
  display: grid;
  place-items: center;
  overflow: hidden;
  color: #fff;
  font-size: 15px;
  font-weight: 700;
  box-shadow: var(--shadow-1);
}
.icon-preview img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.field-hint {
  font-size: 11px;
  color: var(--text-tertiary);
  line-height: 1.5;
}
.palette {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.swatch {
  width: 30px;
  height: 30px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  color: #fff;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.4);
  transition: transform 0.14s ease, box-shadow 0.14s ease;
}
.swatch:hover {
  transform: translateY(-1px);
}
.swatch.on {
  box-shadow: 0 0 0 2px #fff, 0 0 0 4px rgba(67, 139, 255, 0.35);
}

.desc-block {
  padding: 14px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.7);
  border: 1px solid rgba(255, 255, 255, 0.85);
}
.desc-block p {
  font-size: 12.5px;
  line-height: 1.75;
  color: var(--text-primary);
}
.biz-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
}
.meta-text {
  font-size: 10.5px;
  color: var(--text-tertiary);
}
.create-inline {
  margin-top: 12px;
  width: 100%;
  border-style: dashed;
}
.act-list,
.tpl-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.act-row {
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
.act-row:hover {
  background: #fff;
}
.act-mark {
  width: 3px;
  height: 26px;
  border-radius: 2px;
  flex: none;
}
.act-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.act-main strong {
  font-size: 12.5px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.act-main em {
  font-style: normal;
  font-size: 10.5px;
  color: var(--text-tertiary);
}
.act-progress {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 82px;
  flex: none;
}
.act-progress .progress {
  flex: 1;
  height: 4px;
}
.act-progress em {
  font-style: normal;
  font-size: 10px;
  color: var(--text-secondary);
}
.tpl-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.6);
}
.tpl-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.tpl-main strong {
  font-size: 12.5px;
  font-weight: 600;
}
.tpl-main em {
  font-style: normal;
  font-size: 10.5px;
  color: var(--text-tertiary);
}
.link-btn {
  font-size: 12px;
  color: var(--primary);
}
.link-btn:hover {
  text-decoration: underline;
}
</style>
