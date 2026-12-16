import { useRef, useState } from 'react'
import { api } from '../lib/api'
import type { Report, SpreadTab } from '../lib/types'
import { Btn, ErrorText, Modal } from './ui'

/** Preview a compiled PDF; print it, download it, or add it to the print spool. */
export function PdfPreview({ report, onClose }: { report: Report; onClose: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [status, setStatus] = useState(report.status)
  const url = `/api/v1/reports/${report.id}/pdf/`
  async function spool() {
    const r = await api<Report>(`/reports/${report.id}/spool/`, { method: 'POST', json: { status: 'spooled' } })
    setStatus(r.status)
  }
  return (
    <Modal title={`Print preview · ${report.title}`} onClose={onClose} wide="xl"
      footer={<>
        <span className="mr-auto text-[12px] text-gt-gray/80 self-center">
          {report.page_count} pages · SHA-256 {report.sha256.slice(0, 16)}…
        </span>
        <Btn onClick={() => frame.current?.contentWindow?.print()}>Print</Btn>
        <a href={url} target="_blank" rel="noreferrer"><Btn>Open in new window</Btn></a>
        <Btn variant="primary" disabled={status !== 'draft'} onClick={spool}>
          {status === 'draft' ? 'Add to spool' : 'In print spool ✓'}
        </Btn>
      </>}>
      <iframe ref={frame} src={url} title="PDF preview" className="w-full h-[70vh] border border-gt-lilac" />
    </Modal>
  )
}

/** Choose (via checkbox) which spread tabs to compile into a PDF. */
export function PrintTabsDialog({ tabs, title, spreadId, dirtyTabIds, onClose, onCompiled }: {
  tabs: SpreadTab[]; title: string; spreadId?: string; dirtyTabIds: string[]
  onClose: () => void; onCompiled: (r: Report) => void
}) {
  const printable = tabs.filter((t) => t.type !== 'blank' && t.ref)
  const [chosen, setChosen] = useState<Set<string>>(new Set(printable.map((t) => t.id)))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const toggle = (id: string) => setChosen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })

  async function compile() {
    setBusy(true); setError('')
    try {
      const r = await api<Report>('/reports/compile/', {
        method: 'POST',
        json: { title, spread: spreadId ?? null, tabs: printable.filter((t) => chosen.has(t.id)) },
      })
      onCompiled(r)
    } catch (e) { setError((e as Error).message); setBusy(false) }
  }

  return (
    <Modal title="Print spread" onClose={onClose}
      footer={<>
        <Btn variant="ghost" onClick={onClose}>Cancel</Btn>
        <Btn variant="primary" disabled={busy || chosen.size === 0} onClick={compile}>{busy ? 'Compiling…' : 'Create PDF'}</Btn>
      </>}>
      <p className="mb-3">Choose the tabs to include in the PDF:</p>
      {printable.length === 0 && <p className="italic">This spread has no tabs with saved content yet.</p>}
      <ul className="space-y-1.5">
        {printable.map((t) => (
          <li key={t.id}>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={chosen.has(t.id)} onChange={() => toggle(t.id)} />
              <span className="link-caps text-[13px]">{t.title}</span>
              {dirtyTabIds.includes(t.id) && <span className="text-[11px] text-gt-red">(unsaved changes not included)</span>}
            </label>
          </li>
        ))}
      </ul>
      <ErrorText>{error}</ErrorText>
    </Modal>
  )
}
