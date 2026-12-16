import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Dna, FileText, FolderOpen, GitCompareArrows, Layers, Network, Search, type LucideIcon } from 'lucide-react'
import { useApi, useDebounced } from '../lib/hooks'
import type { Kind, RecordRef } from '../lib/types'
import { fmtDate, recordPath } from '../lib/format'
import { Modal, Spinner } from './ui'

const tileStyle: Record<Kind, { bg: string; text: string; accent: string; Icon: LucideIcon }> = {
  case: { bg: 'bg-tile-case', text: 'text-tile-case-text', accent: 'border-l-tile-case-text', Icon: FolderOpen },
  sequence: { bg: 'bg-tile-seq', text: 'text-gt-blue', accent: 'border-l-gt-blue', Icon: Dna },
  tree: { bg: 'bg-tile-tree', text: 'text-gt-gray', accent: 'border-l-gt-gray', Icon: Network },
  note: { bg: 'bg-tile-note', text: 'text-[#222]', accent: 'border-l-[#6e6e6e]', Icon: FileText },
  spread: { bg: 'bg-tile-spread', text: 'text-gt-purple', accent: 'border-l-gt-purple', Icon: Layers },
  comparison: { bg: 'bg-tile-cmp', text: 'text-tile-cmp-text', accent: 'border-l-tile-cmp-text', Icon: GitCompareArrows },
}

export function Tile({ r, onOpen }: { r: RecordRef; onOpen?: (r: RecordRef) => void }) {
  const s = tileStyle[r.kind]
  const { Icon } = s
  const inner = (
    <>
      {/* Oversized watermark icon, bottom-right */}
      <Icon aria-hidden="true" strokeWidth={1.25}
        className={`pointer-events-none absolute -right-3 -bottom-4 w-[78px] h-[78px] ${s.text} opacity-[0.09] transition-transform duration-300 motion-safe:group-hover:scale-110 motion-safe:group-hover:-rotate-6`} />
      <div className={`relative flex items-center gap-1.5 font-bold link-caps text-[15.5px] ${s.text}`}>
        <Icon aria-hidden="true" className="w-4 h-4 shrink-0" />
        <span className="truncate">{r.label}</span>
      </div>
      <div className="relative pl-3 text-[16px] text-gt-gray truncate">{r.title || '—'}</div>
      <div className="relative pl-3 text-[13px] italic text-gt-gray/90 tracking-wide truncate">
        {r.accessed_at ? `Accessed ${fmtDate(r.accessed_at)}` : r.updated_at ? `Updated ${fmtDate(r.updated_at)}` : r.subtitle}
      </div>
    </>
  )
  const cls = `group relative block ${s.bg} bg-linear-to-br from-white/70 via-white/10 to-transparent px-3 py-2 w-full h-[87px] border-l-4 ${s.accent} rounded-r-sm shadow-sm ring-1 ring-black/5 hover:shadow-md hover:ring-black/15 motion-safe:hover:-translate-y-0.5 transition-all duration-200 text-left overflow-hidden`
  return onOpen
    ? <button className={cls} onClick={() => onOpen(r)}>{inner}</button>
    : <Link className={cls} to={recordPath(r.kind, r.id)}>{inner}</Link>
}

export function RecentTiles({ kind, title = 'Recent Files', onOpen, refreshKey }: {
  kind?: Kind; title?: string; onOpen?: (r: RecordRef) => void; refreshKey?: number
}) {
  const { data, loading, reload } = useApi<RecordRef[]>(`/recent/?limit=8${kind ? `&kind=${kind}` : ''}`)
  useEffect(() => { if (refreshKey) reload() }, [refreshKey, reload])
  return (
    <section aria-label={title} className="max-w-[1190px]">
      <h2 className="hdr text-gt-blue text-[20px] border-b-2 border-gt-gray pb-0.5 mb-4">{title}</h2>
      {loading && !data ? <Spinner /> : data && data.length ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(225px,1fr))] gap-x-10 gap-y-5 px-4">
          {data.map((r) => <Tile key={`${r.kind}-${r.id}`} r={r} onOpen={onOpen} />)}
        </div>
      ) : <p className="italic text-gt-gray/70 px-4">Nothing opened yet.</p>}
      <div className="border-b-2 border-gt-gray mt-7" />
    </section>
  )
}

/** Searchable list for one record type, backed by the list endpoint's ?search=. */
export function SearchableList<T extends { id: string }>({ endpoint, placeholder, columns, onOpen, label, query = '', refreshKey, emptyText = 'No matches.' }: {
  endpoint: string
  placeholder: string
  label: string
  columns: { head: string; cell: (row: T) => React.ReactNode; className?: string; noOpen?: boolean }[]
  onOpen?: (row: T) => void
  query?: string
  refreshKey?: number
  emptyText?: string
}) {
  const [q, setQ] = useState('')
  const dq = useDebounced(q)
  const { data, loading, reload } = useApi<{ results: T[]; count: number }>(
    `${endpoint}?limit=100${query}${dq ? `&search=${encodeURIComponent(dq)}` : ''}`,
  )
  useEffect(() => { if (refreshKey) reload() }, [refreshKey, reload])
  return (
    <section className="max-w-[1190px] mt-8">
      <div className="flex items-center gap-3 mb-3">
        <label htmlFor={`search-${endpoint}`} className="hdr text-gt-blue text-[18px] whitespace-nowrap flex items-center gap-1.5"><Search className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />{label}</label>
        <input id={`search-${endpoint}`} className="field flex-1" placeholder={placeholder} value={q}
          onChange={(e) => setQ(e.target.value)} />
      </div>
      <table className="w-full text-[13.5px] border-collapse">
        <thead>
          <tr className="text-left bg-gt-lilac/70">
            {columns.map((c) => <th key={c.head} className={`link-caps text-[11.5px] font-bold px-3 py-1.5 ${c.className ?? ''}`}>{c.head}</th>)}
          </tr>
        </thead>
        <tbody>
          {data?.results.map((row) => (
            <tr key={row.id} tabIndex={onOpen ? 0 : undefined} onClick={() => onOpen?.(row)}
              onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) onOpen?.(row) }}
              className={`border-b border-gt-lilac ${onOpen ? 'hover:bg-tile-seq cursor-pointer focus:bg-tile-seq' : ''}`}>
              {columns.map((c) => (
                <td key={c.head} className={`px-3 py-1.5 ${c.className ?? ''}`}
                  onClick={c.noOpen ? (e) => e.stopPropagation() : undefined}>{c.cell(row)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {loading && !data && <Spinner />}
      {data && data.results.length === 0 && <p className="italic text-gt-gray/70 p-3">{emptyText}</p>}
    </section>
  )
}

/** Modal to choose an existing record (used by ADD > … and Open … actions). */
export function RecordPicker({ kind, title, onPick, onClose }: {
  kind: Kind; title: string; onPick: (r: RecordRef) => void; onClose: () => void
}) {
  const [q, setQ] = useState('')
  const dq = useDebounced(q)
  const endpoint = { case: '/cases/', sequence: '/sequences/', tree: '/trees/', note: '/notes/', spread: '/spreads/', comparison: '/comparisons/' }[kind]
  const { data, loading } = useApi<{ results: Record<string, unknown>[] }>(
    `${endpoint}?limit=100${dq ? `&search=${encodeURIComponent(dq)}` : ''}`,
  )
  const describe = (o: Record<string, unknown>): RecordRef => {
    const id = String(o.id)
    switch (kind) {
      case 'case': return { kind, id, label: `Case No. ${o.case_number}`, title: String(o.subject_display || o.title || ''), subtitle: String(o.title ?? '') }
      case 'sequence': return { kind, id, label: `Sequence No. ${o.number}`, title: String(o.subject_display ?? ''), subtitle: String(o.format_display ?? '') }
      case 'tree': return { kind, id, label: `Tree No. ${o.number}`, title: String(o.name ?? ''), subtitle: `${o.member_count ?? 0} members` }
      case 'note': return { kind, id, label: `Note ${o.number}`, title: String(o.title ?? ''), subtitle: o.case_number ? `Case ${o.case_number}` : '' }
      case 'comparison': return { kind, id, label: `Comparison No. ${o.number}`, title: String(o.name ?? ''), subtitle: String(o.hypothesis_display ?? '') }
      default: return { kind, id, label: `Spread No. ${o.number}`, title: String(o.name ?? ''), subtitle: '' }
    }
  }
  return (
    <Modal title={title} onClose={onClose} wide>
      <input className="field w-full mb-3" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
      {loading && !data && <Spinner />}
      <ul className="max-h-[55vh] overflow-auto divide-y divide-gt-lilac">
        {data?.results.map((o) => {
          const r = describe(o)
          return (
            <li key={r.id}>
              <button className="w-full text-left px-3 py-2 hover:bg-tile-seq flex gap-4 items-baseline" onClick={() => onPick(r)}>
                <span className="link-caps font-bold text-[12.5px] w-44 shrink-0">{r.label}</span>
                <span className="flex-1 truncate">{r.title}</span>
                <span className="text-[12px] text-gt-gray/70">{r.subtitle}</span>
              </button>
            </li>
          )
        })}
      </ul>
      {data && data.results.length === 0 && <p className="italic p-3">No matches.</p>}
    </Modal>
  )
}
