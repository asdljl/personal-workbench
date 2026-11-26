<script setup lang="ts">
import { computed } from 'vue'
import type { DisplayStatus } from '../store/workspace'
import { statusMeta } from '../store/workspace'

const props = defineProps<{ status: DisplayStatus | string; dot?: boolean }>()

const map: Record<string, { label: string; tone: string }> = {
  todo: { label: '待开始', tone: 'gray' },
  doing: { label: '进行中', tone: 'blue' },
  done: { label: '已完成', tone: 'green' },
  cancelled: { label: '已取消', tone: 'gray' },
  overdue: { label: '已逾期', tone: 'red' },
  planning: { label: '筹备中', tone: 'purple' },
  ongoing: { label: '进行中', tone: 'green' },
  ended: { label: '已结束', tone: 'gray' },
  archived: { label: '已归档', tone: 'gray' },
  active: { label: '运营中', tone: 'green' },
}

const meta = computed(() => {
  const fixed = map[props.status]
  if (fixed) return fixed
  // 配置中心自定义的活动状态
  return statusMeta(String(props.status))
})
</script>

<template>
  <span class="badge" :class="`badge-${meta.tone}`">
    <span v-if="dot" class="badge-dot" />
    {{ meta.label }}
  </span>
</template>
