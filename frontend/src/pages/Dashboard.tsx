import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Search } from 'lucide-react'
import { useApi, useDebounced } from '../lib/hooks'
import type { Kind, RecordRef } from '../lib/types'
import { recordPath } from '../lib/format'
import { RecentTiles } from '../components/Records'
import { Spinner } from '../components/ui'

const KIND_LABEL: Record<Kind, string> = { case: 'Cases', sequence: 'Sequences', tree: 'Trees', spread: 'Spreads', note: 'Notes', comparison: 'Comparisons' }
const KIND_COLOR: Record<Kind, string> = { case: 'text-tile-case-text', sequence: 'text-gt-blue', tree: 'text-gt-gray', spread: 'text-gt-purple', note: 'text-[#222]', comparison: 'text-tile-cmp-text' }

export default function Dashboard() {
  const [q, setQ] = useState('')
  const dq = useDebounced(q.trim(), 300)
  const { data, loading } = useApi<{ results: RecordRef[] }>(dq ? `/search/?q=${encodeURIComponent(dq)}` : null)
  const groups = (['case', 'sequence', 'comparison', 'tree', 'spread', 'note'] as Kind[])
    .map((k) => ({ kind: k, rows: data?.results.filter((r) => r.kind === k) ?? [] }))
    .filter((g) => g.rows.length)

  return (
    <div className="px-8 py-6">
      <RecentTiles />
      <div className="flex items-center gap-2 mt-11 max-w-[1210px] pl-6">
        <label htmlFor="db-search" className="hdr text-gt-blue text-[20px] whitespace-nowrap flex items-center gap-1.5"><Search className="w-5 h-5 shrink-0" aria-hidden="true" />Search database:</label>
        <input id="db-search" className="field flex-1 !py-1" value={q} onChange={(e) => setQ(e.target.value)}
          placeholder="Case number, sequence ID, tree ID, spread ID, last name, first name…" />
      </div>
      <div className="max-w-[1210px] pl-6 mt-5" aria-live="polite">
        {dq && loading && <Spinner label="Searching…" />}
        {dq && data && !groups.length && <p className="italic text-gt-gray/70 pl-2">No records match “{dq}”.</p>}
        {groups.map((g) => (
          <section key={g.kind} className="mb-5">
            <h3 className={`link-caps font-bold text-[13px] mb-1 ${KIND_COLOR[g.kind]}`}>{KIND_LABEL[g.kind]} ({g.rows.length})</h3>
            <ul className="divide-y divide-gt-lilac border-y border-gt-lilac">
              {g.rows.map((r) => (
                <li key={r.id}>
                  <Link to={recordPath(r.kind, r.id)} className="flex gap-6 px-3 py-1.5 hover:bg-tile-seq">
                    <span className="link-caps font-bold text-[12.5px] w-48 shrink-0">{r.label}</span>
                    <span className="flex-1">{r.title}</span>
                    <span className="text-[12px] text-gt-gray/70">{r.subtitle}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}
