import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Pencil } from 'lucide-react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import { useApi } from '../lib/hooks'
import { useAuth } from '../lib/auth'
import type { Sequence, ViewerHandle } from '../lib/types'
import { fmtBytes, fmtDate, fmtInt } from '../lib/format'
import { Btn, ErrorText, Field, Modal, Spinner } from '../components/ui'
import { CaseSelect } from '../components/UploadForms'
import { StrProfilePanel } from '../components/StrProfilePanel'

interface Props {
  id: string
  onOpenCase?: (caseId: string, caseNumber: string) => void
  onOpenComparison?: (id: string, number: number) => void
}

interface Region { contig: string; length: number; start: number; end: number; bases: string }
interface Overview { contig: string; length: number; bins: { start: number; gc: number | null; n: number }[] }
interface Preview {
  kind: 'fasta' | 'reads' | 'table' | 'binary' | 'unavailable'
  reads?: { id: string; length: number; sequence: string; mean_quality: number | null }[]
  header?: string[]; rows?: string[][]; meta?: string[]; message?: string
}

// Bands in the mockup's navy/cyan palette. Each base also has a distinct brightness so the
// pattern reads without relying on hue; the text view and legend give the exact letters.
const BASE_COLOR: Record<string, string> = {
  A: '#2fa6d6', C: '#8eeafc', G: '#1667b8', T: '#0b3a86', N: '#1a1052',
}
const WINDOWS = [1_000, 5_000, 20_000, 100_000, 200_000]

function Meta({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="text-[16px] leading-snug"><span className="font-bold">{label}:</span> {children || '—'}</div>
}

function SequenceCanvas({ bases, rows = 7 }: { bases: string; rows?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  // Redraw on resize, including when a hidden spread tab becomes visible.
  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const ro = new ResizeObserver(() => setSize({ w: cv.clientWidth, h: cv.clientHeight }))
    ro.observe(cv)
    return () => ro.disconnect()
  }, [])
  useEffect(() => {
    const cv = ref.current
    if (!cv || !size.w) return
    const { w, h } = size
    const dpr = window.devicePixelRatio || 1
    cv.width = w * dpr; cv.height = h * dpr
    const ctx = cv.getContext('2d')!
    ctx.scale(dpr, dpr)
    ctx.fillStyle = '#1a1052'
    ctx.fillRect(0, 0, w, h)
    if (!bases) return
    const perRow = Math.ceil(bases.length / rows)
    const rowH = h / rows
    for (let r = 0; r < rows; r++) {
      const chunk = bases.slice(r * perRow, (r + 1) * perRow)
      if (!chunk) break
      const bw = w / perRow
      const y = r * rowH + rowH * 0.12
      const bh = rowH * 0.76
      // When bases are narrower than a pixel, bucket them and blend so detail isn't lost.
      if (bw < 1) {
        const px = Math.floor(w)
        for (let x = 0; x < px; x++) {
          const s = Math.floor((x / px) * chunk.length), e = Math.max(s + 1, Math.floor(((x + 1) / px) * chunk.length))
          let gc = 0, n = 0, tot = 0
          for (let i = s; i < e; i++) { const b = chunk[i]; tot++; if (b === 'G' || b === 'C') gc++; else if (b === 'N') n++ }
          if (n === tot) continue
          const f = gc / Math.max(1, tot - n)
          const light = 25 + f * 55
          ctx.fillStyle = `hsl(${200 - f * 10}, 85%, ${light}%)`
          ctx.fillRect(x, y, 1, bh)
        }
      } else {
        for (let i = 0; i < chunk.length; i++) {
          const b = chunk[i]
          if (b === 'N') continue
          ctx.fillStyle = BASE_COLOR[b] ?? '#5b5b9b'
          ctx.fillRect(i * bw, y, Math.max(bw - (bw > 4 ? 0.6 : 0), 0.8), bh)
        }
      }
    }
    const g = ctx.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, 'rgba(255,255,255,0.06)'); g.addColorStop(1, 'rgba(0,0,0,0.12)')
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h)
  }, [bases, rows, size])
  return <canvas ref={ref} className="w-full h-[420px] block" role="img"
    aria-label={`Visualized sequence, ${bases.length} bases. Exact bases are listed in the text view below.`} />
}

function OverviewStrip({ ov, start, end, onJump }: { ov: Overview; start: number; end: number; onJump: (pos: number) => void }) {
  const max = ov.length
  return (
    <div className="mt-2">
      <div className="flex justify-between text-[11px] text-gt-gray/80 link-caps">
        <span>GC content across {ov.contig} (click to jump)</span>
        <span>{fmtInt(max)} bp</span>
      </div>
      <div className="relative h-10 flex items-end bg-[#f3f1f6] cursor-crosshair border border-gt-lilac"
        onClick={(e) => {
          const r = (e.currentTarget as HTMLDivElement).getBoundingClientRect()
          onJump(Math.floor(((e.clientX - r.left) / r.width) * max))
        }}>
        {ov.bins.map((b, i) => (
          <div key={i} className="flex-1" title={`${fmtInt(b.start + 1)}: GC ${b.gc === null ? 'n/a' : Math.round(b.gc * 100) + '%'}, N ${Math.round(b.n * 100)}%`}
            style={{ height: b.gc === null ? '100%' : `${Math.max(4, b.gc * 100)}%`, background: b.gc === null ? '#d9d4de' : '#005fa9', opacity: b.gc === null ? 1 : 0.35 + (b.gc ?? 0) * 0.65 }} />
        ))}
        <div className="absolute top-0 bottom-0 border-x-2 border-gt-red bg-gt-red/15 pointer-events-none"
          style={{ left: `${(start / max) * 100}%`, width: `max(3px, ${((end - start) / max) * 100}%)` }} />
      </div>
    </div>
  )
}

function TextView({ region }: { region: Region }) {
  const show = region.bases.slice(0, 6000)
  const lines: string[] = []
  for (let i = 0; i < show.length; i += 60) lines.push(show.slice(i, i + 60))
  return (
    <details className="mt-3">
      <summary className="cursor-pointer link-caps text-[12px] text-gt-blue">Text view ({fmtInt(show.length)} of {fmtInt(region.bases.length)} bases)</summary>
      <pre className="font-mono text-[12px] leading-5 mt-2 max-h-[340px] overflow-auto bg-[#fafafa] border border-gt-lilac p-3">
        {lines.map((l, i) => (
          <div key={i}>
            <span className="text-gt-gray/50 select-none inline-block w-28 text-right pr-3">{fmtInt(region.start + i * 60 + 1)}</span>
            {l.match(/.{1,10}/g)?.join(' ')}
          </div>
        ))}
      </pre>
    </details>
  )
}

function FastaBrowser({ seq }: { seq: Sequence }) {
  const [contigs, setContigs] = useState<{ name: string; length: number }[]>([])
  const [contig, setContig] = useState('')
  const [start, setStart] = useState(0)
  const [win, setWin] = useState(5_000)
  const [region, setRegion] = useState<Region | null>(null)
  const [ov, setOv] = useState<Overview | null>(null)
  const [posInput, setPosInput] = useState('1')
  const [error, setError] = useState('')
  const length = contigs.find((c) => c.name === contig)?.length ?? 0

  useEffect(() => {
    api<{ contigs: { name: string; length: number }[] }>(`/sequences/${seq.id}/contigs/`).then((d) => {
      setContigs(d.contigs)
      const first = d.contigs[0]
      if (first) {
        setContig(first.name)
        // start somewhere informative (middle) rather than in telomere repeats / N gaps
        setStart(Math.max(0, Math.floor(first.length / 2) - 2500))
      }
    })
  }, [seq.id])

  useEffect(() => {
    if (!contig) return
    setOv(null)
    api<Overview>(`/sequences/${seq.id}/overview/?contig=${encodeURIComponent(contig)}&bins=300`).then(setOv).catch(() => {})
  }, [seq.id, contig])

  const load = useCallback(() => {
    if (!contig) return
    setError('')
    api<Region>(`/sequences/${seq.id}/region/?contig=${encodeURIComponent(contig)}&start=${start}&end=${start + win}`)
      .then((r) => { setRegion(r); setPosInput(String(r.start + 1)) })
      .catch((e) => setError(e.message))
  }, [seq.id, contig, start, win])
  useEffect(() => { load() }, [load])

  const clamp = (p: number) => Math.max(0, Math.min(p, Math.max(0, length - win)))
  const gc = region ? (() => {
    let g = 0, n = 0
    for (const b of region.bases) { if (b === 'G' || b === 'C') g++; else if (b === 'N') n++ }
    const acgt = region.bases.length - n
    return { gc: acgt ? (g / acgt) * 100 : 0, n: (n / region.bases.length) * 100 }
  })() : null

  return (
    <div>
      <div className="no-print flex items-center gap-2 flex-wrap mb-2 text-[13px]">
        <label className="flex items-center gap-1.5"><span className="link-caps text-[11.5px] font-bold">Contig</span>
          <select className="field" value={contig} onChange={(e) => {
            const c = contigs.find((x) => x.name === e.target.value)
            setContig(e.target.value); setStart(c ? Math.max(0, Math.floor(c.length / 2) - win / 2) : 0)
          }}>
            {contigs.map((c) => <option key={c.name} value={c.name}>{c.name} ({fmtInt(c.length)} bp)</option>)}
          </select>
        </label>
        <form className="flex items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); const p = parseInt(posInput.replace(/,/g, ''), 10); if (!isNaN(p)) setStart(clamp(p - 1)) }}>
          <span className="link-caps text-[11.5px] font-bold">Position</span>
          <input className="field w-36" value={posInput} onChange={(e) => setPosInput(e.target.value)} aria-label="Start position (1-based)" />
          <Btn type="submit">Go</Btn>
        </form>
        <label className="flex items-center gap-1.5"><span className="link-caps text-[11.5px] font-bold">Window</span>
          <select className="field" value={win} onChange={(e) => setWin(Number(e.target.value))}>
            {WINDOWS.map((w) => <option key={w} value={w}>{fmtInt(w)} bp</option>)}
          </select>
        </label>
        <div className="flex items-center ml-auto">
          <button className="p-1.5 hover:text-gt-blue" aria-label="Start of contig" onClick={() => setStart(0)}><ChevronsLeft className="w-5 h-5" /></button>
          <button className="p-1.5 hover:text-gt-blue" aria-label="Previous window" onClick={() => setStart((s) => clamp(s - win))}><ChevronLeft className="w-5 h-5" /></button>
          <button className="p-1.5 hover:text-gt-blue" aria-label="Next window" onClick={() => setStart((s) => clamp(s + win))}><ChevronRight className="w-5 h-5" /></button>
          <button className="p-1.5 hover:text-gt-blue" aria-label="End of contig" onClick={() => setStart(clamp(length))}><ChevronsRight className="w-5 h-5" /></button>
        </div>
      </div>
      <ErrorText>{error}</ErrorText>
      <SequenceCanvas bases={region?.bases ?? ''} />
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 mt-2 text-[12px]">
        {region && <span className="font-bold">{region.contig}:{fmtInt(region.start + 1)}–{fmtInt(region.end)}</span>}
        {gc && <span>GC {gc.gc.toFixed(1)}% · N {gc.n.toFixed(1)}%</span>}
        <span className="flex items-center gap-3" aria-label="Legend">
          {(['A', 'C', 'G', 'T'] as const).map((b) => (
            <span key={b} className="flex items-center gap-1"><span className="inline-block w-3 h-3 border border-black/20" style={{ background: BASE_COLOR[b] }} />{b}</span>
          ))}
          <span className="flex items-center gap-1"><span className="inline-block w-3 h-3" style={{ background: BASE_COLOR.N }} />N / gap</span>
          {win > 20_000 && <span className="italic text-gt-gray/70">wide windows blend bases: brighter = higher GC</span>}
        </span>
      </div>
      {ov && region && <OverviewStrip ov={ov} start={region.start} end={region.end} onJump={(p) => setStart(clamp(p - win / 2))} />}
      {region && <TextView region={region} />}
    </div>
  )
}

function PreviewPanel({ seq }: { seq: Sequence }) {
  const { data } = useApi<Preview>(`/sequences/${seq.id}/preview/`)
  if (!data) return <Spinner />
  if (data.kind === 'reads') return (
    <table className="w-full text-[12px]"><thead><tr className="bg-gt-lilac/70 text-left">
      <th className="px-2 py-1">Read</th><th className="px-2">Length</th><th className="px-2">Mean Q</th><th className="px-2">Sequence (first 300 bp)</th></tr></thead>
      <tbody>{data.reads?.map((r) => (
        <tr key={r.id} className="border-b border-gt-lilac align-top"><td className="px-2 py-1">{r.id}</td><td className="px-2">{r.length}</td>
          <td className="px-2">{r.mean_quality}</td><td className="px-2 font-mono break-all">{r.sequence}</td></tr>))}</tbody></table>
  )
  if (data.kind === 'table') return (
    <div className="overflow-auto max-h-[480px]">
      {!!data.meta?.length && <pre className="text-[11px] text-gt-gray/70 mb-2">{data.meta.join('\n')}</pre>}
      <table className="text-[12px] w-full"><thead><tr className="bg-gt-lilac/70 text-left">{data.header?.map((h, i) => <th key={i} className="px-2 py-1">{h}</th>)}</tr></thead>
        <tbody>{data.rows?.map((r, i) => <tr key={i} className="border-b border-gt-lilac">{r.map((c, j) => <td key={j} className="px-2 py-0.5">{c}</td>)}</tr>)}</tbody></table>
    </div>
  )
  return <p className="italic p-6 bg-[#f6f5f8]">{data.message ?? 'Preview unavailable.'}</p>
}

function EditSequenceModal({ seq, onClose, onSaved }: { seq: Sequence; onClose: () => void; onSaved: (s: Sequence) => void }) {
  const [f, setF] = useState({
    subject_first_name: seq.subject_first_name, subject_last_name: seq.subject_last_name, case: seq.case ?? '',
    blood_type: seq.blood_type, dna_type: seq.dna_type,
    collection_date: seq.collection_date ?? '', received_date: seq.received_date ?? '', reference_build: seq.reference_build, details: seq.details,
  })
  const [error, setError] = useState('')
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((p) => ({ ...p, [k]: e.target.value }))
  async function save() {
    try {
      const body = { ...f, case: f.case || null, collection_date: f.collection_date || null, received_date: f.received_date || null }
      onSaved(await api<Sequence>(`/sequences/${seq.id}/`, { method: 'PATCH', json: body }))
    } catch (e) { setError((e as Error).message) }
  }
  return (
    <Modal title={`Edit Sequence No. ${seq.number}`} onClose={onClose} wide
      footer={<><Btn variant="ghost" onClick={onClose}>Cancel</Btn><Btn variant="primary" onClick={save}>Save</Btn></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Subject first name"><input className="field" value={f.subject_first_name} onChange={set('subject_first_name')} /></Field>
        <Field label="Subject last name"><input className="field" value={f.subject_last_name} onChange={set('subject_last_name')} /></Field>
        <Field label="Case"><CaseSelect value={f.case} onChange={(v) => setF((p) => ({ ...p, case: v }))} /></Field>
        <Field label="CODIS Specimen ID">
          <input className="field bg-gt-lilac/40" disabled value={seq.codis_specimen_id || 'Assigned automatically'}
            title="Assigned automatically from the collection date, case number and subject initials. Updates when the case, collection date or subject name changes." />
        </Field>
        <Field label="Blood type"><input className="field" value={f.blood_type} onChange={set('blood_type')} /></Field>
        <Field label="DNA type"><input className="field" value={f.dna_type} onChange={set('dna_type')} /></Field>
        <Field label="Sample collection date"><input type="date" className="field" value={f.collection_date} onChange={set('collection_date')} /></Field>
        <Field label="Date received"><input type="date" className="field" value={f.received_date} onChange={set('received_date')} /></Field>
        <Field label="Reference build"><input className="field" value={f.reference_build} onChange={set('reference_build')} /></Field>
        <div className="col-span-2"><Field label="Sequence data details"><textarea className="field h-28" value={f.details} onChange={set('details')} /></Field></div>
      </div>
      <ErrorText>{error}</ErrorText>
    </Modal>
  )
}

const SequenceViewer = forwardRef<ViewerHandle, Props>(function SequenceViewer({ id, onOpenCase, onOpenComparison }, ref) {
  const { user } = useAuth()
  const { data: seq, error, reload, setData } = useApi<Sequence>(`/sequences/${id}/`)
  const [editing, setEditing] = useState(false)
  useImperativeHandle(ref, () => ({ isDirty: () => false, save: async () => {} }))

  // poll while indexing
  useEffect(() => {
    if (!seq || !['pending', 'running'].includes(seq.index_status)) return
    const t = setInterval(() => api<Sequence>(`/sequences/${id}/`).then(setData), 2000)
    return () => clearInterval(t)
  }, [seq, id, setData])

  if (error) return <ErrorText>{error}</ErrorText>
  if (!seq) return <Spinner />
  const canEdit = user?.is_manager || seq.created_by_name === user?.username

  return (
    <div className="px-14 py-5">
      <div className="flex gap-x-9 gap-y-2 flex-wrap items-start">
        <div>
          <Meta label="Sequence NO">{seq.number}</Meta>
          <Meta label="Subject">{[seq.subject_first_name, seq.subject_last_name].filter(Boolean).join(' ') || seq.title}</Meta>
          <Meta label="Sample Collection Date">{fmtDate(seq.collection_date)}</Meta>
          <Meta label="Date Received">{fmtDate(seq.received_date)}</Meta>
        </div>
        <div>
          <Meta label="CODIS Specimen ID">{seq.codis_specimen_id}</Meta>
          <Meta label="Case NO">{seq.case && seq.case_number ? (
            onOpenCase
              ? <button className="text-gt-blue font-bold hover:text-gt-purple" onClick={() => onOpenCase(seq.case!, seq.case_number!)}>{seq.case_number}</button>
              : <Link className="text-gt-blue font-bold hover:text-gt-purple" to={`/cases/${seq.case}`}>{seq.case_number}</Link>
          ) : null}</Meta>
          <Meta label="Blood Type">{seq.blood_type}</Meta>
          <Meta label="DNA Type">{seq.dna_type}</Meta>
        </div>
        <div className="ml-auto flex flex-col items-end gap-1">
          {seq.is_synthetic && <span className="link-caps text-[11px] bg-tile-case text-tile-case-text px-2 py-0.5">Synthetic demo data</span>}
          {seq.is_reference_sample && <span className="link-caps text-[11px] bg-tile-seq text-gt-blue px-2 py-0.5">Public reference sample</span>}
          {canEdit && <Btn className="no-print" onClick={() => setEditing(true)}><Pencil className="w-3.5 h-3.5 inline mr-1" />Edit details</Btn>}
        </div>
      </div>

      <div className="mt-4">
        {seq.format === 'fasta' && !seq.compressed ? (
          seq.index_status === 'ready' ? <FastaBrowser seq={seq} /> :
          seq.index_status === 'failed' ? <ErrorText>Indexing failed: {seq.index_error}</ErrorText> : (
            <div className="h-[420px] bg-[#1a1052] text-white flex flex-col items-center justify-center gap-3">
              <p className="hdr tracking-[0.2em] text-[20px]">Validating &amp; indexing sequence…</p>
              <div className="w-1/2 h-2 bg-white/20"><div className="h-2 bg-[#8eeafc]" style={{ width: `${Math.round(seq.index_progress * 100)}%` }} /></div>
              <p className="text-[12px] opacity-80">{Math.round(seq.index_progress * 100)}% of {fmtBytes(seq.file_size)}</p>
            </div>
          )
        ) : <PreviewPanel seq={seq} />}
      </div>

      <StrProfilePanel seq={seq} canEdit={!!canEdit} onChanged={setData} onOpenComparison={onOpenComparison} />

      <h3 className="hdr text-gt-blue text-[19px] mt-7 mb-2">Sequence Data Details</h3>
      <div className="pl-12 text-[14.5px] space-y-3">
        {seq.details ? seq.details.split(/\n{2,}/).map((p, i) => <p key={i} className="whitespace-pre-line">{p}</p>) : <p className="italic text-gt-gray/70">No details recorded.</p>}
        <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-0.5 text-[13px] mt-4">
          <dt className="font-bold">Format</dt><dd>{seq.format_display}{seq.compressed ? ' (gzip)' : ''}</dd>
          <dt className="font-bold">File</dt><dd>{seq.original_filename} · {fmtBytes(seq.file_size)}</dd>
          <dt className="font-bold">Reference build</dt><dd>{seq.reference_build || '—'}</dd>
          {seq.format === 'fasta' && <><dt className="font-bold">Contigs / bases</dt><dd>{seq.contig_count} / {fmtInt(seq.total_bases)}</dd></>}
          <dt className="font-bold">SHA-256</dt><dd className="font-mono text-[12px] break-all">{seq.sha256 || 'computing…'}</dd>
          <dt className="font-bold">Uploaded</dt><dd>{fmtDate(seq.created_at)} by {seq.created_by_name || 'system'}</dd>
        </dl>
      </div>
      {editing && <EditSequenceModal seq={seq} onClose={() => setEditing(false)} onSaved={(s) => { setData(s); setEditing(false); reload() }} />}
    </div>
  )
})

export default SequenceViewer
