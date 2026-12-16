// Small fetch wrapper: same-origin session auth with Django CSRF protection.

export class ApiError extends Error {
  status: number
  data: unknown
  constructor(status: number, data: unknown, message: string) {
    super(message)
    this.status = status
    this.data = data
  }
}

function cookie(name: string): string {
  const m = document.cookie.match(new RegExp('(^|; )' + name + '=([^;]*)'))
  return m ? decodeURIComponent(m[2]) : ''
}

export async function ensureCsrf() {
  if (!cookie('csrftoken')) await fetch('/api/v1/auth/csrf/', { credentials: 'same-origin' })
}

function errorMessage(data: unknown, status: number): string {
  if (data && typeof data === 'object') {
    const d = data as Record<string, unknown>
    if (typeof d.detail === 'string') return d.detail
    const parts: string[] = []
    for (const [k, v] of Object.entries(d)) {
      const msg = Array.isArray(v) ? v.join(' ') : typeof v === 'string' ? v : JSON.stringify(v)
      parts.push(k === 'non_field_errors' ? msg : `${k}: ${msg}`)
    }
    if (parts.length) return parts.join(' · ')
  }
  return `Request failed (${status})`
}

export let onUnauthorized: () => void = () => {}
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn
}

export async function api<T = unknown>(path: string, opts: RequestInit & { json?: unknown } = {}): Promise<T> {
  const method = (opts.method ?? 'GET').toUpperCase()
  const headers: Record<string, string> = { Accept: 'application/json', ...(opts.headers as Record<string, string>) }
  let body = opts.body
  if (opts.json !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(opts.json)
  }
  if (method !== 'GET' && method !== 'HEAD') {
    await ensureCsrf()
    headers['X-CSRFToken'] = cookie('csrftoken')
  }
  const res = await fetch(`/api/v1${path}`, { ...opts, method, headers, body, credentials: 'same-origin' })
  if (res.status === 204) return undefined as T
  const text = await res.text()
  const data = text ? (() => { try { return JSON.parse(text) } catch { return text } })() : undefined
  if (!res.ok) {
    if ((res.status === 401 || res.status === 403) && path !== '/auth/login/' &&
        typeof data === 'object' && data && String((data as { detail?: string }).detail ?? '').includes('credentials')) {
      onUnauthorized()
    }
    throw new ApiError(res.status, data, errorMessage(data, res.status))
  }
  return data as T
}

export function upload<T = unknown>(path: string, form: FormData, onProgress?: (fraction: number) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    ensureCsrf().then(() => {
      const xhr = new XMLHttpRequest()
      xhr.open('POST', `/api/v1${path}`)
      xhr.withCredentials = true
      xhr.setRequestHeader('X-CSRFToken', cookie('csrftoken'))
      xhr.setRequestHeader('Accept', 'application/json')
      xhr.upload.onprogress = (e) => { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total) }
      xhr.onload = () => {
        let data: unknown
        try { data = JSON.parse(xhr.responseText) } catch { data = xhr.responseText }
        if (xhr.status >= 200 && xhr.status < 300) resolve(data as T)
        else reject(new ApiError(xhr.status, data, errorMessage(data, xhr.status)))
      }
      xhr.onerror = () => reject(new ApiError(0, null, 'Network error during upload.'))
      xhr.send(form)
    })
  })
}

export interface Page<T> { count: number; results: T[] }
