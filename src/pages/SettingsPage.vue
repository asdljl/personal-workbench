<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import AppIcon from '../components/AppIcon.vue'
import EmptyState from '../components/EmptyState.vue'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import { editDefinition, editTemplate, goActivities, newActivity } from '../composables/useNavigation'
import {
  activityStatuses,
  businessFields,
  createActivityStatus,
  createBusinessField,
  deleteActivityStatus,
  deleteAttributeDefinition,
  deleteAttributeTemplate,
  deleteBusinessField,
  deleteTaskTemplate,
  saveAttributeTemplate,
  setPreferences,
  state,
  updateActivityStatus,
  updateBusinessField,
  replaceDatabase,
} from '../store/workspace'
import { exportDatabase, flushDatabase, importDatabase, resetDatabase, storageInfo } from '../data/db'
import { isTauriRuntime } from '../data/sqlite'
import { closeBehavior, setCloseBehavior } from '../composables/useWindowBehavior'
import { buildTestPayload, postWebhook } from '../data/webhook'
import {
  disable as disableAutostart,
  enable as enableAutostart,
  isEnabled as isAutostartEnabled,
} from '@tauri-apps/plugin-autostart'
import { notificationChannel, notificationPermission, refreshPermission, requestPermission } from '../composables/useNotifications'
import { checkForUpdate, downloadAndInstall, updateState } from '../composables/useUpdater'
import {
  formatShortcut,
  keyFromEvent,
  quickAddShortcut,
  saveQuickAddShortcut,
} from '../composables/useQuickAddShortcut'
import { toastError, toastSuccess, toastWarning } from '../composables/useToast'
import type { ActivityStatusDef, AttributeTemplate, BusinessField, BusinessFieldType, StatusTone, TaskTemplate } from '../types'

type TabKey =
  | 'definitions'
  | 'businessFields'
  | 'attributeTemplates'
  | 'taskTemplates'
  | 'activityStatuses'
  | 'notifications'
  | 'updates'
  | 'data'

const tab = ref<TabKey>('definitions')
const tabs: { key: TabKey; label: string; icon: string }[] = [
  { key: 'definitions', label: '属性定义', icon: 'sliders' },
  { key: 'businessFields', label: '业务字段', icon: 'gamepad' },
  { key: 'activityStatuses', label: '活动状态', icon: 'flag' },
  { key: 'attributeTemplates', label: '属性模板', icon: 'layers' },
  { key: 'taskTemplates', label: '任务模板', icon: 'folder' },
  { key: 'notifications', label: '提醒与通知', icon: 'bell' },
  { key: 'updates', label: '版本与更新', icon: 'refresh' },
  { key: 'data', label: '数据管理', icon: 'download' },
]

const typeLabel: Record<string, string> = {
  text: '单行文本',
  textarea: '多行文本',
  url: 'URL',
  datetime: '日期时间',
  number: '数字',
  select: '单选',
  multiselect: '多选',
}

const confirmDelete = ref<{ kind: 'definition' | 'attributeTemplate' | 'taskTemplate'; id: string; name: string } | null>(null)

const definitions = computed(() => [...state.attributeDefinitions].sort((a, b) => a.sortOrder - b.sortOrder))
const attributeTemplates = computed(() => state.attributeTemplates)
const taskTemplates = computed(() => state.taskTemplates)

/* ---- 属性模板内联编辑 ---- */
const templateEditor = ref<{
  id: string | null
  name: string
  scope: 'global' | 'business'
  businessId: string | null
  description: string
  definitionIds: string[]
} | null>(null)

function openTemplateEditor(tpl?: AttributeTemplate) {
  templateEditor.value = tpl
    ? { ...tpl, definitionIds: [...tpl.definitionIds] }
    : { id: null, name: '', scope: 'global', businessId: null, description: '', definitionIds: [] }
}

function toggleDefinition(id: string) {
  const editor = templateEditor.value
  if (!editor) return
  editor.definitionIds = editor.definitionIds.includes(id)
    ? editor.definitionIds.filter((x) => x !== id)
    : [...editor.definitionIds, id]
}

function saveTemplate() {
  const editor = templateEditor.value
  if (!editor) return
  if (!editor.name.trim()) {
    toastWarning('请填写模板名称')
    return
  }
  if (editor.scope === 'business' && !editor.businessId) {
    toastWarning('业务专属模板必须选择所属业务')
    return
  }
  if (!editor.definitionIds.length) {
    toastWarning('至少选择一个属性字段')
    return
  }
  saveAttributeTemplate(editor.id, {
    name: editor.name,
    description: editor.description,
    scope: editor.scope,
    businessId: editor.businessId,
    definitionIds: editor.definitionIds,
  })
  toastSuccess('属性模板已保存', editor.name)
  templateEditor.value = null
}

/* ---- 删除 ---- */
function doDelete() {
  if (!confirmDelete.value) return
  const target = confirmDelete.value
  if (target.kind === 'definition') deleteAttributeDefinition(target.id)
  if (target.kind === 'attributeTemplate') deleteAttributeTemplate(target.id)
  if (target.kind === 'taskTemplate') deleteTaskTemplate(target.id)
  toastSuccess('已删除', target.name)
  confirmDelete.value = null
}

/* ---- 通知 ---- */
const permissionLabel = computed(() => {
  switch (notificationPermission.value) {
    case 'granted':
      return { text: '已授权', tone: 'badge-green' }
    case 'denied':
      return { text: '已被拒绝', tone: 'badge-red' }
    case 'unsupported':
      return { text: '当前环境不支持', tone: 'badge-gray' }
    default:
      return { text: '未授权', tone: 'badge-orange' }
  }
})

async function askPermission() {
  const result = await requestPermission()
  if (result === 'granted') toastSuccess('桌面通知已开启')
  else if (result === 'denied') toastWarning('通知权限被拒绝', '可在系统设置中重新允许')
  else toastWarning('当前环境无法申请通知权限')
}

/* ---- 业务字段 ---- */
const FIELD_TYPE_LABEL: Record<BusinessFieldType, string> = {
  text: '文本',
  number: '数字',
  url: '链接',
  date: '日期',
  select: '单选',
  boolean: '开关',
}
const fieldTypeOptions = (Object.keys(FIELD_TYPE_LABEL) as BusinessFieldType[]).map((value) => ({
  value,
  label: FIELD_TYPE_LABEL[value],
}))

const fieldEditor = ref<{
  id: string | null
  name: string
  key: string
  type: BusinessFieldType
  optionsText: string
  required: boolean
} | null>(null)
const fieldPendingDelete = ref<BusinessField | null>(null)

function startFieldCreate() {
  fieldEditor.value = { id: null, name: '', key: '', type: 'text', optionsText: '', required: false }
}
function startFieldEdit(field: BusinessField) {
  fieldEditor.value = {
    id: field.id,
    name: field.name,
    key: field.key,
    type: field.type,
    optionsText: field.options.join(', '),
    required: field.required,
  }
}
function saveField() {
  const editor = fieldEditor.value
  if (!editor) return
  if (!editor.name.trim()) {
    toastWarning('请填写字段名称')
    return
  }
  const input = {
    name: editor.name,
    key: editor.key,
    type: editor.type,
    options: editor.optionsText
      .split(/[,，]/)
      .map((item) => item.trim())
      .filter(Boolean),
    required: editor.required,
  }
  if (editor.id) updateBusinessField(editor.id, input)
  else createBusinessField(input)
  fieldEditor.value = null
  toastSuccess('业务字段已保存')
}
function confirmRemoveField() {
  if (fieldPendingDelete.value) deleteBusinessField(fieldPendingDelete.value.id)
  fieldPendingDelete.value = null
  toastSuccess('业务字段已删除')
}

/* ---- 活动状态 ---- */
const TONE_LABEL: Record<StatusTone, string> = {
  blue: '蓝',
  green: '绿',
  gray: '灰',
  red: '红',
  orange: '橙',
  purple: '紫',
}
const toneOptions = (Object.keys(TONE_LABEL) as StatusTone[]).map((value) => ({
  value,
  label: TONE_LABEL[value],
}))
const statusEditing = ref<ActivityStatusDef | null>(null)
const statusDraft = reactive({ label: '', tone: 'blue' as StatusTone })

function startStatusEdit(status: ActivityStatusDef) {
  statusEditing.value = status
  statusDraft.label = status.label
  statusDraft.tone = status.tone
}
function saveStatusEdit() {
  if (!statusEditing.value) return
  if (!statusDraft.label.trim()) {
    toastWarning('请填写状态名称')
    return
  }
  updateActivityStatus(statusEditing.value.id, { label: statusDraft.label.trim(), tone: statusDraft.tone })
  statusEditing.value = null
  toastSuccess('活动状态已保存')
}
function addStatus() {
  startStatusEdit(createActivityStatus({ key: '', label: '新状态', tone: 'orange' }))
}
function statusUsedCount(key: string) {
  return state.activities.filter((a) => a.status === key).length
}
function removeStatus(status: ActivityStatusDef) {
  const result = deleteActivityStatus(status.id)
  if (result.ok) toastSuccess('活动状态已删除')
  else toastWarning(result.reason || '无法删除')
}

/* ---- 快捷键 ---- */
const capturing = ref(false)

function onKeyDown(e: KeyboardEvent) {
  if (!capturing.value) return
  e.preventDefault()
  e.stopPropagation()
  if (e.key === 'Escape') {
    capturing.value = false
    return
  }
  const main = keyFromEvent(e)
  if (!main) return
  const mods = { ctrl: e.ctrlKey, alt: e.altKey, shift: e.shiftKey }
  if (!mods.ctrl && !mods.alt && !mods.shift) {
    toastWarning('请至少按住 Ctrl / Alt / Shift 之一')
    return
  }
  const combo = formatShortcut(mods, main)
  capturing.value = false
  saveQuickAddShortcut(combo)
    .then(() => toastSuccess('快捷键已更新', combo))
    .catch((err) => toastError('设置失败', String(err)))
}

onMounted(() => {
  window.addEventListener('keydown', onKeyDown, true)
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKeyDown, true))

/* ---- Webhook ---- */
const webhookDraft = ref(state.preferences.webhookUrl)
const webhookTesting = ref(false)

async function toggleWebhook(next: boolean) {
  if (next && !webhookDraft.value.trim()) {
    toastWarning('请先填写 Webhook 地址')
    return
  }
  setPreferences({ webhookEnabled: next, webhookUrl: webhookDraft.value.trim() })
  toastSuccess(next ? '已开启 Webhook 推送' : '已关闭 Webhook 推送')
}

function saveWebhookUrl() {
  const url = webhookDraft.value.trim()
  if (url !== state.preferences.webhookUrl) setPreferences({ webhookUrl: url })
}

async function testWebhook() {
  const url = webhookDraft.value.trim()
  if (!url) {
    toastWarning('请先填写 Webhook 地址')
    return
  }
  webhookTesting.value = true
  try {
    await postWebhook(url, buildTestPayload())
    saveWebhookUrl()
    toastSuccess('测试消息已发送', '对方返回 2xx 才算成功')
  } catch (err) {
    toastError('发送失败', err instanceof Error ? err.message : '未知错误')
  } finally {
    webhookTesting.value = false
  }
}

/* ---- 启动与关闭 ---- */
const desktopRuntime = isTauriRuntime()
const autostartEnabled = ref(false)
const autostartBusy = ref(false)

onMounted(async () => {
  if (!desktopRuntime) return
  try {
    autostartEnabled.value = await isAutostartEnabled()
  } catch (err) {
    console.warn('[autostart] 读取状态失败', err)
  }
})

async function toggleAutostart(next: boolean) {
  if (!desktopRuntime) {
    toastWarning('仅桌面端支持开机自启')
    return
  }
  autostartBusy.value = true
  try {
    if (next) await enableAutostart()
    else await disableAutostart()
    autostartEnabled.value = await isAutostartEnabled()
    toastSuccess(next ? '已开启开机自启' : '已关闭开机自启', next ? '登录后将静默驻留托盘' : '')
  } catch (err) {
    autostartEnabled.value = await isAutostartEnabled().catch(() => autostartEnabled.value)
    toastError('设置失败', err instanceof Error ? err.message : String(err))
  } finally {
    autostartBusy.value = false
  }
}

function changeCloseBehavior(mode: string) {
  setCloseBehavior(mode === 'tray' || mode === 'quit' ? mode : 'ask')
  toastSuccess('已更新关闭行为', CLOSE_BEHAVIOR_LABEL[closeBehavior.value])
}

const CLOSE_BEHAVIOR_LABEL: Record<string, string> = {
  ask: '每次询问',
  tray: '最小化到托盘',
  quit: '直接退出',
}

/* ---- 更新 ---- */
const updateBusy = computed(
  () => updateState.phase === 'checking' || updateState.phase === 'downloading',
)

const updateTitle = computed(() => {
  switch (updateState.phase) {
    case 'checking':
      return '正在检查更新…'
    case 'available':
      return `发现新版本 v${updateState.latestVersion}`
    case 'uptodate':
      return '已是最新版本'
    case 'downloading':
      return `正在下载 v${updateState.latestVersion} · ${updateState.progress}%`
    case 'ready':
      return '安装完成，正在重启…'
    case 'error':
      return '检查更新失败'
    case 'unsupported':
      return '当前环境不支持自动更新'
    default:
      return '自动更新'
  }
})

const updateDesc = computed(() => {
  switch (updateState.phase) {
    case 'available':
      return '更新包会校验签名后再安装，安装完成后应用自动重启。'
    case 'uptodate':
      return updateState.checkedAt
        ? `上次检查：${new Date(updateState.checkedAt).toLocaleString('zh-CN', { hour12: false })}`
        : '当前版本没有可用更新。'
    case 'downloading':
      return updateState.total
        ? `${(updateState.downloaded / 1024 / 1024).toFixed(1)} MB / ${(updateState.total / 1024 / 1024).toFixed(1)} MB`
        : '正在接收更新包…'
    case 'error':
      return updateState.error || '请检查网络或发布地址后重试。'
    case 'unsupported':
      return '自动更新只在安装后的桌面应用中生效，浏览器预览无法检查版本。'
    default:
      return '从发布地址获取最新安装包；未签名的更新包会被拒绝安装。'
  }
})

const updateTone = computed(() => {
  if (updateState.phase === 'available') return 'green'
  if (updateState.phase === 'error') return 'red'
  if (updateState.phase === 'unsupported') return 'gray'
  if (updateState.phase === 'downloading' || updateState.phase === 'checking') return 'blue'
  return 'gray'
})

/* ---- 数据 ---- */
const fileInput = ref<HTMLInputElement | null>(null)
const showReset = ref(false)
const showQuit = ref(false)

async function quitApp() {
  if (!isTauriRuntime()) {
    toastWarning('浏览器预览无法退出桌面应用')
    return
  }
  try {
    await flushDatabase()
    const { exit } = await import('@tauri-apps/plugin-process')
    await exit(0)
  } catch (err) {
    toastError('退出失败', err instanceof Error ? err.message : '未知错误')
  }
}

function doExport() {
  exportDatabase(state)
  toastSuccess('已导出备份', 'JSON 文件已开始下载')
}

function pickImport() {
  fileInput.value?.click()
}

async function onFile(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file) return
  try {
    const text = await file.text()
    const next = await importDatabase(text)
    replaceDatabase(next)
    toastSuccess('数据已导入', '页面将刷新以载入新数据')
    setTimeout(() => window.location.reload(), 600)
  } catch (err) {
    toastError('导入失败', err instanceof Error ? err.message : '文件无法解析')
  } finally {
    if (fileInput.value) fileInput.value.value = ''
  }
}

async function doReset() {
  try {
    await flushDatabase()
    const next = await resetDatabase()
    replaceDatabase(next)
    showReset.value = false
    toastSuccess('已载入示例数据', '可以到首页看看效果，或在数据管理里清空')
    setTimeout(() => window.location.reload(), 400)
  } catch (err) {
    showReset.value = false
    toastError('载入失败', err instanceof Error ? err.message : '未知错误')
  }
}

function templateItems(tpl: TaskTemplate) {
  return tpl.items.slice(0, 3)
}

function scopeLabel(tpl: { scope: string; businessId: string | null }) {
  if (tpl.scope === 'global') return '全局'
  const b = state.businesses.find((x) => x.id === tpl.businessId)
  return b ? `${b.name} 专属` : '业务专属'
}
</script>

<template>
  <div class="settings-page">
    <div class="page-head">
      <div>
        <h1 class="page-title">配置中心</h1>
        <p class="page-desc">属性字段、模板与提醒偏好 · 修改模板不会影响已生成的活动任务</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-ghost" @click="goActivities()">返回活动列表</button>
      </div>
    </div>

    <div class="settings-layout">
      <aside class="glass settings-nav">
        <button
          v-for="item in tabs"
          :key="item.key"
          class="nav-row"
          :class="{ active: tab === item.key }"
          @click="tab = item.key"
        >
          <AppIcon :name="item.icon" :size="17" />
          <span>{{ item.label }}</span>
        </button>
        <div class="nav-note">
          <AppIcon name="info" :size="13" />
          模板只用于生成新任务；删除模板不会改变历史任务。
        </div>
      </aside>

      <div class="settings-content">
        <!-- 属性定义 -->
        <section v-if="tab === 'definitions'" class="glass panel">
          <div class="panel-head">
            <div>
              <h2>自定义属性定义</h2>
              <p>活动可以通过属性模板引用这些字段，支持文本、数字、日期、单选与多选。</p>
            </div>
            <button class="btn btn-primary btn-sm" @click="editDefinition(null)">
              <AppIcon name="plus" :size="14" />
              新增字段
            </button>
          </div>

          <div v-if="definitions.length" class="table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th>字段名称</th>
                  <th>标识</th>
                  <th>类型</th>
                  <th>作用域</th>
                  <th>必填</th>
                  <th style="width: 122px">操作</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="def in definitions" :key="def.id">
                  <td><strong class="def-name">{{ def.name }}</strong></td>
                  <td><code class="code">{{ def.key }}</code></td>
                  <td><span class="badge badge-blue">{{ typeLabel[def.type] }}</span></td>
                  <td>
                    <span v-if="def.scope === 'global'" class="badge badge-gray">全局</span>
                    <span v-else class="badge badge-purple">
                      {{ state.businesses.find((b) => b.id === def.businessId)?.name ?? '业务' }} 专属
                    </span>
                  </td>
                  <td>
                    <span v-if="def.required" class="badge badge-orange">必填</span>
                    <span v-else class="muted">选填</span>
                  </td>
                  <td>
                    <div class="row-actions">
                      <button class="link-btn" @click="editDefinition(def.id)">编辑</button>
                      <button
                        class="link-btn danger"
                        @click="confirmDelete = { kind: 'definition', id: def.id, name: def.name }"
                      >
                        删除
                      </button>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <EmptyState v-else compact title="还没有属性字段" desc="添加字段后即可在属性模板中组合使用。">
            <button class="btn btn-ghost btn-sm" @click="editDefinition(null)">新增字段</button>
          </EmptyState>
        </section>

        <!-- 属性模板 -->
        <section v-else-if="tab === 'attributeTemplates'" class="glass panel">
          <div class="panel-head">
            <div>
              <h2>属性模板</h2>
              <p>把多个字段组合成模板，创建活动时选择模板即可填写对应字段。</p>
            </div>
            <button class="btn btn-primary btn-sm" @click="openTemplateEditor()">
              <AppIcon name="plus" :size="14" />
              新建模板
            </button>
          </div>

          <div v-if="templateEditor" class="inline-editor">
            <div class="field-row">
              <div class="field">
                <label class="field-label">模板名称 <span class="req">*</span></label>
                <input v-model="templateEditor.name" class="input" placeholder="例如：运营活动标准属性" />
              </div>
              <div class="field">
                <label class="field-label">作用域</label>
                <select v-model="templateEditor.scope" class="select">
                  <option value="global">全局模板</option>
                  <option value="business">业务专属</option>
                </select>
              </div>
            </div>
            <div v-if="templateEditor.scope === 'business'" class="field">
              <label class="field-label">所属业务 <span class="req">*</span></label>
              <select v-model="templateEditor.businessId" class="select">
                <option :value="null">请选择业务</option>
                <option v-for="b in state.businesses.filter((x) => x.status === 'active')" :key="b.id" :value="b.id">
                  {{ b.name }}
                </option>
              </select>
            </div>
            <div class="field">
              <label class="field-label">说明</label>
              <input v-model="templateEditor.description" class="input" placeholder="模板用途说明" />
            </div>
            <div class="field">
              <label class="field-label">包含字段 <span class="req">*</span></label>
              <div class="def-picker">
                <label v-for="def in definitions" :key="def.id" class="def-chip" :class="{ on: templateEditor.definitionIds.includes(def.id) }">
                  <input
                    type="checkbox"
                    :checked="templateEditor.definitionIds.includes(def.id)"
                    @change="toggleDefinition(def.id)"
                  />
                  {{ def.name }}
                </label>
              </div>
            </div>
            <div class="editor-actions">
              <button class="btn btn-ghost btn-sm" @click="templateEditor = null">取消</button>
              <button class="btn btn-primary btn-sm" @click="saveTemplate">保存模板</button>
            </div>
          </div>

          <div v-if="attributeTemplates.length" class="tpl-grid">
            <article v-for="tpl in attributeTemplates" :key="tpl.id" class="tpl-card">
              <div class="tpl-head">
                <strong>{{ tpl.name }}</strong>
                <span class="badge" :class="tpl.scope === 'global' ? 'badge-gray' : 'badge-purple'">
                  {{ scopeLabel(tpl) }}
                </span>
              </div>
              <p class="tpl-desc">{{ tpl.description || '暂无说明' }}</p>
              <div class="tpl-fields">
                <span v-for="def in tpl.definitionIds" :key="def" class="field-chip">
                  {{ state.attributeDefinitions.find((d) => d.id === def)?.name ?? '已删除字段' }}
                </span>
                <span v-if="!tpl.definitionIds.length" class="muted">未包含字段</span>
              </div>
              <div class="tpl-foot">
                <button class="link-btn" @click="openTemplateEditor(tpl)">编辑</button>
                <button
                  class="link-btn danger"
                  @click="confirmDelete = { kind: 'attributeTemplate', id: tpl.id, name: tpl.name }"
                >
                  删除
                </button>
              </div>
            </article>
          </div>
          <EmptyState v-else-if="!templateEditor" compact title="还没有属性模板" desc="创建模板后，创建活动时可直接套用字段。">
            <button class="btn btn-ghost btn-sm" @click="openTemplateEditor()">新建模板</button>
          </EmptyState>
        </section>

        <!-- 任务模板 -->
        <section v-else-if="tab === 'taskTemplates'" class="glass panel">
          <div class="panel-head">
            <div>
              <h2>任务模板</h2>
              <p>模板分为全局与业务专属。创建活动时勾选模板任务即可批量生成独立任务。</p>
            </div>
            <button class="btn btn-primary btn-sm" @click="editTemplate(null)">
              <AppIcon name="plus" :size="14" />
              新建模板
            </button>
          </div>

          <div v-if="taskTemplates.length" class="tpl-grid wide">
            <article v-for="tpl in taskTemplates" :key="tpl.id" class="tpl-card">
              <div class="tpl-head">
                <strong>{{ tpl.name }}</strong>
                <span class="badge" :class="tpl.scope === 'global' ? 'badge-gray' : 'badge-purple'">
                  {{ scopeLabel(tpl) }}
                </span>
                <span v-if="tpl.status === 'disabled'" class="badge badge-orange">已停用</span>
              </div>
              <p class="tpl-desc">{{ tpl.description || '暂无说明' }}</p>
              <ul class="item-list">
                <li v-for="item in templateItems(tpl)" :key="item.id">
                  <span class="item-dot" />
                  <span class="item-name">{{ item.name }}</span>
                  <span class="item-meta">
                    {{ item.dueOffsetDays === null ? '无默认截止' : `截止 D${item.dueOffsetDays >= 0 ? '+' : ''}${item.dueOffsetDays}` }}
                  </span>
                </li>
                <li v-if="tpl.items.length > 3" class="more-items">+{{ tpl.items.length - 3 }} 个任务项</li>
              </ul>
              <div class="tpl-foot">
                <button class="link-btn" @click="editTemplate(tpl.id)">编辑</button>
                <button class="link-btn" @click="newActivity(state.businesses.find((b) => b.id === tpl.businessId)?.id ?? null)">
                  用此模板建活动
                </button>
                <button
                  class="link-btn danger"
                  @click="confirmDelete = { kind: 'taskTemplate', id: tpl.id, name: tpl.name }"
                >
                  删除
                </button>
              </div>
            </article>
          </div>
          <EmptyState v-else compact title="还没有任务模板" desc="把常用任务定义成模板，之后建活动可以一键生成。">
            <button class="btn btn-ghost btn-sm" @click="editTemplate(null)">新建模板</button>
          </EmptyState>
        </section>

        <!-- 提醒与通知 -->
        <!-- 业务字段 -->
        <section v-else-if="tab === 'businessFields'" class="glass panel">
          <div class="panel-head">
            <div>
              <h2>业务字段</h2>
              <p>定义游戏业务的自定义信息项（例如英文名、上线日期）。新增或编辑业务时，表单会按这里的顺序渲染。</p>
            </div>
            <button class="btn btn-primary btn-sm" @click="startFieldCreate">
              <AppIcon name="plus" :size="15" />
              新增字段
            </button>
          </div>

          <div v-if="fieldEditor" class="inline-editor">
            <div class="editor-grid">
              <div class="field">
                <label class="field-label">字段名称 <span class="req">*</span></label>
                <input v-model="fieldEditor.name" class="input" placeholder="例如：英文名" maxlength="20" />
              </div>
              <div class="field">
                <label class="field-label">字段标识（英文）</label>
                <input v-model="fieldEditor.key" class="input" placeholder="englishName，留空自动生成" />
              </div>
              <div class="field">
                <label class="field-label">字段类型</label>
                <select v-model="fieldEditor.type" class="select">
                  <option v-for="t in fieldTypeOptions" :key="t.value" :value="t.value">{{ t.label }}</option>
                </select>
              </div>
              <div class="field">
                <label class="field-label">是否必填</label>
                <label class="check-line"><input v-model="fieldEditor.required" type="checkbox" /> 新增业务时必须填写</label>
              </div>
              <div v-if="fieldEditor.type === 'select'" class="field span-2">
                <label class="field-label">可选项（用逗号分隔）</label>
                <input v-model="fieldEditor.optionsText" class="input" placeholder="选项A, 选项B" />
              </div>
            </div>
            <div class="editor-actions">
              <button class="btn btn-ghost btn-sm" @click="fieldEditor = null">取消</button>
              <button class="btn btn-primary btn-sm" @click="saveField">保存字段</button>
            </div>
          </div>

          <div class="cfg-list">
            <div v-for="f in businessFields" :key="f.id" class="cfg-row">
              <span class="cfg-icon">{{ FIELD_TYPE_LABEL[f.type].slice(0, 1) }}</span>
              <div class="cfg-main">
                <strong>{{ f.name }}<em v-if="f.required" class="req-mark">必填</em></strong>
                <span>
                  {{ f.key }} · {{ FIELD_TYPE_LABEL[f.type] }}
                  <template v-if="f.type === 'select'">：{{ f.options.join(' / ') }}</template>
                </span>
              </div>
              <div class="cfg-actions">
                <button class="link-btn" @click="startFieldEdit(f)">编辑</button>
                <button class="link-btn danger" @click="fieldPendingDelete = f">删除</button>
              </div>
            </div>
            <EmptyState
              v-if="!businessFields.length"
              compact
              title="还没有业务字段"
              desc="新增字段后，业务表单里会出现对应的输入项。"
            >
              <button class="btn btn-ghost btn-sm" @click="startFieldCreate">新增字段</button>
            </EmptyState>
          </div>

          <ConfirmDialog
            v-if="fieldPendingDelete"
            title="删除业务字段？"
            :description="`「${fieldPendingDelete.name}」以及各业务已填写的值都会被删除，此操作不可撤销。`"
            confirm-text="删除"
            tone="danger"
            icon="trash"
            @cancel="fieldPendingDelete = null"
            @confirm="confirmRemoveField"
          />
        </section>

        <!-- 活动状态 -->
        <section v-else-if="tab === 'activityStatuses'" class="glass panel">
          <div class="panel-head">
            <div>
              <h2>活动状态</h2>
              <p>创建与筛选活动时使用这里的选项。内置状态不能删除，但可以改文案和颜色。</p>
            </div>
            <button class="btn btn-primary btn-sm" @click="addStatus">
              <AppIcon name="plus" :size="15" />
              新增状态
            </button>
          </div>

          <div class="cfg-list">
            <div v-for="s in activityStatuses" :key="s.id" class="cfg-row">
              <span class="tone-dot" :class="`tone-${statusEditing?.id === s.id ? statusDraft.tone : s.tone}`" />
              <div class="cfg-main">
                <div v-if="statusEditing?.id === s.id" class="status-edit">
                  <input v-model="statusDraft.label" class="input input-sm" maxlength="10" />
                  <select v-model="statusDraft.tone" class="select select-sm">
                    <option v-for="t in toneOptions" :key="t.value" :value="t.value">{{ t.label }}</option>
                  </select>
                  <button class="btn btn-primary btn-sm" @click="saveStatusEdit">保存</button>
                  <button class="btn btn-ghost btn-sm" @click="statusEditing = null">取消</button>
                </div>
                <template v-else>
                  <strong>{{ s.label }}<em v-if="s.system" class="sys-mark">内置</em></strong>
                  <span>
                    {{ s.key }}
                    <template v-if="statusUsedCount(s.key)"> · {{ statusUsedCount(s.key) }} 个活动在用</template>
                  </span>
                </template>
              </div>
              <div v-if="statusEditing?.id !== s.id" class="cfg-actions">
                <button class="link-btn" @click="startStatusEdit(s)">编辑</button>
                <button v-if="!s.system" class="link-btn danger" @click="removeStatus(s)">删除</button>
              </div>
            </div>
          </div>

          <p class="note">
            <AppIcon name="info" :size="13" />
            筹备中 / 进行中 / 已结束 三个内置状态参与“按起止时间自动推导”；自定义状态只作为手动选项出现，被活动使用后不能删除。
          </p>
        </section>

        <section v-else-if="tab === 'notifications'" class="glass panel">
          <div class="panel-head">
            <div>
              <h2>提醒与通知</h2>
              <p>桌面通知需要系统授权；应用未运行时无法保证准时提醒。</p>
            </div>
          </div>

          <div class="perm-card">
            <div class="perm-icon" :class="notificationPermission">
              <AppIcon name="bell" :size="18" />
            </div>
            <div class="perm-text">
              <strong>桌面通知</strong>
              <span>
                当前通道：{{ notificationChannel === 'tauri' ? 'Tauri 通知插件' : notificationChannel === 'web' ? '浏览器通知' : '不可用' }}
                · 状态：
                <em class="badge" :class="permissionLabel.tone">{{ permissionLabel.text }}</em>
              </span>
            </div>
            <button
              class="btn btn-ghost btn-sm"
              :disabled="notificationPermission === 'granted' || notificationPermission === 'unsupported'"
              @click="askPermission"
            >
              {{ notificationPermission === 'granted' ? '已授权' : '申请授权' }}
            </button>
            <button class="btn btn-quiet btn-sm" @click="refreshPermission()">
              <AppIcon name="refresh" :size="14" />
            </button>
          </div>

          <div class="setting-list">
            <label class="setting-row">
              <div>
                <strong>启用桌面通知</strong>
                <span>提醒触发时发送系统通知，未授权时仅保留站内通知。</span>
              </div>
              <input
                type="checkbox"
                class="switch"
                :checked="state.preferences.desktopNotification"
                @change="setPreferences({ desktopNotification: ($event.target as HTMLInputElement).checked })"
              />
            </label>

            <label class="setting-row">
              <div>
                <strong>任务开始时自动生成提醒</strong>
                <span>新任务设置开始时间后，自动创建一条开始提醒。</span>
              </div>
              <input
                type="checkbox"
                class="switch"
                :checked="state.preferences.autoStartReminder"
                @change="setPreferences({ autoStartReminder: ($event.target as HTMLInputElement).checked })"
              />
            </label>

            <label class="setting-row">
              <div>
                <strong>截止时间自动生成提醒</strong>
                <span>新任务设置截止时间后，自动创建一条截止提醒。</span>
              </div>
              <input
                type="checkbox"
                class="switch"
                :checked="state.preferences.autoDueReminder"
                @change="setPreferences({ autoDueReminder: ($event.target as HTMLInputElement).checked })"
              />
            </label>

            <div class="setting-row">
              <div>
                <strong>「即将」提醒时间窗口</strong>
                <span>提醒中心「即将」分组展示未来多少小时内的提醒。</span>
              </div>
              <select
                class="select select-mini"
                :value="state.preferences.upcomingWindowHours"
                @change="setPreferences({ upcomingWindowHours: Number(($event.target as HTMLSelectElement).value) })"
              >
                <option :value="24">24 小时</option>
                <option :value="48">48 小时</option>
                <option :value="72">72 小时</option>
                <option :value="168">7 天</option>
              </select>
            </div>

            <div class="setting-row">
              <div>
                <strong>关闭窗口时</strong>
                <span>点右上角关闭按钮的行为，直接影响提醒是否继续触发。</span>
              </div>
              <select
                class="select select-mini"
                :value="closeBehavior"
                @change="changeCloseBehavior(($event.target as HTMLSelectElement).value)"
              >
                <option value="ask">每次询问</option>
                <option value="tray">最小化到托盘</option>
                <option value="quit">直接退出</option>
              </select>
            </div>

            <div class="setting-row">
              <div>
                <strong>Webhook 推送</strong>
                <span>提醒触发时 POST 一条 JSON 到你填写的地址，可对接企业微信 / 飞书 / Slack 的中转服务。</span>
              </div>
              <input
                type="checkbox"
                class="switch"
                :checked="state.preferences.webhookEnabled"
                @change="toggleWebhook(($event.target as HTMLInputElement).checked)"
              />
            </div>
            <div class="webhook-box">
              <input
                v-model="webhookDraft"
                class="input"
                :class="{ 'is-off': !state.preferences.webhookEnabled }"
                placeholder="https://example.com/hooks/workbench"
                aria-label="Webhook 地址"
                @blur="saveWebhookUrl"
              />
              <button class="btn btn-ghost btn-sm" :disabled="webhookTesting" @click="testWebhook">
                {{ webhookTesting ? '发送中…' : '发送测试' }}
              </button>
            </div>

            <div class="setting-row">
              <div>
                <strong>快速添加任务快捷键</strong>
                <span>按下后唤起窗口并打开「新建任务」；需至少包含 Ctrl / Alt / Shift 之一。</span>
              </div>
              <button
                class="shortcut-btn"
                :class="{ capturing }"
                :disabled="!desktopRuntime"
                @click="capturing = !capturing"
              >
                {{ capturing ? '请按下组合键…（Esc 取消）' : quickAddShortcut }}
              </button>
            </div>

            <div class="setting-row">
              <div>
                <strong>开机自动启动</strong>
                <span>登录 Windows 后在托盘静默启动，不抢占焦点。</span>
              </div>
              <input
                type="checkbox"
                class="switch"
                :checked="autostartEnabled"
                :disabled="!desktopRuntime || autostartBusy"
                @change="toggleAutostart(($event.target as HTMLInputElement).checked)"
              />
            </div>
          </div>

          <p class="note">
            <AppIcon name="info" :size="13" />
            提醒调度在应用运行期间生效（每 20 秒检查一次）。关闭窗口的行为可在上方「关闭窗口时」设置：询问 / 收进托盘 / 直接退出。选择托盘时进程常驻，提醒继续触发；需要彻底退出也可用“数据管理 → 退出应用”。
          </p>
        </section>

        <!-- 版本与更新 -->
        <section v-else-if="tab === 'updates'" class="glass panel">
          <div class="panel-head">
            <div>
              <h2>版本与更新</h2>
              <p>更新包由安装包内配置的发布地址提供，安装前会校验签名；签名不匹配会被拒绝。</p>
            </div>
            <span class="version-pill">v{{ updateState.currentVersion || '—' }}</span>
          </div>

          <div class="update-card">
            <div class="update-icon" :class="updateTone">
              <AppIcon name="refresh" :size="18" />
            </div>
            <div class="update-body">
              <strong>{{ updateTitle }}</strong>
              <span :class="{ 'is-error': updateState.phase === 'error' }">{{ updateDesc }}</span>
              <div v-if="updateState.phase === 'downloading'" class="progress update-progress">
                <span :style="{ width: updateState.progress + '%' }" />
              </div>
            </div>
            <div class="update-actions">
              <button
                v-if="updateState.phase === 'available'"
                class="btn btn-primary btn-sm"
                @click="downloadAndInstall()"
              >
                下载并安装
              </button>
              <button
                v-else
                class="btn btn-ghost btn-sm"
                :disabled="updateBusy || updateState.phase === 'unsupported'"
                @click="checkForUpdate()"
              >
                {{ updateState.phase === 'checking' ? '检查中…' : '检查更新' }}
              </button>
            </div>
          </div>

          <div v-if="updateState.notes && updateState.phase !== 'uptodate'" class="release-notes">
            <h4>更新说明</h4>
            <p>{{ updateState.notes }}</p>
          </div>

          <p class="note">
            <AppIcon name="info" :size="13" />
            自动更新仅在安装后的桌面应用中生效（Windows 安装版）。当前版本无需手动下载安装包；如发布地址不可达，界面会如实显示错误而不是提示“已是最新”。
          </p>
        </section>

        <!-- 数据管理 -->
        <section v-else class="glass panel">
          <div class="panel-head">
            <div>
              <h2>数据管理</h2>
              <p>数据保存在本机应用数据目录中，刷新或重启不会丢失。</p>
            </div>
          </div>

          <div class="storage-card">
            <div class="storage-icon"><AppIcon name="folder" :size="17" /></div>
            <div class="storage-text">
              <strong>{{ storageInfo.label }}</strong>
              <span>{{ storageInfo.location }}</span>
              <em>
                {{
                  storageInfo.engine === 'sqlite'
                    ? '改动会去抖写入工作台数据库；关闭应用不会丢数据。'
                    : '浏览器预览模式，数据只存在当前浏览器，与桌面端数据库互不影响。'
                }}
              </em>
            </div>
          </div>

          <div class="data-grid">
            <div class="data-card">
              <div class="data-icon blue"><AppIcon name="download" :size="17" /></div>
              <strong>导出备份</strong>
              <p>导出完整 JSON 快照，包含业务、活动、任务、模板与提醒。</p>
              <button class="btn btn-ghost btn-sm" @click="doExport">导出数据</button>
            </div>
            <div class="data-card">
              <div class="data-icon green"><AppIcon name="upload" :size="17" /></div>
              <strong>导入数据</strong>
              <p>从备份文件恢复。导入会覆盖当前全部数据，请先导出备份。</p>
              <button class="btn btn-ghost btn-sm" @click="pickImport">选择文件</button>
              <input ref="fileInput" type="file" accept="application/json" class="sr-only" @change="onFile" />
            </div>
            <div class="data-card">
              <div class="data-icon rose"><AppIcon name="refresh" :size="17" /></div>
              <strong>载入示例数据</strong>
              <p>清空当前数据并写入演示用的业务 / 活动 / 任务，用于体验与验收。</p>
              <button class="btn btn-danger-ghost btn-sm" @click="showReset = true">载入示例</button>
            </div>
            <div class="data-card">
              <div class="data-icon gray"><AppIcon name="close" :size="17" /></div>
              <strong>退出应用</strong>
              <p>按你的关闭行为设置，可能需要完全退出进程时用这里。</p>
              <button class="btn btn-ghost btn-sm" @click="showQuit = true">退出应用</button>
            </div>
          </div>

          <div class="stat-line">
            <span>{{ state.businesses.length }} 个业务</span>
            <span>{{ state.activities.length }} 个活动</span>
            <span>{{ state.tasks.length }} 个任务</span>
            <span>{{ state.reminders.length }} 条提醒</span>
            <span>数据结构版本 v{{ state.schemaVersion }}</span>
          </div>
        </section>
      </div>
    </div>

    <ConfirmDialog
      v-if="confirmDelete"
      title="确认删除？"
      :description="`「${confirmDelete.name}」将被删除。已生成的活动任务不受影响，但该模板无法再被引用。`"
      confirm-text="删除"
      tone="danger"
      icon="trash"
      @cancel="confirmDelete = null"
      @confirm="doDelete"
    />

    <ConfirmDialog
      v-if="showQuit"
      title="退出应用？"
      description="退出后提醒将不再触发，直到下次启动。窗口右上角的关闭按钮只会最小化到托盘。"
      confirm-text="退出"
      tone="danger"
      icon="close"
      @cancel="showQuit = false"
      @confirm="showQuit = false; quitApp()"
    />

    <ConfirmDialog
      v-if="showReset"
      title="载入示例数据？"
      description="当前数据库中的所有业务、活动、任务与提醒都会被示例数据覆盖，此操作不可撤销。建议先导出备份。"
      confirm-text="载入示例"
      tone="danger"
      icon="alert"
      @cancel="showReset = false"
      @confirm="doReset"
    />
  </div>
</template>

<style scoped>
.settings-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.settings-layout {
  display: grid;
  grid-template-columns: 208px minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}
.settings-nav {
  padding: 10px;
  border-radius: var(--r-xl);
  position: sticky;
  top: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.nav-row {
  display: flex;
  align-items: center;
  gap: 9px;
  height: 38px;
  padding: 0 11px;
  border-radius: 11px;
  font-size: 12.5px;
  color: var(--text-secondary);
  text-align: left;
  transition: all 0.16s ease;
}
.nav-row:hover {
  background: rgba(255, 255, 255, 0.65);
  color: var(--text-primary);
}
.nav-row.active {
  background: #fff;
  color: var(--text-primary);
  font-weight: 600;
  box-shadow: var(--shadow-1);
}
.nav-row.active svg {
  color: var(--primary);
}
.nav-note {
  display: flex;
  gap: 6px;
  margin-top: 8px;
  padding: 10px;
  border-radius: 12px;
  font-size: 10.5px;
  line-height: 1.6;
  color: var(--text-tertiary);
  background: rgba(255, 255, 255, 0.45);
}
.nav-note svg {
  flex: none;
  margin-top: 2px;
}

.panel {
  padding: 22px;
  border-radius: var(--r-xl);
  min-height: 420px;
}
.panel-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 18px;
}
.panel-head h2 {
  font-size: 17px;
  font-weight: 700;
}
.panel-head p {
  font-size: 12px;
  color: var(--text-secondary);
  margin-top: 4px;
  max-width: 560px;
}

.def-name {
  font-size: 13px;
  font-weight: 600;
}
.code {
  font-size: 11.5px;
  padding: 2px 6px;
  border-radius: 6px;
  background: rgba(40, 51, 77, 0.05);
  color: var(--text-secondary);
}
.muted {
  font-size: 11.5px;
  color: var(--text-tertiary);
}
.row-actions {
  display: flex;
  gap: 10px;
}
.link-btn {
  font-size: 12px;
  color: var(--primary);
  font-weight: 500;
}
.link-btn:hover {
  text-decoration: underline;
}
.link-btn.danger {
  color: var(--danger);
}

.tpl-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(268px, 1fr));
  gap: 12px;
}
.tpl-card {
  padding: 16px;
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.66);
  border: 1px solid rgba(255, 255, 255, 0.8);
  display: flex;
  flex-direction: column;
  gap: 8px;
  transition: all 0.16s ease;
}
.tpl-card:hover {
  background: #fff;
  box-shadow: var(--shadow-1);
  transform: translateY(-1px);
}
.tpl-head {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
}
.tpl-head strong {
  font-size: 13.5px;
  font-weight: 600;
}
.tpl-desc {
  font-size: 11.5px;
  color: var(--text-secondary);
  line-height: 1.6;
  min-height: 34px;
}
.tpl-fields {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.field-chip {
  font-size: 10.5px;
  padding: 3px 7px;
  border-radius: 7px;
  background: var(--primary-soft);
  color: #2f74e8;
}
.tpl-foot {
  display: flex;
  gap: 12px;
  padding-top: 8px;
  margin-top: auto;
  border-top: 1px solid var(--border-line);
}

.item-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.item-list li {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 11.5px;
  color: var(--text-secondary);
}
.item-dot {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--primary);
  opacity: 0.6;
}
.item-name {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.item-meta {
  font-size: 10.5px;
  color: var(--text-tertiary);
}
.more-items {
  font-size: 10.5px;
  color: var(--text-tertiary);
  padding-left: 11px;
}

.inline-editor {
  padding: 16px;
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.8);
  border: 1px solid var(--border-soft);
  margin-bottom: 16px;
}
.def-picker {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.def-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-radius: 10px;
  font-size: 12px;
  background: rgba(40, 51, 77, 0.04);
  border: 1px solid transparent;
  cursor: pointer;
}
.def-chip.on {
  background: var(--primary-soft);
  border-color: rgba(67, 139, 255, 0.3);
  color: #2f74e8;
  font-weight: 600;
}
.def-chip input {
  accent-color: var(--primary);
}
.editor-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 4px;
}

.perm-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.72);
  border: 1px solid var(--border-soft);
  margin-bottom: 16px;
}
.perm-icon {
  width: 38px;
  height: 38px;
  border-radius: 12px;
  display: grid;
  place-items: center;
  flex: none;
  color: var(--warning);
  background: var(--warning-soft);
}
.perm-icon.granted {
  color: #1f9d78;
  background: var(--success-soft);
}
.perm-icon.denied {
  color: var(--danger);
  background: var(--danger-soft);
}
.perm-text {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.perm-text strong {
  font-size: 13px;
  font-weight: 600;
}
.perm-text span {
  font-size: 11.5px;
  color: var(--text-secondary);
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.perm-text .badge {
  height: 18px;
  font-size: 10px;
  padding: 0 6px;
}

.setting-list {
  display: flex;
  flex-direction: column;
}
.setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 2px;
  border-bottom: 1px solid var(--border-line);
}
.setting-row > div {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.setting-row strong {
  font-size: 13px;
  font-weight: 600;
}
.setting-row span {
  font-size: 11.5px;
  color: var(--text-secondary);
}
.select-mini {
  width: 120px;
  min-height: 38px;
  height: 38px;
  font-size: 12.5px;
}
.switch {
  width: 42px;
  height: 24px;
  appearance: none;
  border-radius: 999px;
  background: rgba(40, 51, 77, 0.16);
  position: relative;
  cursor: pointer;
  transition: background 0.2s ease;
  flex: none;
}
.switch::after {
  content: '';
  position: absolute;
  top: 3px;
  left: 3px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 3px rgba(45, 62, 94, 0.24);
  transition: transform 0.2s ease;
}
.switch:checked {
  background: linear-gradient(135deg, #63a2ff, #438bff);
}
.switch:checked::after {
  transform: translateX(18px);
}

.note {
  display: flex;
  gap: 6px;
  margin-top: 16px;
  padding: 12px;
  border-radius: 12px;
  background: rgba(255, 163, 77, 0.1);
  font-size: 11.5px;
  line-height: 1.65;
  color: #a5641c;
}
.note svg {
  flex: none;
  margin-top: 2px;
}

.version-pill {
  font-size: 12px;
  font-weight: 600;
  padding: 4px 10px;
  border-radius: 999px;
  color: var(--text-secondary);
  background: rgba(255, 255, 255, 0.8);
  border: 1px solid var(--border-soft);
  font-variant-numeric: tabular-nums;
}
.update-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.72);
  border: 1px solid var(--border-soft);
}
.update-icon {
  width: 38px;
  height: 38px;
  flex: none;
  border-radius: 12px;
  display: grid;
  place-items: center;
  color: var(--text-secondary);
  background: rgba(40, 51, 77, 0.06);
}
.update-icon.green {
  color: #1f9d78;
  background: var(--success-soft);
}
.update-icon.blue {
  color: #2f74e8;
  background: var(--primary-soft);
}
.update-icon.red {
  color: #d64d4d;
  background: var(--danger-soft);
}
.update-icon.gray {
  color: var(--text-secondary);
  background: rgba(40, 51, 77, 0.06);
}
.update-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.update-body strong {
  font-size: 13px;
  font-weight: 600;
}
.update-body span {
  font-size: 11.5px;
  color: var(--text-secondary);
  line-height: 1.6;
  word-break: break-word;
}
.update-body span.is-error {
  color: var(--danger);
}
.update-progress {
  margin-top: 6px;
  height: 5px;
}
.update-actions {
  flex: none;
}
.release-notes {
  margin-top: 14px;
  padding: 14px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.6);
  border: 1px solid var(--border-line);
}
.release-notes h4 {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-secondary);
  margin-bottom: 6px;
}
.release-notes p {
  font-size: 12px;
  line-height: 1.75;
  color: var(--text-primary);
  white-space: pre-wrap;
}

.inline-editor {
  padding: 16px;
  margin-bottom: 14px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.8);
  border: 1px solid rgba(67, 139, 255, 0.28);
}
.editor-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
.editor-grid .span-2 {
  grid-column: span 2;
}
.editor-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 12px;
}
.check-line {
  display: flex;
  align-items: center;
  gap: 7px;
  height: 38px;
  font-size: 12.5px;
  color: var(--text-secondary);
}
.cfg-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.cfg-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.66);
  border: 1px solid var(--border-soft);
}
.cfg-icon {
  width: 34px;
  height: 34px;
  flex: none;
  border-radius: 11px;
  display: grid;
  place-items: center;
  font-size: 13px;
  font-weight: 700;
  color: #2f74e8;
  background: var(--primary-soft);
}
.cfg-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.cfg-main strong {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
}
.cfg-main > span {
  font-size: 11.5px;
  color: var(--text-tertiary);
}
.req-mark,
.sys-mark {
  font-style: normal;
  font-size: 10.5px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 999px;
}
.req-mark {
  color: #d68a2e;
  background: rgba(242, 166, 90, 0.16);
}
.sys-mark {
  color: var(--text-secondary);
  background: rgba(40, 51, 77, 0.08);
}
.cfg-actions {
  display: flex;
  gap: 12px;
  flex: none;
}
.cfg-actions .link-btn.danger {
  color: var(--danger);
}
.tone-dot {
  width: 12px;
  height: 12px;
  flex: none;
  border-radius: 50%;
  background: #94a3b8;
}
.tone-dot.tone-blue {
  background: #5b8def;
}
.tone-dot.tone-green {
  background: #42c99a;
}
.tone-dot.tone-gray {
  background: #94a3b8;
}
.tone-dot.tone-red {
  background: #f0646a;
}
.tone-dot.tone-orange {
  background: #f2a65a;
}
.tone-dot.tone-purple {
  background: #9c7bf0;
}
.status-edit {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.status-edit .input,
.status-edit .select {
  width: auto;
  min-width: 120px;
}
.shortcut-btn {
  height: 34px;
  min-width: 150px;
  padding: 0 12px;
  border-radius: 10px;
  border: 1px solid var(--border-line);
  background: #fff;
  color: var(--text-primary);
  font-size: 12.5px;
  font-weight: 600;
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  cursor: pointer;
  transition: all 0.16s ease;
}
.shortcut-btn:hover:not(:disabled) {
  border-color: #438bff;
  box-shadow: 0 0 0 3px rgba(67, 139, 255, 0.14);
}
.shortcut-btn.capturing {
  color: #2f74e8;
  border-color: #438bff;
  background: var(--primary-soft);
  font-family: inherit;
}
.shortcut-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.webhook-box {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 0 4px;
}
.webhook-box .input.is-off {
  opacity: 0.65;
}
.webhook-box .input {
  flex: 1;
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: 12px;
}

.storage-card {
  display: flex;
  gap: 12px;
  padding: 14px;
  margin-bottom: 14px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.72);
  border: 1px solid var(--border-soft);
}
.storage-icon {
  width: 34px;
  height: 34px;
  flex: none;
  border-radius: 11px;
  display: grid;
  place-items: center;
  color: #2f74e8;
  background: var(--primary-soft);
}
.storage-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.storage-text strong {
  font-size: 13px;
  font-weight: 600;
}
.storage-text span {
  font-size: 11.5px;
  color: var(--text-secondary);
  font-variant-numeric: tabular-nums;
}
.storage-text em {
  font-style: normal;
  font-size: 11px;
  color: var(--text-tertiary);
  margin-top: 2px;
  line-height: 1.6;
}

.data-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
}
.data-card {
  padding: 16px;
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.68);
  border: 1px solid rgba(255, 255, 255, 0.8);
  display: flex;
  flex-direction: column;
  gap: 7px;
  align-items: flex-start;
}
.data-icon {
  width: 34px;
  height: 34px;
  border-radius: 11px;
  display: grid;
  place-items: center;
}
.data-icon.blue {
  color: #2f74e8;
  background: var(--primary-soft);
}
.data-icon.green {
  color: #1f9d78;
  background: var(--success-soft);
}
.data-icon.rose {
  color: #d64d4d;
  background: var(--danger-soft);
}
.data-icon.gray {
  color: var(--text-secondary);
  background: rgba(40, 51, 77, 0.07);
}
.data-card strong {
  font-size: 13px;
  font-weight: 600;
}
.data-card p {
  font-size: 11.5px;
  color: var(--text-secondary);
  line-height: 1.6;
  flex: 1;
}
.stat-line {
  display: flex;
  gap: 18px;
  margin-top: 18px;
  padding-top: 14px;
  border-top: 1px solid var(--border-line);
  font-size: 11.5px;
  color: var(--text-tertiary);
  flex-wrap: wrap;
}

@media (max-width: 1280px) {
  .settings-layout {
    grid-template-columns: 180px minmax(0, 1fr);
  }
  .data-grid {
    grid-template-columns: 1fr;
  }
}
</style>
