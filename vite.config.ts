import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// Tauri 开发时固定端口，供 tauri.conf.json 的 devUrl 使用
export default defineConfig({
  plugins: [vue()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: '127.0.0.1',
    watch: {
      ignored: ['**/src-tauri/**'],
    },
  },
  envPrefix: ['VITE_', 'TAURI_'],
  build: {
    target: 'chrome110',
    sourcemap: false,
  },
})
