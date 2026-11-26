<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import GlassDrawer from '../components/GlassDrawer.vue'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import { closeDrawer } from '../composables/useNavigation'
import { saveAttributeDefinition, state } from '../store/workspace'
import type { AttributeType } from '../types'
import { toastSuccess, toastWarning } from '../composables/useToast'

const props = defineProps<{
  drawerKey: string
  id: string | null
  mode: 'create' | 'edit' | 'view'
  leaving: boolean
  isTop: boolean
}>()

const types: { value: AttributeType; label: string }[] = [
  { value: 'text', label: '单行文本' },
  { value: 'textarea', label: '多行文本' },
  { value: 'url', label: 'URL 链接' },
  { value: 'datetime', label: '日期时间' },
  { value: 'number', label: '数字' },
  { value: 'select', label: '单选' },
  { value: 'multiselect', label: '多选' },
]

const form = reactive({
  name: '',
  key: '',
  type: 'text' as AttributeType,
  scope: 'global' as 'global' | 'business',
  businessId: null as string | null,
  optionsText: '',
  required: false,
})

const errors = reactive<Record<string, string>>({})
const showDiscard = ref(false)
const initialSnapshot = ref('')

const needOptions = computed(() => form.type === 'select' || form.type === 'multiselect')

function load() {
  const def = state.attributeDefinitions.find((d) => d.id === props.id)
  if (!def) return
  form.name = def.name
  form.key = def.key
  form.type = def.type
  form.scope = def.scope
  form.businessId = def.businessId
  form.optionsText = def.options.join('\n')
  form.required = def.required
  initialSnapshot.value = JSON.stringify(form)
}

watch(
  () => props.id,
  () => {
    if (props.id) load()
    else {
      form.name = ''
      form.key = ''
      form.type = 'text'
      form.scope = 'global'
      form.businessId = null
      form.optionsText = ''
      form.required = false
      initialSnapshot.value = ''
    }
  },
  { immediate: true },
)

const dirty = computed(() => JSON.stringify(form) !== initialSnapshot.value)

function requestClose() {
  if (dirty.value) {
    showDiscard.value = true
    return
  }
  closeDrawer()
}

function slugify(text: string) {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
}

function save() {
  Object.keys(errors).forEach((k) => delete errors[k])
  if (!form.name.trim()) errors.name = '请填写字段名称'
  if (form.scope === 'business' && !form.businessId) errors.businessId = '业务专属字段必须选择业务'
  const options = form.optionsText
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)
  if (needOptions.value && options.length < 2) errors.options = '单选/多选至少需要两个选项'

  if (Object.keys(errors).length) {
    toastWarning('请检查表单', Object.values(errors)[0])
    return
  }

  saveAttributeDefinition(props.id, {
    name: form.name,
    key: form.key.trim() || slugify(form.name) || `field_${state.attributeDefinitions.length + 1}`,
    type: form.type,
    scope: form.scope,
    businessId: form.businessId,
    options,
    required: form.required,
  })
  toastSuccess('字段已保存', form.name)
  closeDrawer()
}
</script>

<template>
  <GlassDrawer
    :title="props.id ? '编辑属性字段' : '新增属性字段'"
    subtitle="字段用于活动自定义属性，可在属性模板中组合"
    icon="sliders"
    :width="460"
    :leaving="leaving"
    :is-top="isTop"
    @request-close="requestClose"
  >
    <div class="field">
      <label class="field-label">字段名称 <span class="req">*</span></label>
      <input v-model="form.name" class="input" :class="{ invalid: errors.name }" placeholder="例如：投放渠道" maxlength="20" />
      <span v-if="errors.name" class="field-error">{{ errors.name }}</span>
    </div>

    <div class="field">
      <label class="field-label">字段标识</label>
      <input v-model="form.key" class="input" placeholder="channel（留空自动生成）" />
      <span class="field-hint">用于数据结构内部标识，建议使用英文小写与下划线。</span>
    </div>

    <div class="field">
      <label class="field-label">字段类型</label>
      <select v-model="form.type" class="select">
        <option v-for="t in types" :key="t.value" :value="t.value">{{ t.label }}</option>
      </select>
    </div>

    <div v-if="needOptions" class="field">
      <label class="field-label">可选值 <span class="req">*</span></label>
      <textarea
        v-model="form.optionsText"
        class="textarea"
        :class="{ invalid: errors.options }"
        placeholder="每行一个选项，例如：&#10;站内&#10;抖音&#10;B站"
      />
      <span v-if="errors.options" class="field-error">{{ errors.options }}</span>
      <span v-else class="field-hint">每行一个选项，保存时会自动去掉空行。</span>
    </div>

    <div class="field-row">
      <div class="field">
        <label class="field-label">作用域</label>
        <select v-model="form.scope" class="select">
          <option value="global">全局字段</option>
          <option value="business">业务专属</option>
        </select>
      </div>
      <div class="field">
        <label class="field-label">是否必填</label>
        <label class="checkbox required-box">
          <input v-model="form.required" type="checkbox" />
          创建活动时必须填写
        </label>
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

    <template #footer>
      <button class="btn btn-ghost" @click="requestClose">取消</button>
      <button class="btn btn-primary" @click="save">保存字段</button>
    </template>
  </GlassDrawer>

  <ConfirmDialog
    v-if="showDiscard"
    title="放弃未保存的修改？"
    description="字段的修改不会被保留。"
    confirm-text="放弃修改"
    tone="danger"
    @cancel="showDiscard = false"
    @confirm="showDiscard = false; closeDrawer()"
  />
</template>

<style scoped>
.required-box {
  height: 42px;
  font-size: 12.5px;
  color: var(--text-secondary);
}
</style>
