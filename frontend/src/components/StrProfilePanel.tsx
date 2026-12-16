import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, GitCompareArrows, Trash2, Upload } from 'lucide-react'
import { api } from '../lib/api'
import { useApi } from '../lib/hooks'
import type { Comparison, Sequence } from '../lib/types'
import { fmtDate } from '../lib/format'
import { Btn, ErrorText } from './ui'

const LOCI = ['CSF1PO', 'D3S1358', 'D5S818', 'D7S820', 'D8S1179', 'D13S317', 'D16S539', 'D18S51', 'D21S11', 'FGA',
  'TH01', 'TPOX', 'vWA', 'D1S1656', 'D2S441', 'D2S1338', 'D10S1248', 'D12S391', 'D19S433', 'D22S1045', 'AMEL']

/** STR marker profile of a sequence plus the comparisons it appears in. */
export function StrProfilePanel({ seq, canEdit, onChanged, onOpenComparison }: {
  seq: Sequence; canEdit: boolean; onChanged: (s: Sequence) => void
  onOpenComparison?: (id: string, number: number) => void
}) {
  const file = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { data: comparisons } = useApi<{ results: Comparison[] }>(`/comparisons/?sequence=${seq.id}&limit=50`)
  const profile = seq.str_profile ?? {}
  const has = Object.keys(profile).length > 0

  async function upload(f: File) {
    setBusy(true); setError('')
    const body = new FormData()
    body.append('file', f)
    try { onChanged(await api<Sequence>(`/sequences/${seq.id}/str-profile/`, { method: 'PUT', body })) }
    catch (e) { setError((e as Error).message) } finally { setBusy(false); if (file.current) file.current.value = '' }
  }
  async function clear() {
    if (!confirm('Remove this sequence’s STR profile?')) return
    setBusy(true); setError('')
    try { onChanged(await api<Sequence>(`/sequences/${seq.id}/str-profile/`, { method: 'PUT', json: { profile: {} } })) }
    catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <section aria-label="STR profile" className="mt-7">
      <div className="flex items-baseline gap-4 flex-wrap">
        <h3 className="hdr text-gt-blue text-[19px]">STR Profile</h3>
        <span className="text-[12.5px] text-gt-gray">CODIS 20 core loci + Amelogenin{has ? ` · ${seq.str_profile_source} · ${fmtDate(seq.str_profile_updated_at)}` : ''}</span>
        <div className="ml-auto flex gap-2 no-print">
          <Link to={`/sequences/comparisons/new?left=${seq.id}`}><Btn><GitCompareArrows className="w-3.5 h-3.5 inline mr-1" />Compare with…</Btn></Link>
          {has && <a href={`/api/v1/sequences/${seq.id}/str-profile/?download=1`}><Btn><Download className="w-3.5 h-3.5 inline mr-1" />CSV</Btn></a>}
          {canEdit && <>
            <input ref={file} type="file" accept=".csv,.tsv,.txt" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f) }} />
            <Btn disabled={busy} onClick={() => file.current?.click()}
              title="CSV or TSV with columns: Marker, Allele 1, Allele 2"><Upload className="w-3.5 h-3.5 inline mr-1" />{has ? 'Replace' : 'Upload STR profile'}</Btn>
            {has && <Btn disabled={busy} onClick={clear} aria-label="Remove STR profile"><Trash2 className="w-3.5 h-3.5 inline" /></Btn>}
          </>}
        </div>
      </div>
      <ErrorText>{error}</ErrorText>
      {has ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(118px,1fr))] gap-1.5 mt-2 pl-12 max-w-[1100px]">
          {LOCI.map((l) => (
            <div key={l} className={`border px-2 py-1 ${profile[l] ? 'border-gt-lilac bg-white' : 'border-dashed border-gt-gray/30 bg-tile-tree/40'}`}>
              <div className="text-[11px] font-bold text-gt-gray">{l}</div>
              <div className="font-mono text-[14px]">{profile[l]?.join(', ') ?? <span className="text-gt-gray/60 italic text-[12px]">no call</span>}</div>
            </div>
          ))}
        </div>
      ) : (
        <p className="pl-12 text-[13.5px] italic text-gt-gray/80 mt-1">
          No STR profile on file.{canEdit ? ' Upload a CSV (Marker, Allele 1, Allele 2) to enable marker comparisons.' : ''}
        </p>
      )}
      {!!comparisons?.results.length && (
        <div className="pl-12 mt-3">
          <div className="text-[13px] font-bold mb-1">Comparisons with this sequence</div>
          <ul className="text-[13px] space-y-0.5">
            {comparisons.results.map((c) => (
              <li key={c.id}>
                {onOpenComparison
                  ? <button className="text-gt-blue hover:text-gt-purple font-bold" onClick={() => onOpenComparison(c.id, c.number)}>Comparison No. {c.number}</button>
                  : <Link className="text-gt-blue hover:text-gt-purple font-bold" to={`/sequences/comparisons/${c.id}`}>Comparison No. {c.number}</Link>}
                {' '}· {c.name} · {c.hypothesis_display}{c.share_any ? ` · ${c.share_any} loci sharing` : ''}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
