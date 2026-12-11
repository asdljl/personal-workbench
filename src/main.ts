import { createApp } from 'vue'
import App from './App.vue'
import { initWorkspace, startClock } from './store/workspace'
import './styles/global.css'

function escapeHtml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function renderBootError(message: string) {
  const mount = document.getElementById('app')
  if (!mount) return
  mount.innerHTML = `
    <div class="boot-error">
      <div class="boot-error-card">
        <h1>本地数据库初始化失败</h1>
        <p>应用没有改动任何数据。请确认磁盘可写后重试；如果问题持续，把下面的信息反馈给开发者。</p>
        <pre>${escapeHtml(message)}</pre>
        <button type="button" data-retry>重新加载</button>
      </div>
    </div>`
  mount.querySelector<HTMLButtonElement>('[data-retry]')?.addEventListener('click', () => location.reload())
}

async function bootstrap() {
  const mount = document.getElementById('app')
  if (!mount) return

  try {
    // 先打开 SQLite 并把数据读进内存，再挂载界面，保证首屏统计就是库里真实数据
    await initWorkspace()
  } catch (err) {
    console.error('[boot] 数据库初始化失败', err)
    renderBootError(err instanceof Error ? err.message : String(err))
    return
  }

  // 启动全局时钟：活动阶段状态、倒计时会随时间自动刷新
  startClock()

  createApp(App).mount(mount)
}

void bootstrap()
