import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api'

/** GET a resource; re-fetches when `path` changes. `null` path skips. */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const seq = useRef(0)

  const reload = useCallback(() => {
    if (!path) { setData(null); return }
    const n = ++seq.current
    setLoading(true)
    api<T>(path)
      .then((d) => { if (n === seq.current) { setData(d); setError(null) } })
      .catch((e) => { if (n === seq.current) setError(e.message) })
      .finally(() => { if (n === seq.current) setLoading(false) })
  }, [path])

  useEffect(() => { reload() }, [reload])
  return { data, error, loading, reload, setData }
}

export function useDebounced<T>(value: T, ms = 250) {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

export function useNow(intervalMs = 15000) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), intervalMs)
    return () => clearInterval(t)
  }, [intervalMs])
  return now
}

/** Warn before leaving the page with unsaved work. */
export function useBeforeUnload(active: boolean) {
  useEffect(() => {
    if (!active) return
    const h = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [active])
}
