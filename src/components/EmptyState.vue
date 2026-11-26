<script setup lang="ts">
withDefaults(defineProps<{ title?: string; desc?: string; icon?: string; compact?: boolean }>(), {
  title: '暂无数据',
  desc: '',
  icon: 'sparkle',
  compact: false,
})
</script>

<template>
  <div class="empty" :class="{ compact }">
    <div class="empty-icon">
      <slot name="icon">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
          <path d="M8 12h8M12 8v8" opacity="0.45" />
        </svg>
      </slot>
    </div>
    <div class="empty-title">{{ title }}</div>
    <p v-if="desc" class="empty-desc">{{ desc }}</p>
    <slot />
  </div>
</template>

<style scoped>
.empty.compact {
  padding: 24px 12px;
  gap: 6px;
}
.empty.compact .empty-icon {
  width: 40px;
  height: 40px;
  border-radius: 14px;
}
</style>
