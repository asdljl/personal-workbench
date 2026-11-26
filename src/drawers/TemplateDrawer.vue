<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import GlassDrawer from '../components/GlassDrawer.vue'
import AppIcon from '../components/AppIcon.vue'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import { closeDrawer } from '../composables/useNavigation'
import { saveTaskTemplate, state } from '../store/workspace'
import { toastSuccess, toastWarning } from '../composables/useToast'

const props = defineProps<{
  drawerKey: string
  id: string | null
  mode: 'create' | 'edit' | 'view'
  leaving: boolean
  isTop: boolean
}>()

interface ItemDraft {
  id: string
  name: string
  description: string
  startOffsetDays: number | null
  startTime: string
  dueOffsetDays: number | null
  dueTime: string
}

const form = reactive({
  name: '',
  scope: 'global' as 'global' | 'business',
  businessId: null as string | null,
  description: '',
  status: 'active' as 'active' | 'disabled',
})
const items = ref<ItemDraft[]>([])
const errors = reactive<Record<string, string>>({})
const showDiscard = ref(false)
const initialSnapshot = ref('')

const uid = () => `tti_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`

function newItem(): ItemDraft {
  return {
    id: uid(),
    name: '',
    description: '',
    startOffsetDays: null,
    startTime: '10:00',
    dueOffsetDays: 0,
    dueTime: '18:00',
  }
}

function load() {
  const tpl = state.taskTemplates.find((t) => t.id === props.id)
  if (!tpl) return
  form.name = tpl.name
  form.scope = tpl.scope
  form.businessId = tpl.businessId
  form.description = tpl.description
  form.status = tpl.status
  items.value = tpl.items.map((i) => ({
    id: i.id,
    name: i.name,
    description: i.description,
    startOffsetDays: i.startOffsetDays,
    startTime: i.startTime ?? '',
    dueOffsetDays: i.dueOffsetDays,
    dueTime: i.dueTime ?? '',
  }))
  initialSnapshot.value = JSON.stringify({ form, items: items.value })
}

watch(
  () => props.id,
  () => {
    if (props.id) load()
    else {
      form.name = ''
      form.description = ''
      items.value = [newItem()]
      initialSnapshot.value = ''
    }
  },
  { immediate: true },
)

const dirty = computed(() => JSON.stringify({ form, items: items.value }) !== initialSnapshot.value)

function requestClose() {
  if (dirty.value) {
    showDiscard.value = true
    return
  }
  closeDrawer()
}

function addItem() {
  items.value.push(newItem())
}

function removeItem(id: string) {
  items.value = items.value.filter((i) => i.id !== id)
}

function move(index: number, dir: -1 | 1) {
  const target = index + dir
  if (target < 0 || target >= items.value.length) return
  const list = [...items.value]
  const [item] = list.splice(index, 1)
  list.splice(target, 0, item)
  items.value = list
}

function save() {
  Object.keys(errors).forEach((k) => delete errors[k])
  if (!form.name.trim()) errors.name = '请填写模板名称'
  if (form.scope === 'business' && !form.businessId) errors.businessId = '业务专属模板必须选择业务'
  if (!items.value.length) errors.items = '至少添加一个任务项'
  if (items.value.some((i) => !i.name.trim())) errors.items = '任务项名称不能为空'
  if (Object.keys(errors).length) {
    toastWarning('请检查表单', Object.values(errors)[0])
    return
  }

  saveTaskTemplate(props.id, {
    name: form.name,
    scope: form.scope,
    businessId: form.businessId,
    description: form.description,
    status: form.status,
    items: items.value.map((i, index) => ({
      id: i.id,
      name: i.name.trim(),
      description: i.description,
      startOffsetDays: i.startOffsetDays,
      startTime: i.startTime || null,
      dueOffsetDays: i.dueOffsetDays,
      dueTime: i.dueTime || null,
      sortOrder: index + 1,
    })),
  })
  toastSuccess('模板已保存', form.name)
  closeDrawer()
}
</script>

<template>
  <GlassDrawer
    :title="props.id ? '编辑任务模板' : '新建任务模板'"
    subtitle="模板只用于生成新任务，修改不会影响已生成的活动任务"
    icon="folder"
    :width="520"
    tone="purple"
    :leaving="leaving"
    :is-top="isTop"
    @request-close="requestClose"
  >
    <div class="field-row">
      <div class="field">
        <label class="field-label">模板名称 <span class="req">*</span></label>
        <input v-model="form.name" class="input" :class="{ invalid: errors.name }" placeholder="例如：活动上线标准流程" />
        <span v-if="errors.name" class="field-error">{{ errors.name }}</span>
      </div>
      <div class="field">
        <label class="field-label">作用域</label>
        <select v-model="form.scope" class="select">
          <option value="global">全局模板</option>
          <option value="business">业务专属</option>
        </select>
      </div>
    </div>

    <div v-if="form.scope === 'business'" class="field">
      <label class="field-label">所属业务 <span class="req">*</span></label>
      <select v-model="form.businessId" class="select" :class="{ invalid: errors.businessId }">
        <option :value="null">请选择业务</option>
        <option v-for="b in state.businesses.filter((x) => x.status === 'active')" :key="b.id" :value="b.id">
          {{ b.name }}
        </option>
      </select>
      <span v-if="errors.businessId" class="field-error">{{ errors.businessId }}</span>
    </div>

    <div class="field-row">
      <div class="field">
        <label class="field-label">模板说明</label>
        <input v-model="form.description" class="input" placeholder="模板用途" />
      </div>
      <div class="field">
        <label class="field-label">状态</label>
        <select v-model="form.status" class="select">
          <option value="active">启用</option>
          <option value="disabled">停用</option>
        </select>
      </div>
    </div>

    <div class="items-head">
      <div>
        <h4>任务项 <span class="count">{{ items.length }}</span></h4>
        <p>时间按「相对活动开始日期的天数」计算，例如 D0 表示活动开始当天。</p>
      </div>
      <button class="btn btn-ghost btn-sm" @click="addItem">
        <AppIcon name="plus" :size="13" />
        添加任务项
      </button>
    </div>

    <span v-if="errors.items" class="field-error block">{{ errors.items }}</span>

    <div class="item-editor">
      <div v-for="(item, index) in items" :key="item.id" class="item-card">
        <div class="item-top">
          <span class="item-index">{{ index + 1 }}</span>
          <input v-model="item.name" class="input input-sm" placeholder="任务名称，例如：完成开发" />
          <div class="item-tools">
            <button class="mini-btn" aria-label="上移" :disabled="index === 0" @click="move(index, -1)">
              <AppIcon name="chevronLeft" :size="12" class="rot-up" />
            </button>
            <button
              class="mini-btn"
              aria-label="下移"
              :disabled="index === items.length - 1"
              @click="move(index, 1)"
            >
              <AppIcon name="chevronRight" :size="12" class="rot-down" />
            </button>
            <button class="mini-btn danger" aria-label="删除任务项" @click="removeItem(item.id)">
              <AppIcon name="close" :size="12" />
            </button>
          </div>
        </div>

        <input v-model="item.description" class="input input-sm" placeholder="任务说明（可选）" />

        <div class="time-grid">
          <label class="time-cell">
            <span>开始</span>
            <div class="inline-pair">
              <input v-model.number="item.startOffsetDays" type="number" class="input input-xs" placeholder="-" />
              <em>天</em>
              <input v-model="item.startTime" type="time" class="input input-xs" />
            </div>
          </label>
          <label class="time-cell">
            <span>截止</span>
            <div class="inline-pair">
              <input v-model.number="item.dueOffsetDays" type="number" class="input input-xs" placeholder="-" />
              <em>天</em>
              <input v-model="item.dueTime" type="time" class="input input-xs" />
            </div>
          </label>
        </div>
      </div>

      <button class="add-item" @click="addItem">
        <AppIcon name="plus" :size="14" />
        添加一个任务项
      </button>
    </div>

    <p class="tip">
      <AppIcon name="info" :size="13" />
      创建活动时勾选的任务会按这里的时间规则，基于活动开始时间生成独立的开始/截止时间。
    </p>

    <template #footer>
      <button class="btn btn-ghost" @click="requestClose">取消</button>
      <button class="btn btn-primary" @click="save">保存模板</button>
    </template>
  </GlassDrawer>

  <ConfirmDialog
    v-if="showDiscard"
    title="放弃未保存的修改？"
    description="模板的修改不会被保留。"
    confirm-text="放弃修改"
    tone="danger"
    @cancel="showDiscard = false"
    @confirm="showDiscard = false; closeDrawer()"
  />
</template>

<style scoped>
.items-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin: 20px 0 10px;
  padding-top: 14px;
  border-top: 1px dashed var(--border-line);
}
.items-head h4 {
  font-size: 13.5px;
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 6px;
}
.items-head .count {
  font-size: 10.5px;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--primary-soft);
  color: #2f74e8;
}
.items-head p {
  font-size: 11px;
  color: var(--text-tertiary);
  margin-top: 3px;
}
.field-error.block {
  display: block;
  margin-bottom: 8px;
}
.item-editor {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.item-card {
  padding: 10px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.7);
  border: 1px solid rgba(255, 255, 255, 0.85);
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.item-top {
  display: flex;
  align-items: center;
  gap: 7px;
}
.item-index {
  width: 20px;
  height: 20px;
  flex: none;
  border-radius: 7px;
  display: grid;
  place-items: center;
  font-size: 10.5px;
  font-weight: 700;
  color: var(--text-secondary);
  background: rgba(40, 51, 77, 0.06);
}
.input-sm {
  height: 36px;
  min-height: 36px;
  font-size: 12.5px;
}
.input-xs {
  height: 30px;
  min-height: 30px;
  font-size: 11.5px;
  padding: 4px 7px;
  width: 44px;
  border-radius: 9px;
  text-align: center;
}
.inline-pair input[type='time'] {
  width: 84px;
  padding: 2px 2px 2px 6px;
  text-align: left;
}
.item-tools {
  display: flex;
  gap: 2px;
  flex: none;
}
.mini-btn {
  width: 24px;
  height: 24px;
  border-radius: 7px;
  display: grid;
  place-items: center;
  color: var(--text-tertiary);
}
.mini-btn:hover:not(:disabled) {
  background: rgba(40, 51, 77, 0.06);
  color: var(--text-primary);
}
.mini-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}
.mini-btn.danger:hover {
  background: var(--danger-soft);
  color: var(--danger);
}
.rot-up {
  transform: rotate(90deg);
}
.rot-down {
  transform: rotate(90deg);
}
.time-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.time-cell {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.time-cell > span {
  font-size: 10.5px;
  color: var(--text-tertiary);
}
.inline-pair {
  display: flex;
  align-items: center;
  gap: 4px;
}
.inline-pair em {
  font-style: normal;
  font-size: 10.5px;
  color: var(--text-tertiary);
}
.add-item {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 38px;
  border-radius: 12px;
  border: 1px dashed rgba(67, 139, 255, 0.35);
  color: var(--primary);
  font-size: 12px;
  background: rgba(67, 139, 255, 0.04);
}
.add-item:hover {
  background: var(--primary-soft);
}
.tip {
  display: flex;
  gap: 5px;
  margin-top: 14px;
  font-size: 11px;
  color: var(--text-tertiary);
  line-height: 1.6;
}
.tip svg {
  flex: none;
  margin-top: 2px;
}
</style>
