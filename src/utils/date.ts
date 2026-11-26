/** 时间工具：内部统一存 ISO 字符串（含时区），展示统一按设备本地时区。 */

const pad = (n: number) => String(n).padStart(2, '0')

export const nowISO = () => new Date().toISOString()
export const now = () => new Date()

export function startOfDay(d: Date | string): Date {
  const date = typeof d === 'string' ? new Date(d) : new Date(d.getTime())
  date.setHours(0, 0, 0, 0)
  return date
}

export function endOfDay(d: Date | string): Date {
  const date = typeof d === 'string' ? new Date(d) : new Date(d.getTime())
  date.setHours(23, 59, 59, 999)
  return date
}

export function addDays(d: Date | string, days: number): Date {
  const date = typeof d === 'string' ? new Date(d) : new Date(d.getTime())
  date.setDate(date.getDate() + days)
  return date
}

export function sameDay(a: Date | string | null, b: Date | string | null): boolean {
  if (!a || !b) return false
  const da = new Date(a)
  const db = new Date(b)
  return da.getFullYear() === db.getFullYear() && da.getMonth() === db.getMonth() && da.getDate() === db.getDate()
}

export const isToday = (d: Date | string | null) => (d ? sameDay(d, new Date()) : false)

/** 2026-11-25 */
export function dateKey(d: Date | string): string {
  const date = new Date(d)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** 11月25日 */
export function formatDate(d: Date | string | null, fallback = '未设置'): string {
  if (!d) return fallback
  const date = new Date(d)
  if (Number.isNaN(date.getTime())) return fallback
  return `${date.getMonth() + 1}月${date.getDate()}日`
}

/** 2026年11月25日 */
export function formatFullDate(d: Date | string | null, fallback = '未设置'): string {
  if (!d) return fallback
  const date = new Date(d)
  if (Number.isNaN(date.getTime())) return fallback
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`
}

/** 14:00 */
export function formatTime(d: Date | string | null, fallback = ''): string {
  if (!d) return fallback
  const date = new Date(d)
  if (Number.isNaN(date.getTime())) return fallback
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** 11月25日 14:00 */
export function formatDateTime(d: Date | string | null, fallback = '未设置'): string {
  if (!d) return fallback
  return `${formatDate(d)} ${formatTime(d)}`
}

/** 相对今天的自然语言：今天 / 明天 / 昨天 / 3天后 / 已逾期 2 天 */
export function formatRelativeDay(d: Date | string | null): string {
  if (!d) return '未设置'
  const diff = Math.round((startOfDay(d).getTime() - startOfDay(new Date()).getTime()) / 86400000)
  if (diff === 0) return '今天'
  if (diff === 1) return '明天'
  if (diff === -1) return '昨天'
  if (diff > 1) return `${diff} 天后`
  return `已过 ${Math.abs(diff)} 天`
}

/** 时间区间：11月15日 - 11月30日 */
export function formatRange(start: string | null, end: string | null): string {
  if (!start && !end) return '未设置时间'
  if (start && !end) return `${formatDate(start)} 起`
  if (!start && end) return `截止 ${formatDate(end)}`
  return `${formatDate(start)} - ${formatDate(end)}`
}

/** ISO -> <input type="datetime-local"> 需要的本地值 */
export function toLocalInput(d: string | null): string {
  if (!d) return ''
  const date = new Date(d)
  if (Number.isNaN(date.getTime())) return ''
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** 本地输入值 -> ISO；空值返回 null */
export function fromLocalInput(v: string): string | null {
  if (!v) return null
  const date = new Date(v)
  if (Number.isNaN(date.getTime())) return null
  return date.toISOString()
}

/** 判断一个时间点是否落在 [start, end] 内（用于“进行中活动”） */
export function inRange(target: Date, start: string | null, end: string | null): boolean {
  if (start && target.getTime() < new Date(start).getTime()) return false
  if (end && target.getTime() > new Date(end).getTime()) return false
  return true
}

export function hoursBetween(from: Date, to: Date): number {
  return (to.getTime() - from.getTime()) / 3600000
}

/** 生成月份日历矩阵（周一开始），用于首页提醒日历 */
export function monthMatrix(year: number, month: number): Date[][] {
  const first = new Date(year, month, 1)
  const offset = (first.getDay() + 6) % 7
  const start = addDays(first, -offset)
  const weeks: Date[][] = []
  for (let w = 0; w < 6; w++) {
    const row: Date[] = []
    for (let d = 0; d < 7; d++) row.push(addDays(start, w * 7 + d))
    weeks.push(row)
  }
  return weeks
}

/** 根据当前时间给出问候语 */
export function greeting(date = new Date()): string {
  const h = date.getHours()
  if (h < 6) return '夜深了'
  if (h < 11) return '早上好'
  if (h < 14) return '中午好'
  if (h < 18) return '下午好'
  return '晚上好'
}

export function weekdayCN(date = new Date()): string {
  return ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'][date.getDay()]
}
