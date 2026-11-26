<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'

const props = withDefaults(
  defineProps<{
    title: string
    subtitle?: string
    icon?: string
    width?: number
    leaving?: boolean
    isTop?: boolean
    tone?: 'default' | 'green' | 'orange' | 'purple'
    hideFooter?: boolean
    closeOnOverlay?: boolean
  }>(),
  {
    subtitle: '',
    icon: 'sparkle',
    width: 460,
    leaving: false,
    isTop: true,
    tone: 'default',
    hideFooter: false,
    closeOnOverlay: true,
  },
)

const emit = defineEmits<{
  (e: 'request-close'): void
}>()

const panel = ref<HTMLElement | null>(null)
const body = ref<HTMLElement | null>(null)

function onOverlay() {
  if (props.closeOnOverlay) emit('request-close')
}

function onKeydown(e: KeyboardEvent) {
  if (!props.isTop) return
  if (e.key === 'Escape') {
    e.stopPropagation()
    emit('request-close')
    return
  }
  if (e.key !== 'Tab' || !panel.value) return
  const focusables = panel.value.querySelectorAll<HTMLElement>(
    'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
  )
  if (focusables.length === 0) return
  const first = focusables[0]
  const last = focusables[focusables.length - 1]
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault()
    last.focus()
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault()
    first.focus()
  }
}

const previousOverflow = ref('')

onMounted(async () => {
  previousOverflow.value = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  document.addEventListener('keydown', onKeydown, true)
  await nextTick()
  const firstField = panel.value?.querySelector<HTMLElement>(
    'input:not([type="hidden"]), textarea, select, button.primary-focus',
  )
  ;(firstField ?? panel.value)?.focus()
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown, true)
  document.body.style.overflow = previousOverflow.value
})

watch(
  () => props.leaving,
  (leaving) => {
    if (leaving) document.removeEventListener('keydown', onKeydown, true)
  },
)

defineExpose({ scrollTop: () => body.value?.scrollTo({ top: 0 }) })
</script>

<template>
  <div class="drawer-root" :class="{ leaving }">
    <div class="drawer-overlay" @click="onOverlay" />
    <aside
      ref="panel"
      class="drawer-panel glass"
      role="dialog"
      aria-modal="true"
      :aria-label="title"
      :style="{ '--drawer-w': width + 'px' }"
      tabindex="-1"
    >
      <div class="drawer-glow" :class="tone" />
      <header class="drawer-head">
        <div class="head-icon" :class="tone">
          <AppIcon :name="icon" :size="19" />
        </div>
        <div class="head-text">
          <h2>{{ title }}</h2>
          <p v-if="subtitle">{{ subtitle }}</p>
        </div>
        <div class="head-actions">
          <slot name="head-actions" />
          <button class="close-btn" aria-label="关闭" @click="emit('request-close')">
            <AppIcon name="close" :size="17" />
          </button>
        </div>
      </header>

      <div v-if="$slots.overview" class="drawer-overview">
        <slot name="overview" />
      </div>

      <div ref="body" class="drawer-body">
        <slot />
      </div>

      <footer v-if="!hideFooter" class="drawer-foot">
        <slot name="footer" />
      </footer>
    </aside>
  </div>
</template>

<style scoped>
.drawer-root {
  position: fixed;
  inset: 0;
  z-index: 120;
}

.drawer-overlay {
  position: absolute;
  inset: 0;
  background: rgba(38, 48, 72, 0.22);
  backdrop-filter: blur(3px);
  animation: overlay-in 0.24s ease both;
}
.leaving .drawer-overlay {
  animation: overlay-out 0.2s ease both;
}

.drawer-panel {
  position: absolute;
  top: 12px;
  right: 12px;
  bottom: 12px;
  width: var(--drawer-w);
  max-width: 90vw;
  border-radius: var(--r-drawer);
  background: rgba(255, 255, 255, 0.78);
  box-shadow: 0 24px 70px rgba(38, 48, 72, 0.24);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  outline: none;
  animation: panel-in 0.26s cubic-bezier(0.22, 0.68, 0.28, 1) both;
}
.leaving .drawer-panel {
  animation: panel-out 0.2s ease both;
}

.drawer-glow {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background:
    radial-gradient(420px 260px at 100% 0%, rgba(186, 210, 255, 0.6), transparent 70%),
    radial-gradient(360px 240px at 0% 100%, rgba(255, 214, 232, 0.45), transparent 70%);
}
.drawer-glow.green {
  background:
    radial-gradient(420px 260px at 100% 0%, rgba(186, 240, 214, 0.55), transparent 70%),
    radial-gradient(360px 240px at 0% 100%, rgba(205, 233, 255, 0.45), transparent 70%);
}
.drawer-glow.orange {
  background:
    radial-gradient(420px 260px at 100% 0%, rgba(255, 224, 190, 0.6), transparent 70%),
    radial-gradient(360px 240px at 0% 100%, rgba(255, 206, 220, 0.4), transparent 70%);
}
.drawer-glow.purple {
  background:
    radial-gradient(420px 260px at 100% 0%, rgba(224, 212, 255, 0.62), transparent 70%),
    radial-gradient(360px 240px at 0% 100%, rgba(200, 226, 255, 0.4), transparent 70%);
}

.drawer-head {
  position: relative;
  flex: 0 0 auto;
  min-height: 72px;
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 14px 18px 12px 20px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.7);
}
.head-icon {
  width: 36px;
  height: 36px;
  border-radius: 12px;
  display: grid;
  place-items: center;
  color: var(--primary);
  background: rgba(255, 255, 255, 0.85);
  box-shadow: var(--shadow-1);
  flex: none;
}
.head-icon.green {
  color: #1f9d78;
}
.head-icon.orange {
  color: #c9761f;
}
.head-icon.purple {
  color: var(--purple);
}
.head-text {
  flex: 1;
  min-width: 0;
}
.head-text h2 {
  font-size: 18px;
  font-weight: 700;
  letter-spacing: -0.2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.head-text p {
  font-size: 11.5px;
  color: var(--text-secondary);
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.head-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: none;
}
.close-btn {
  width: 32px;
  height: 32px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  color: var(--text-secondary);
  background: rgba(255, 255, 255, 0.7);
  transition: all 0.16s ease;
}
.close-btn:hover {
  background: #fff;
  color: var(--text-primary);
  box-shadow: var(--shadow-1);
}

.drawer-overview {
  position: relative;
  flex: 0 0 auto;
  padding: 12px 20px 0;
}

.drawer-body {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 16px 20px 20px;
  overscroll-behavior: contain;
}

.drawer-foot {
  position: relative;
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 18px;
  border-top: 1px solid rgba(255, 255, 255, 0.7);
  background: rgba(255, 255, 255, 0.42);
  backdrop-filter: blur(12px);
}

@keyframes panel-in {
  from {
    transform: translateX(28px) scale(0.99);
    opacity: 0;
  }
  to {
    transform: none;
    opacity: 1;
  }
}
@keyframes panel-out {
  from {
    transform: none;
    opacity: 1;
  }
  to {
    transform: translateX(26px);
    opacity: 0;
  }
}
@keyframes overlay-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
@keyframes overlay-out {
  from {
    opacity: 1;
  }
  to {
    opacity: 0;
  }
}
</style>
