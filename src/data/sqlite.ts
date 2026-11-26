import type SqlDatabase from '@tauri-apps/plugin-sql'

/**
 * SQLite 访问层：只在 Tauri 运行时加载插件（浏览器预览不引入），
 * 数据库文件固定在应用配置目录下的 workbench.db，schema 由 Rust 侧迁移创建。
 */

export const SQLITE_URL = 'sqlite:workbench.db'

let connection: SqlDatabase | null = null

export const isTauriRuntime = () =>
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window

export async function getSqlite(): Promise<SqlDatabase | null> {
  if (!isTauriRuntime()) return null
  if (connection) return connection
  const { default: Database } = await import('@tauri-apps/plugin-sql')
  connection = await Database.load(SQLITE_URL)
  return connection
}
