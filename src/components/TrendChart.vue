<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    values: number[]
    labels: string[]
    color?: string
    showArea?: boolean
    height?: number
  }>(),
  { color: '#ffffff', showArea: true, height: 90 },
)

const W = 320
const H = 88
const PAD = 8

const points = computed(() => {
  const values = props.values.length ? props.values : [0]
  const max = Math.max(...values, 1)
  const step = values.length > 1 ? (W - PAD * 2) / (values.length - 1) : 0
  return values.map((v, i) => [PAD + i * step, H - PAD - (v / max) * (H - PAD * 2)] as [number, number])
})

/** Catmull-Rom 转三次贝塞尔，得到平滑曲线 */
const linePath = computed(() => {
  const p = points.value
  if (p.length < 2) return ''
  let d = `M ${p[0][0]},${p[0][1]}`
  for (let i = 0; i < p.length - 1; i++) {
    const p0 = p[i - 1] ?? p[i]
    const p1 = p[i]
    const p2 = p[i + 1]
    const p3 = p[i + 2] ?? p2
    const c1x = p1[0] + (p2[0] - p0[0]) / 6
    const c1y = p1[1] + (p2[1] - p0[1]) / 6
    const c2x = p2[0] - (p3[0] - p1[0]) / 6
    const c2y = p2[1] - (p3[1] - p1[1]) / 6
    d += ` C ${c1x},${c1y} ${c2x},${c2y} ${p2[0]},${p2[1]}`
  }
  return d
})

const areaPath = computed(() => {
  const p = points.value
  if (!p.length) return ''
  return `${linePath.value} L ${p[p.length - 1][0]},${H} L ${p[0][0]},${H} Z`
})

const last = computed(() => points.value[points.value.length - 1])
</script>

<template>
  <svg class="trend" :viewBox="`0 0 ${W} ${H}`" preserveAspectRatio="none" :style="{ height: height + 'px' }" aria-hidden="true">
    <defs>
      <linearGradient :id="`area-${color.replace('#', '')}`" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" :stop-color="color" stop-opacity="0.38" />
        <stop offset="1" :stop-color="color" stop-opacity="0" />
      </linearGradient>
    </defs>
    <path v-if="showArea" :d="areaPath" :fill="`url(#area-${color.replace('#', '')})`" />
    <path :d="linePath" :stroke="color" stroke-opacity="0.95" stroke-width="2.4" fill="none" stroke-linecap="round" />
    <circle v-if="last" :cx="last[0]" :cy="last[1]" r="3.6" :fill="color" />
    <circle v-if="last" :cx="last[0]" :cy="last[1]" r="6.4" :fill="color" fill-opacity="0.28" />
  </svg>
</template>

<style scoped>
.trend {
  display: block;
  width: 100%;
  overflow: visible;
}
</style>
