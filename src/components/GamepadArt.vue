<script setup lang="ts">
/** 首页渐变卡片里的装饰手柄插画（纯 SVG，不占素材体积） */
withDefaults(defineProps<{ variant?: 'green' | 'orange' | 'pink'; size?: number }>(), {
  variant: 'green',
  size: 200,
})
</script>

<template>
  <svg
    class="gamepad-art"
    :class="variant"
    :width="size"
    :height="size * 0.72"
    viewBox="0 0 240 172"
    fill="none"
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="pad-body" x1="30" y1="20" x2="210" y2="160" gradientUnits="userSpaceOnUse">
        <stop offset="0" stop-color="#ffffff" stop-opacity="0.62" />
        <stop offset="0.55" stop-color="#ffffff" stop-opacity="0.34" />
        <stop offset="1" stop-color="#ffffff" stop-opacity="0.5" />
      </linearGradient>
      <linearGradient id="pad-shine" x1="60" y1="30" x2="150" y2="120" gradientUnits="userSpaceOnUse">
        <stop offset="0" stop-color="#ffffff" stop-opacity="0.9" />
        <stop offset="1" stop-color="#ffffff" stop-opacity="0" />
      </linearGradient>
      <filter id="pad-blur" x="-20%" y="-20%" width="140%" height="140%">
        <feGaussianBlur stdDeviation="6" />
      </filter>
    </defs>

    <ellipse cx="120" cy="150" rx="78" ry="12" fill="#ffffff" opacity="0.18" filter="url(#pad-blur)" />
    <g transform="rotate(-8 120 90)">
      <path
        d="M74 40h92c22 0 36 14 40 34l10 44c4 18-10 30-26 24l-22-11a29 29 0 0 0-24 0l-16 9a30 30 0 0 1-28 0l-16-9a29 29 0 0 0-24 0l-22 11c-16 6-30-6-26-24l10-44c4-20 18-34 40-34h12Z"
        fill="url(#pad-body)"
        stroke="#ffffff"
        stroke-opacity="0.75"
        stroke-width="1.6"
      />
      <path
        d="M80 46h80c14 0 24 8 28 22l4 14H52l4-14c4-14 14-22 24-22Z"
        fill="url(#pad-shine)"
        opacity="0.55"
      />
      <g opacity="0.9">
        <rect x="84" y="76" width="10" height="34" rx="5" fill="#ffffff" opacity="0.85" />
        <rect x="72" y="88" width="34" height="10" rx="5" fill="#ffffff" opacity="0.85" />
        <circle cx="158" cy="82" r="8" fill="#ffffff" opacity="0.9" />
        <circle cx="176" cy="96" r="8" fill="#ffffff" opacity="0.72" />
        <circle cx="140" cy="96" r="8" fill="#ffffff" opacity="0.6" />
        <circle cx="158" cy="110" r="8" fill="#ffffff" opacity="0.5" />
        <circle cx="118" cy="102" r="5" fill="#ffffff" opacity="0.5" />
        <circle cx="101" cy="120" r="4.5" fill="#ffffff" opacity="0.45" />
      </g>
      <path d="M108 56h24" stroke="#ffffff" stroke-opacity="0.6" stroke-width="3" stroke-linecap="round" />
    </g>
  </svg>
</template>

<style scoped>
.gamepad-art {
  display: block;
  pointer-events: none;
}
</style>
