<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    name: string
    size?: number | string
    stroke?: number
  }>(),
  { size: 18, stroke: 1.7 },
)

const paths: Record<string, string> = {
  dashboard:
    '<rect x="3" y="3" width="7.5" height="7.5" rx="2.2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2.2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2.2"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2.2"/>',
  gamepad:
    '<path d="M7.5 8.5h9a4.5 4.5 0 0 1 4.4 3.6l.6 3a3 3 0 0 1-5.3 2.4l-1-1.2a1.5 1.5 0 0 0-1.1-.5h-4.2a1.5 1.5 0 0 0-1.1.5l-1 1.2a3 3 0 0 1-5.3-2.4l.6-3A4.5 4.5 0 0 1 7.5 8.5Z"/><path d="M8 11.5v3M6.5 13h3"/><circle cx="16" cy="12.4" r="0.9" fill="currentColor" stroke="none"/><circle cx="18" cy="14.2" r="0.9" fill="currentColor" stroke="none"/>',
  calendar:
    '<rect x="3.2" y="5" width="17.6" height="16" rx="4"/><path d="M3.2 10h17.6M8 3v4M16 3v4"/><path d="M8 14.5h.01M12 14.5h.01M16 14.5h.01M8 17.8h.01M12 17.8h.01"/>',
  tasks:
    '<rect x="3.5" y="4" width="17" height="16.5" rx="4"/><path d="M7.5 9.5l1.6 1.6 3-3M7.5 15.5l1.6 1.6 3-3M14.5 10h3M14.5 16h3"/>',
  bell:
    '<path d="M18 9a6 6 0 1 0-12 0c0 4-1.6 5.2-2.2 5.9-.3.4 0 1.1.5 1.1h15.4c.6 0 .8-.7.5-1.1C19.6 14.2 18 13 18 9Z"/><path d="M9.5 19a2.6 2.6 0 0 0 5 0"/>',
  settings:
    '<circle cx="12" cy="12" r="3.2"/><path d="M19.4 14.6a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.9 2.9l-.1-.1a1.7 1.7 0 0 0-2.9 1.2v.2a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.9l.1-.1a1.7 1.7 0 0 0-1.2-2.9H2.8a2 2 0 1 1 0-4h.2a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h.1a1.7 1.7 0 0 0 1-1.5V2.8a2 2 0 1 1 4 0v.2a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.9 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v.1a1.7 1.7 0 0 0 1.5 1h.2a2 2 0 1 1 0 4h-.2a1.7 1.7 0 0 0-1.5 1Z"/>',
  search: '<circle cx="11" cy="11" r="6.4"/><path d="M16 16l4 4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  clock: '<circle cx="12" cy="12" r="8.6"/><path d="M12 7.4V12l3 1.8"/>',
  chevronLeft: '<path d="M14.5 5.5 8 12l6.5 6.5"/>',
  chevronRight: '<path d="M9.5 5.5 16 12l-6.5 6.5"/>',
  chevronDown: '<path d="M5.5 9 12 15.5 18.5 9"/>',
  arrowRight: '<path d="M4 12h15M13 6l6 6-6 6"/>',
  more: '<circle cx="5.5" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="18.5" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
  check: '<path d="M4.5 12.5 9 17l10.5-10.5"/>',
  play: '<path d="M8 5.5v13l11-6.5-11-6.5Z"/>',
  flag: '<path d="M6 21V4M6 4.6c4-2.2 8 2.2 12 0v8c-4 2.2-8-2.2-12 0"/>',
  layers: '<path d="M12 3.5 21 8l-9 4.5L3 8l9-4.5Z"/><path d="M3 12.2 12 16.7l9-4.5M3 16.4 12 20.9l9-4.5"/>',
  folder: '<path d="M3.5 7.5A2.5 2.5 0 0 1 6 5h3.2a2 2 0 0 1 1.6.8l1 1.3H18a2.5 2.5 0 0 1 2.5 2.5v7A2.5 2.5 0 0 1 18 19.1H6a2.5 2.5 0 0 1-2.5-2.5v-9Z"/>',
  sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.1"/><circle cx="9" cy="17" r="2.1"/>',
  edit: '<path d="M4 20h4l10-10a2.8 2.8 0 0 0-4-4L4 16v4Z"/><path d="M13.5 6.5 17.5 10.5"/>',
  trash: '<path d="M4.5 7h15M9.5 7V5.2A1.7 1.7 0 0 1 11.2 3.5h1.6A1.7 1.7 0 0 1 14.5 5.2V7M6.5 7l.8 12a2 2 0 0 0 2 1.9h5.4a2 2 0 0 0 2-1.9l.8-12"/>',
  archive: '<rect x="3.5" y="4" width="17" height="4.5" rx="1.6"/><path d="M5 8.5V19a1.8 1.8 0 0 0 1.8 1.8h10.4A1.8 1.8 0 0 0 19 19V8.5M10 12.5h4"/>',
  external: '<path d="M14 4h6v6M20 4l-8.5 8.5"/><path d="M18 14v4.5A2.5 2.5 0 0 1 15.5 21h-9A2.5 2.5 0 0 1 4 18.5v-9A2.5 2.5 0 0 1 6.5 7H11"/>',
  alert: '<path d="M12 4.2 21 19.5H3L12 4.2Z"/><path d="M12 9.8v4.4M12 17.2h.01"/>',
  user: '<circle cx="12" cy="8.4" r="3.9"/><path d="M4.8 20.2a7.2 7.2 0 0 1 14.4 0"/>',
  filter: '<path d="M4 5.5h16l-6.2 7.3v6L10.2 21v-8.2L4 5.5Z"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>',
  sparkle: '<path d="M12 3.5l1.8 4.9 4.9 1.8-4.9 1.8L12 16.9l-1.8-4.9L5.3 10.2l4.9-1.8L12 3.5Z"/><path d="M18.5 16.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2Z"/>',
  refresh: '<path d="M20 11.5A8 8 0 0 0 6.3 6.8L4 9"/><path d="M4 4.5V9h4.5"/><path d="M4 12.5A8 8 0 0 0 17.7 17.2L20 15"/><path d="M20 19.5V15h-4.5"/>',
  download: '<path d="M12 3.5v11M7.5 10.5 12 15l4.5-4.5"/><path d="M4.5 17v1.5A2.5 2.5 0 0 0 7 21h10a2.5 2.5 0 0 0 2.5-2.5V17"/>',
  upload: '<path d="M12 15.5v-11M7.5 8.5 12 4l4.5 4.5"/><path d="M4.5 17v1.5A2.5 2.5 0 0 0 7 21h10a2.5 2.5 0 0 0 2.5-2.5V17"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.4"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/>',
  link: '<path d="M10.5 13.5a3.5 3.5 0 0 0 5 0l2.5-2.5a3.5 3.5 0 0 0-5-5l-1.2 1.2"/><path d="M13.5 10.5a3.5 3.5 0 0 0-5 0L6 13a3.5 3.5 0 0 0 5 5l1.2-1.2"/>',
  info: '<circle cx="12" cy="12" r="8.6"/><path d="M12 11v5.2M12 8.2h.01"/>',
  stagger: '<path d="M4 6h7M4 12h11M4 18h16"/>',
}

const content = computed(() => paths[props.name] ?? paths.info)
</script>

<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    :stroke-width="stroke"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    v-html="content"
  />
</template>
