import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'

export default function Login() {
  const { user, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const from = (location.state as { from?: string } | null)?.from ?? '/'
  if (user) return <Navigate to={from} replace />

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError('')
    try { await login(username, password); navigate(from, { replace: true }) }
    catch (err) { setError((err as Error).message) }
    finally { setBusy(false) }
  }

  return (
    <div className="min-h-full bg-white flex items-center justify-center p-6">
      <div className="w-[380px]">
        <img src="/logo.png" alt="GeneThread" className="w-[320px] mx-auto mb-8" />
        <form onSubmit={submit} className="bg-white border-2 border-gt-sky shadow-[0_8px_30px_rgba(0,95,169,0.12)] px-8 pt-7 pb-8 flex flex-col gap-4" aria-label="Sign in">
          <h1 className="hdr text-center text-gt-blue text-[22px]">Sign in</h1>
          <label className="flex flex-col gap-1">
            <span className="link-caps text-[12px] font-bold">Username</span>
            <input className="field !py-2" autoComplete="username" autoFocus value={username} onChange={(e) => setUsername(e.target.value)} required />
          </label>
          <label className="flex flex-col gap-1">
            <span className="link-caps text-[12px] font-bold">Password</span>
            <input className="field !py-2" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
          {error && <p role="alert" className="text-gt-red text-[13px]">{error}</p>}
          <button type="submit" disabled={busy}
            className="mt-2 hdr text-[17px] tracking-[0.2em] text-white py-2.5 bg-gradient-to-r from-gt-purple to-gt-blue hover:from-[#653480] hover:to-[#004c88] shadow-md transition-all">
            {busy ? 'Signing in…' : 'Log in'}
          </button>
        </form>
        <p className="text-center text-[11px] text-gt-gray/70 mt-5 link-caps tracking-[0.12em]">Forensic Genetic Intelligence</p>
      </div>
    </div>
  )
}
