import { useState } from 'react'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useApi } from '../lib/hooks'
import type { Report } from '../lib/types'
import { fmtDate } from '../lib/format'
import { PdfPreview } from '../components/Printing'
import { Btn, ErrorText, SectionTitle } from '../components/ui'

interface PwRequest { id: string; reason: string; status: string; created_at: string; resolved_at: string | null }
interface AuditEvent { id: number; timestamp: string; actor: string; action: string; resource_type: string; resource_id: string }

export default function Settings() {
  const { user } = useAuth()
  const requests = useApi<{ results: PwRequest[] } | PwRequest[]>('/auth/password-requests/')
  const spool = useApi<{ results: Report[] }>('/reports/?limit=50')
  const audit = useApi<{ chain_intact: boolean; events: AuditEvent[] }>(user?.is_manager ? '/audit/?limit=40' : null)
  const [reason, setReason] = useState('')
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<Report | null>(null)
  if (!user) return null
  const reqList = Array.isArray(requests.data) ? requests.data : requests.data?.results ?? []
  const pending = reqList.some((r) => r.status === 'pending')

  async function requestChange(e: React.FormEvent) {
    e.preventDefault()
    setError(''); setMsg('')
    try {
      await api('/auth/password-requests/', { method: 'POST', json: { reason } })
      setReason(''); setMsg('Request sent. A site manager will set a new password and contact you.'); requests.reload()
    } catch (err) { setError((err as Error).message) }
  }
  async function markPrinted(r: Report) {
    await api(`/reports/${r.id}/spool/`, { method: 'POST', json: { status: 'printed' } }); spool.reload()
  }

  return (
    <div className="px-8 py-6 max-w-[1100px]">
      <SectionTitle>Account Information</SectionTitle>
      <dl className="grid grid-cols-[180px_1fr] gap-y-1.5 text-[14px] pl-4 mb-10">
        <dt className="font-bold">Name</dt><dd>{user.first_name} {user.last_name}</dd>
        <dt className="font-bold">Username</dt><dd>{user.username}</dd>
        <dt className="font-bold">Email</dt><dd>{user.email || '—'}</dd>
        <dt className="font-bold">Role</dt><dd>{user.is_manager ? 'Site Manager (universal permissions)' : 'User'}</dd>
        <dt className="font-bold">Member since</dt><dd>{fmtDate(user.date_joined)}</dd>
        <dt className="font-bold">Last login</dt><dd>{user.last_login ? new Date(user.last_login).toLocaleString() : '—'}</dd>
      </dl>

      <SectionTitle>Password Change</SectionTitle>
      <form onSubmit={requestChange} className="pl-4 mb-4 flex flex-col gap-2 max-w-[640px]">
        <label className="text-[13px]">Request a password change from a site manager. Optionally add a reason.</label>
        <textarea className="field h-20" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (optional)" />
        <div><Btn variant="primary" type="submit" disabled={pending}>{pending ? 'Request pending' : 'Request password change'}</Btn></div>
        {msg && <p role="status" className="text-gt-blue text-[13px]">{msg}</p>}
        <ErrorText>{error}</ErrorText>
      </form>
      {reqList.length > 0 && (
        <ul className="pl-4 mb-10 text-[13px] space-y-0.5">
          {reqList.map((r) => <li key={r.id}>{fmtDate(r.created_at)}: <span className="capitalize font-bold">{r.status}</span>{r.reason ? ` (${r.reason})` : ''}</li>)}
        </ul>
      )}

      <SectionTitle>Print Spool</SectionTitle>
      <table className="w-full text-[13px] mb-10">
        <thead><tr className="bg-gt-lilac/70 text-left"><th className="px-3 py-1.5">Report</th><th className="px-3">Pages</th><th className="px-3">Status</th><th className="px-3">Created</th><th className="px-3"></th></tr></thead>
        <tbody>
          {spool.data?.results.map((r) => (
            <tr key={r.id} className="border-b border-gt-lilac">
              <td className="px-3 py-1.5">{r.title}</td><td className="px-3">{r.page_count}</td>
              <td className="px-3">{{ draft: 'Preview only', spooled: 'In spool', printed: 'Printed' }[r.status]}</td>
              <td className="px-3">{fmtDate(r.created_at)} {user.is_manager ? `· ${r.created_by_name}` : ''}</td>
              <td className="px-3 text-right space-x-2 whitespace-nowrap">
                <Btn onClick={() => setPreview(r)}>Open</Btn>
                {r.status === 'spooled' && <Btn onClick={() => markPrinted(r)}>Mark printed</Btn>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {spool.data?.results.length === 0 && <p className="italic pl-4 -mt-8 mb-10">No reports yet. Print a tab or spread to create one.</p>}

      {user.is_manager && (
        <>
          <SectionTitle right={<a href="/admin/" className="link-caps text-[12px] text-gt-blue hover:text-gt-purple">Open site administration →</a>}>Site Manager</SectionTitle>
          <p className="pl-4 text-[13px] mb-3">
            Manage users, roles and password requests in site administration. Audit chain:{' '}
            {audit.data ? (audit.data.chain_intact ? <b className="text-gt-blue">intact ✓</b> : <b className="text-gt-red">BROKEN: investigate</b>) : '…'}
          </p>
          <div className="max-h-[360px] overflow-auto border border-gt-lilac">
            <table className="w-full text-[12px]">
              <thead className="sticky top-0 bg-gt-lilac"><tr className="text-left"><th className="px-2 py-1">Time</th><th className="px-2">User</th><th className="px-2">Action</th><th className="px-2">Resource</th></tr></thead>
              <tbody>{audit.data?.events.map((e) => (
                <tr key={e.id} className="border-b border-gt-lilac/70"><td className="px-2 py-0.5 whitespace-nowrap">{new Date(e.timestamp).toLocaleString()}</td>
                  <td className="px-2">{e.actor || 'system'}</td><td className="px-2">{e.action}</td><td className="px-2">{e.resource_type} {e.resource_id.slice(0, 8)}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </>
      )}
      {preview && <PdfPreview report={preview} onClose={() => { setPreview(null); spool.reload() }} />}
    </div>
  )
}
