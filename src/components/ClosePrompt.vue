<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import AppIcon from './AppIcon.vue'

defineProps<{ visible: boolean }>()

const emit = defineEmits<{
  (e: 'choose', choice: 'tray' | 'quit', remember: boolean): void
  (e: 'cancel'): void
}>()

const remember = ref(false)

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') emit('cancel')
}

onMounted(() => document.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown))
</script>

<template>
  <Teleport to="body">
    <div v-if="visible" class="close-root" role="dialog" aria-modal="true" aria-label="关闭窗口">
      <div class="close-overlay" @click="emit('cancel')" />
      <div class="close-card glass">
        <div class="close-icon"><AppIcon name="close" :size="20" /></div>
        <h3>关闭窗口后要做什么？</h3>
        <p>关掉窗口不会丢数据，区别只在于提醒是否继续触发。</p>

        <div class="close-options">
          <button class="close-option recommended" @click="emit('choose', 'tray', remember)">
            <span class="option-icon green"><AppIcon name="bell" :size="17" /></span>
            <strong>最小化到托盘</strong>
            <em>后台继续运行，提醒照常触发</em>
          </button>
          <button class="close-option" @click="emit('choose', 'quit', remember)">
            <span class="option-icon gray"><AppIcon name="close" :size="17" /></span>
            <strong>退出应用</strong>
            <em>进程结束，提醒停止</em>
          </button>
        </div>

        <label class="remember">
          <input v-model="remember" type="checkbox" />
          记住我的选择（之后可在配置中心修改）
        </label>

        <button class="btn btn-quiet btn-sm cancel" @click="emit('cancel')">取消</button>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.close-root {
  position: fixed;
  inset: 0;
  z-index: 260;
  display: grid;
  place-items: center;
}
.close-overlay {
  position: absolute;
  inset: 0;
  background: rgba(38, 48, 72, 0.26);
  backdrop-filter: blur(4px);
  animation: fade 0.16s ease both;
}
.close-card {
  position: relative;
  width: 384px;
  padding: 24px;
  border-radius: 24px;
  background: rgba(255, 255, 255, 0.93);
  box-shadow: var(--shadow-3);
  text-align: center;
  animation: pop 0.2s cubic-bezier(0.22, 0.68, 0.28, 1) both;
}
.close-icon {
  width: 42px;
  height: 42px;
  margin: 0 auto 10px;
  border-radius: 14px;
  display: grid;
  place-items: center;
  color: var(--text-secondary);
  background: rgba(40, 51, 77, 0.07);
}
.close-card h3 {
  font-size: 16px;
  font-weight: 700;
}
.close-card > p {
  font-size: 12.5px;
  color: var(--text-secondary);
  margin-top: 6px;
}
.close-options {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-top: 16px;
}
.close-option {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  padding: 12px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.7);
  border: 1px solid var(--border-soft);
  text-align: left;
  transition: all 0.16s ease;
}
.close-option:hover {
  background: #fff;
  transform: translateY(-1px);
  box-shadow: var(--shadow-1);
}
.close-option.recommended {
  border-color: rgba(66, 201, 154, 0.45);
  background: rgba(66, 201, 154, 0.08);
}
.option-icon {
  width: 28px;
  height: 28px;
  border-radius: 9px;
  display: grid;
  place-items: center;
  margin-bottom: 2px;
}
.option-icon.green {
  color: #1f9d78;
  background: var(--success-soft);
}
.option-icon.gray {
  color: var(--text-secondary);
  background: rgba(40, 51, 77, 0.07);
}
.close-option strong {
  font-size: 12.5px;
  font-weight: 600;
}
.close-option em {
  font-style: normal;
  font-size: 11px;
  color: var(--text-tertiary);
  line-height: 1.5;
}
.remember {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  margin-top: 14px;
  font-size: 11.5px;
  color: var(--text-secondary);
  cursor: pointer;
}
.remember input {
  accent-color: var(--primary);
}
.cancel {
  margin-top: 8px;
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
    transform: scale(0.97) translateY(6px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
</style>
