<script setup lang="ts">
import AppIcon from './AppIcon.vue'
import { dismiss, toasts } from '../composables/useToast'

const iconMap: Record<string, string> = {
  success: 'check',
  error: 'alert',
  warning: 'alert',
  info: 'info',
}
</script>

<template>
  <div class="toast-host" aria-live="polite">
    <TransitionGroup name="toast">
      <div v-for="item in toasts" :key="item.id" class="toast-item glass" :class="item.kind" role="status">
        <span class="toast-icon">
          <AppIcon :name="iconMap[item.kind]" :size="14" :stroke="2" />
        </span>
        <span class="toast-text">
          <strong>{{ item.title }}</strong>
          <em v-if="item.description">{{ item.description }}</em>
        </span>
        <button class="toast-close" aria-label="关闭提示" @click="dismiss(item.id)">
          <AppIcon name="close" :size="12" />
        </button>
      </div>
    </TransitionGroup>
  </div>
</template>

<style scoped>
.toast-host {
  position: fixed;
  top: 18px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 300;
  display: flex;
  flex-direction: column;
  gap: 8px;
  pointer-events: none;
}
.toast-item {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 220px;
  max-width: 420px;
  padding: 9px 10px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.92);
  box-shadow: var(--shadow-2);
  pointer-events: auto;
}
.toast-icon {
  width: 24px;
  height: 24px;
  flex: none;
  border-radius: 8px;
  display: grid;
  place-items: center;
  color: #fff;
}
.toast-item.success .toast-icon {
  background: linear-gradient(140deg, #6fdcb4, var(--success));
}
.toast-item.error .toast-icon {
  background: linear-gradient(140deg, #f58d8d, var(--danger));
}
.toast-item.warning .toast-icon {
  background: linear-gradient(140deg, #ffc27d, var(--warning));
}
.toast-item.info .toast-icon {
  background: linear-gradient(140deg, #7fb2ff, var(--primary));
}
.toast-text {
  display: flex;
  flex-direction: column;
  line-height: 1.4;
  flex: 1;
}
.toast-text strong {
  font-size: 12.5px;
  font-weight: 600;
}
.toast-text em {
  font-style: normal;
  font-size: 11.5px;
  color: var(--text-secondary);
}
.toast-close {
  color: var(--text-tertiary);
  width: 20px;
  height: 20px;
  display: grid;
  place-items: center;
  border-radius: 6px;
}
.toast-close:hover {
  background: rgba(40, 51, 77, 0.06);
}
.toast-enter-active,
.toast-leave-active {
  transition: all 0.22s ease;
}
.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateY(-8px) scale(0.97);
}
</style>
