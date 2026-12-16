import type { Kind } from './types'

export function fmtDate(iso?: string | null): string {
  if (!iso) return ''
  const d = iso.length === 10 ? new Date(iso + 'T00:00:00') : new Date(iso)
  if (isNaN(d.getTime())) return ''
  return d.toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' })
}

export function fmtBytes(n: number): string {
  if (!n) return '0 B'
  const u = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024)))
  return `${(n / 1024 ** i).toFixed(i ? 1 : 0)} ${u[i]}`
}

export function fmtInt(n: number): string {
  return n.toLocaleString('en-US')
}

export const kindRoute: Record<Kind, string> = {
  case: '/cases',
  sequence: '/sequences',
  tree: '/trees',
  note: '/notes',
  spread: '/spreads',
  comparison: '/sequences/comparisons',
}

export function recordPath(kind: Kind, id: string) {
  return `${kindRoute[kind]}/${id}`
}

export function uid(): string {
  return crypto.randomUUID()
}
