<script setup lang="ts">
import { ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import { fromLocalInput, toLocalInput } from '../utils/date'

const props = defineProps<{
  taskName: string
  currentDue: string | null
  pendingReminders: number
}>()

const emit = defineEmits<{
  (e: 'confirm', dueAt: string, reshift: boolean): void
  (e: 'cancel'): void
}>()

function defaultTomorrowISO() {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  d.setHours(18, 0, 0, 0)
  return d.toISOString()
}

const value = ref(
  props.currentDue && new Date(props.currentDue).getTime() > Date.now() + 60000
    ? toLocalInput(props.currentDue)
    : toLocalInput(defaultTomorrowISO()),
)
const reshift = ref(true)
const error = ref('')

watch(
  () => props.currentDue,
  (v) => {
    value.value = toLocalInput(v) || value.value
  },
  { immediate: true },
)

function setQuick(days: number) {
  const d = new Date()
  d.setDate(d.getDate() + days)
  d.setHours(18, 0, 0, 0)
  value.value = toLocalInput(d.toISOString())
}

function submit() {
  const iso = fromLocalInput(value.value)
  if (!iso) {
    error.value = '请选择新的截止时间'
    return
  }
  if (new Date(iso).getTime() < Date.now()) {
    error.value = '新的截止时间不能早于当前时间'
    return
  }
  error.value = ''
  emit('confirm', iso, reshift.value)
}
</script>

<template>
  <Teleport to="body">
  <div class="delay-root">
    <div class="delay-overlay" @click="emit('cancel')" />
    <div class="delay-card glass" role="dialog" aria-modal="true" aria-label="延期任务">
      <header class="delay-head">
        <div class="delay-icon"><AppIcon name="clock" :size="19" /></div>
        <div>
          <h3>延期任务</h3>
          <p>{{ taskName }}</p>
        </div>
      </header>

      <div class="delay-body">
        <div class="field">
          <label class="field-label">新的截止时间 <span class="req">*</span></label>
          <input v-model="value" type="datetime-local" class="input" :class="{ invalid: error }" />
          <span v-if="error" class="field-error">{{ error }}</span>
        </div>

        <div class="quick-row">
          <button class="quick-chip" @click="setQuick(1)">明天 18:00</button>
          <button class="quick-chip" @click="setQuick(3)">3 天后</button>
          <button class="quick-chip" @click="setQuick(7)">一周后</button>
          <button class="quick-chip" @click="value = toLocalInput(defaultTomorrowISO())">明天</button>
        </div>

        <label class="checkbox reshift">
          <input v-model="reshift" type="checkbox" />
          顺延该任务未触发的提醒
        </label>
        <p class="impact">
          当前有 {{ pendingReminders }} 条未触发提醒，延期会影响它们的触发时间；已触发的历史提醒保留不变。
        </p>
      </div>

      <footer class="delay-foot">
        <button class="btn btn-ghost" @click="emit('cancel')">取消</button>
        <button class="btn btn-primary" @click="submit">确认延期</button>
      </footer>
    </div>
  </div>
  </Teleport>
</template>

<style scoped>
.delay-root {
  position: fixed;
  inset: 0;
  z-index: 210;
  display: grid;
  place-items: center;
}
.delay-overlay {
  position: absolute;
  inset: 0;
  background: rgba(38, 48, 72, 0.26);
  backdrop-filter: blur(4px);
}
.delay-card {
  position: relative;
  width: 400px;
  border-radius: 24px;
  background: rgba(255, 255, 255, 0.93);
  box-shadow: var(--shadow-3);
  overflow: hidden;
  animation: pop 0.2s cubic-bezier(0.22, 0.68, 0.28, 1) both;
}
.delay-head {
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 18px 20px 14px;
}
.delay-icon {
  width: 38px;
  height: 38px;
  border-radius: 13px;
  display: grid;
  place-items: center;
  color: #c9761f;
  background: var(--warning-soft);
}
.delay-head h3 {
  font-size: 15px;
  font-weight: 700;
}
.delay-head p {
  font-size: 11.5px;
  color: var(--text-secondary);
  max-width: 280px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.delay-body {
  padding: 4px 20px 16px;
}
.quick-row {
  display: flex;
  gap: 6px;
  margin: -4px 0 14px;
  flex-wrap: wrap;
}
.quick-chip {
  font-size: 11.5px;
  padding: 4px 9px;
  border-radius: 999px;
  color: var(--text-secondary);
  background: rgba(40, 51, 77, 0.05);
  transition: all 0.14s ease;
}
.quick-chip:hover {
  color: var(--primary);
  background: var(--primary-soft);
}
.reshift {
  margin-bottom: 6px;
}
.impact {
  font-size: 11px;
  color: var(--text-tertiary);
  line-height: 1.6;
}
.delay-foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 20px;
  background: rgba(246, 249, 255, 0.7);
  border-top: 1px solid var(--border-line);
}
@keyframes pop {
  from {
    opacity: 0;
    transform: scale(0.97) translateY(6px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
</style>
