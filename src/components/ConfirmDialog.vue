<script setup lang="ts">
import AppIcon from './AppIcon.vue'

withDefaults(
  defineProps<{
    title: string
    description?: string
    confirmText?: string
    cancelText?: string
    tone?: 'danger' | 'primary'
    icon?: string
    loading?: boolean
  }>(),
  {
    description: '',
    confirmText: '确认',
    cancelText: '取消',
    tone: 'primary',
    icon: 'alert',
    loading: false,
  },
)

const emit = defineEmits<{
  (e: 'confirm'): void
  (e: 'cancel'): void
}>()
</script>

<template>
  <Teleport to="body">
  <div class="confirm-root" role="presentation">
    <div class="confirm-overlay" @click="emit('cancel')" />
    <div class="confirm-card glass" role="alertdialog" aria-modal="true" :aria-label="title">
      <div class="confirm-icon" :class="tone">
        <AppIcon :name="icon" :size="20" />
      </div>
      <h3>{{ title }}</h3>
      <p v-if="description">{{ description }}</p>
      <div class="confirm-actions">
        <button class="btn btn-ghost" @click="emit('cancel')">{{ cancelText }}</button>
        <button
          class="btn"
          :class="tone === 'danger' ? 'btn-danger' : 'btn-primary'"
          :disabled="loading"
          @click="emit('confirm')"
        >
          {{ loading ? '处理中…' : confirmText }}
        </button>
      </div>
    </div>
  </div>
  </Teleport>
</template>

<style scoped>
.confirm-root {
  position: fixed;
  inset: 0;
  z-index: 200;
  display: grid;
  place-items: center;
}
.confirm-overlay {
  position: absolute;
  inset: 0;
  background: rgba(38, 48, 72, 0.26);
  backdrop-filter: blur(4px);
  animation: fade 0.18s ease both;
}
.confirm-card {
  position: relative;
  width: 352px;
  padding: 24px;
  border-radius: 24px;
  background: rgba(255, 255, 255, 0.9);
  box-shadow: var(--shadow-3);
  animation: pop 0.2s cubic-bezier(0.22, 0.68, 0.28, 1) both;
  text-align: center;
}
.confirm-icon {
  width: 44px;
  height: 44px;
  border-radius: 15px;
  display: grid;
  place-items: center;
  margin: 0 auto 12px;
}
.confirm-icon.danger {
  color: var(--danger);
  background: var(--danger-soft);
}
.confirm-icon.primary {
  color: var(--primary);
  background: var(--primary-soft);
}
.confirm-card h3 {
  font-size: 16px;
  font-weight: 700;
}
.confirm-card p {
  font-size: 12.5px;
  color: var(--text-secondary);
  margin-top: 8px;
  line-height: 1.65;
}
.confirm-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-top: 20px;
}
@keyframes fade {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
@keyframes pop {
  from {
    opacity: 0;
    transform: scale(0.96) translateY(6px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
</style>
