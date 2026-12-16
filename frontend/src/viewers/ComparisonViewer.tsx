import { forwardRef, useEffect, useImperativeHandle, useState } from 'react'
import { Link } from 'react-router-dom'
import { RefreshCw } from 'lucide-react'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useApi } from '../lib/hooks'
import { fmtDate, fmtInt } from '../lib/format'
import { HYPOTHESES } from '../lib/types'
import type { Comparison, ComparisonResult, ComparisonSide, Hypothesis, LocusResult, LocusState, PositionContig, ViewerHandle } from '../lib/types'
import { Btn, ErrorText, Spinner } from '../components/ui'

const STATE: Record<LocusState, { label: string; color: string; text: string }> = {
  match: { label: 'Same genotype', color: '#764095', text: '#ffffff' },
  partial: { label: 'Shares 1 allele', color: '#bfa3d1', text: '#2b1a38' },
  none: { label: 'No shared allele', color: '#e9c4cb', text: '#7a1023' },
  missing: { label: 'Missing (not compared)', color: '#ececec', text: '#6b6b6b' },
}
const A_COLOR = '#005fa9'
const B_COLOR = '#9a001c'
const SHARED = '#764095'

const OUTCOME: Record<string, { label: string; cls: string }> = {
  not_excluded: { label: 'Not excluded', cls: 'bg-[#efe6f5] border-gt-purple text-gt-purple' },
  excluded: { label: 'Excluded', cls: 'bg-[#f7e5e8] border-gt-red text-gt-red' },
  inconclusive: { label: 'Inconclusive', cls: 'bg-[#fbf1e0] border-[#b06a00] text-[#8a5300]' },
  descriptive: { label: 'Descriptive', cls: 'bg-tile-seq border-gt-blue text-gt-blue' },
  not_comparable: { label: 'Not comparable', cls: 'bg-tile-tree border-gt-gray text-gt-gray' },
}

function SideCard({ label, color, side, onOpenSequence }: {
  label: string; color: string; side?: ComparisonSide; onOpenSequence?: (id: string, number: number) => void
}) {
  if (!side) return null
  const seqLink = onOpenSequence
    ? <button className="text-gt-blue font-bold hover:text-gt-purple" onClick={() => onOpenSequence(side.id, side.number)}>Sequence No. {side.number}</button>
    : <Link className="text-gt-blue font-bold hover:text-gt-purple" to={`/sequences/${side.id}`}>Sequence No. {side.number}</Link>
  return (
    <div className="flex-1 min-w-[260px] border border-gt-lilac bg-white">
      <div className="px-3 py-1 text-white link-caps text-[12px] font-bold" style={{ background: color }}>{label}</div>
      <div className="px-3 py-2 text-[13.5px] leading-6">
        <div>{seqLink}</div>
        <div className="hdr text-[17px]">{side.subject_display || '—'}</div>
        <div><span className="font-bold">CODIS Specimen ID:</span> {side.codis_specimen_id || '—'}</div>
        <div><span className="font-bold">Case:</span> {side.case_number ?? '—'} · <span className="font-bold">DNA type:</span> {side.dna_type || '—'}</div>
        <div><span className="font-bold">Collected:</span> {fmtDate(side.collection_date)}</div>
        <div className="text-[12px] text-gt-gray/80 italic">{side.str_profile_source ? `STR profile: ${side.str_profile_source}` : 'No STR profile on file'}</div>
      </div>
    </div>
  )
}

function SummaryBar({ loci }: { loci: LocusResult[] }) {
  const auto = loci.filter((l) => !l.sex_marker)
  const order: LocusState[] = ['match', 'partial', 'none', 'missing']
  const counts = order.map((s) => ({ s, n: auto.filter((l) => l.state === s).length }))
  return (
    <div>
      <div className="flex h-5 w-full border border-gt-gray/30" role="img"
        aria-label={counts.map((c) => `${STATE[c.s].label}: ${c.n}`).join(', ')}>
        {counts.filter((c) => c.n).map((c) => (
          <div key={c.s} title={`${STATE[c.s].label}: ${c.n}`} style={{ width: `${(c.n / auto.length) * 100}%`, background: STATE[c.s].color }}
            className="text-[11px] font-bold flex items-center justify-center">
            <span style={{ color: STATE[c.s].text }}>{c.n}</span>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-1 mt-1.5 text-[12px]">
        {counts.map((c) => (
          <span key={c.s} className="flex items-center gap-1.5">
            <span className="inline-block w-3 h-3 border border-gt-gray/30" style={{ background: STATE[c.s].color }} />
            {STATE[c.s].label}: <b>{c.n}</b>
          </span>
        ))}
      </div>
    </div>
  )
}

/** One locus on an allele ladder: sample A above the line, sample B below, shared alleles joined. */
function Ladder({ l }: { l: LocusResult }) {
  const W = 420, H = 46, PAD = 14
  if (l.sex_marker) {
    const box = (v: string, x: number, y: number, c: string, on: boolean) => (
      <g key={`${v}${x}${y}`}>
        <rect x={x} y={y} width={22} height={14} rx={2} fill={on ? c : '#fff'} stroke={c} />
        <text x={x + 11} y={y + 11} fontSize={10} textAnchor="middle" fill={on ? '#fff' : c} fontWeight="bold">{v}</text>
      </g>
    )
    return (
      <svg width={W} height={H} className="block" aria-label={`AMEL: A ${l.left.join('/') || 'missing'}, B ${l.right.join('/') || 'missing'}`}>
        {l.left.map((v, i) => box(v, PAD + i * 28, 3, A_COLOR, l.shared.includes(v)))}
        {l.right.map((v, i) => box(v, PAD + i * 28, 28, B_COLOR, l.shared.includes(v)))}
        <text x={PAD + 70} y={27} fontSize={11} fill="#515151">Sex marker (not counted in tests)</text>
      </svg>
    )
  }
  const [lo, hi] = l.range ?? [0, 1]
  const x = (v: string) => PAD + ((parseFloat(v) - lo) / Math.max(1, hi - lo)) * (W - 2 * PAD)
  const ticks: number[] = []
  for (let i = lo; i <= hi; i++) ticks.push(i)
  const dot = (v: string, y: number, color: string, homo: boolean) => {
    const shared = l.shared.includes(v)
    return (
      <g key={`${v}-${y}`}>
        <circle cx={x(v)} cy={y} r={5.5} fill={shared ? SHARED : '#fff'} stroke={shared ? SHARED : color} strokeWidth={2} />
        {homo && <circle cx={x(v)} cy={y} r={8.5} fill="none" stroke={shared ? SHARED : color} strokeWidth={1} />}
      </g>
    )
  }
  const uniq = (a: string[]) => [...new Set(a)]
  return (
    <svg width={W} height={H} className="block" role="img"
      aria-label={`${l.locus}: A ${l.left.join(', ') || 'missing'}; B ${l.right.join(', ') || 'missing'}; shared ${l.shared.join(', ') || 'none'}`}>
      <line x1={PAD} x2={W - PAD} y1={H / 2} y2={H / 2} stroke="#c9c2cf" />
      {ticks.map((t) => (
        <line key={t} x1={x(String(t))} x2={x(String(t))} y1={H / 2 - 3} y2={H / 2 + 3} stroke="#c9c2cf" />
      ))}
      <text x={2} y={H / 2 + 3.5} fontSize={9} fill="#8a8a8a">{lo}</text>
      <text x={W - 2} y={H / 2 + 3.5} fontSize={9} fill="#8a8a8a" textAnchor="end">{hi}</text>
      {l.shared.map((v) => <line key={`s${v}`} x1={x(v)} x2={x(v)} y1={11} y2={H - 11} stroke={SHARED} strokeWidth={3} opacity={0.55} />)}
      {uniq(l.left).map((v) => dot(v, 11, A_COLOR, l.left.length === 2 && l.left[0] === l.left[1]))}
      {uniq(l.right).map((v) => dot(v, H - 11, B_COLOR, l.right.length === 2 && l.right[0] === l.right[1]))}
    </svg>
  )
}

function StrPanel({ r }: { r: ComparisonResult['str'] }) {
  const s = r.summary
  const a = r.assessment
  const o = OUTCOME[a.outcome] ?? OUTCOME.descriptive
  return (
    <section aria-label="STR marker comparison">
      <h3 className="hdr text-gt-blue text-[19px] mb-2">STR Marker Comparison <span className="text-[13px] text-gt-gray font-normal not-italic">· {s.panel}</span></h3>
      <div className={`border-l-4 px-4 py-2 mb-3 ${o.cls}`}>
        <div className="link-caps font-bold text-[13px]">{o.label}{a.test !== 'none' ? ` · ${a.test}` : ''}</div>
        <p className="text-[13.5px] text-[#222] mt-0.5">{a.statement}</p>
      </div>
      {r.available ? (
        <>
          <p className="text-[13.5px] mb-2">
            <b>{s.share_any}</b> of <b>{s.compared_loci}</b> compared loci share at least one allele ·{' '}
            <b>{s.alleles_shared}</b> of {s.alleles_compared} alleles shared
            {s.missing_loci ? <> · <b>{s.missing_loci}</b> loci missing in one sample (not counted)</> : null}
          </p>
          <SummaryBar loci={r.loci} />
          <div className="flex gap-5 items-center text-[12px] mt-3 mb-1">
            <span className="flex items-center gap-1.5"><svg width={14} height={14}><circle cx={7} cy={7} r={5} fill="#fff" stroke={A_COLOR} strokeWidth={2} /></svg>Sample A allele</span>
            <span className="flex items-center gap-1.5"><svg width={14} height={14}><circle cx={7} cy={7} r={5} fill="#fff" stroke={B_COLOR} strokeWidth={2} /></svg>Sample B allele</span>
            <span className="flex items-center gap-1.5"><svg width={14} height={14}><circle cx={7} cy={7} r={5} fill={SHARED} /></svg>Shared allele</span>
            <span className="flex items-center gap-1.5"><svg width={20} height={20}><circle cx={10} cy={10} r={5} fill="#fff" stroke="#515151" strokeWidth={2} /><circle cx={10} cy={10} r={8} fill="none" stroke="#515151" /></svg>Homozygous (two copies)</span>
          </div>
          <div className="overflow-x-auto">
            <table className="text-[13px] border-collapse">
              <thead>
                <tr className="bg-gt-lilac text-left">
                  <th className="px-2 py-1">Locus</th><th className="px-2 py-1">Chr</th>
                  <th className="px-2 py-1" style={{ color: A_COLOR }}>Sample A</th>
                  <th className="px-2 py-1">Allele ladder</th>
                  <th className="px-2 py-1" style={{ color: B_COLOR }}>Sample B</th>
                  <th className="px-2 py-1">Shared</th><th className="px-2 py-1">Result</th>
                </tr>
              </thead>
              <tbody>
                {r.loci.map((l) => (
                  <tr key={l.locus} className="border-b border-gt-lilac">
                    <td className="px-2 font-bold">{l.locus}</td>
                    <td className="px-2 text-gt-gray">{l.chromosome}</td>
                    <td className="px-2 font-mono whitespace-nowrap" style={{ color: A_COLOR }}>{l.left.join(', ') || '—'}</td>
                    <td className="px-1">{l.state === 'missing' && !l.left.length && !l.right.length ? <span className="text-gt-gray/60 italic text-[12px] px-3">no data</span> : <Ladder l={l} />}</td>
                    <td className="px-2 font-mono whitespace-nowrap" style={{ color: B_COLOR }}>{l.right.join(', ') || '—'}</td>
                    <td className="px-2 font-mono font-bold text-gt-purple whitespace-nowrap">{l.shared.join(', ') || '—'}</td>
                    <td className="px-2 py-1">
                      <span className="px-2 py-0.5 text-[11.5px] font-bold whitespace-nowrap" style={{ background: STATE[l.state].color, color: STATE[l.state].text }}>
                        {STATE[l.state].label}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <p className="text-[13.5px] italic text-gt-gray">
          {!r.left_has_profile && !r.right_has_profile ? 'Neither sample has' : !r.left_has_profile ? 'Sample A has' : 'Sample B has'} no STR profile on file.
          Add one from the sequence’s page (Upload STR profile), then re-run this comparison.
        </p>
      )}
    </section>
  )
}

function identityColor(same: number, diff: number) {
  const called = same + diff
  if (!called) return '#d9d9d9'
  const f = same / called
  const mix = (a: number, b: number) => Math.round(a + (b - a) * f)
  return `rgb(${mix(255, 0x76)}, ${mix(255, 0x40)}, ${mix(255, 0x95)})`
}

function ContigStrip({ c }: { c: PositionContig }) {
  const called = c.same + c.diff
  return (
    <div className="flex items-center gap-3 text-[12.5px]">
      <div className="w-56 shrink-0 truncate font-mono" title={c.name}>{c.name}</div>
      <div className="flex-1 flex h-4 border border-gt-gray/30 min-w-[240px]" role="img"
        aria-label={`${c.name}: ${called ? ((c.same / called) * 100).toFixed(1) : 0}% identity at sampled positions`}>
        {c.bins.map((b) => (
          <div key={b.start} className="flex-1" style={{ background: identityColor(b.same, b.diff) }}
            title={`${fmtInt(b.start + 1)}: ${b.same} same, ${b.diff} different, ${b.missing} missing`} />
        ))}
      </div>
      <div className="w-36 shrink-0 text-right">{called ? `${((c.same / called) * 100).toFixed(1)}%` : '—'} · {fmtInt(c.compared_length)} bp</div>
    </div>
  )
}

function PositionsPanel({ p }: { p: ComparisonResult['positions'] }) {
  const s = p.summary
  return (
    <section aria-label="DNA position comparison" className="mt-8">
      <h3 className="hdr text-gt-blue text-[19px] mb-1">DNA Position Comparison <span className="text-[13px] text-gt-gray font-normal">· exploratory</span></h3>
      {!p.available ? <p className="text-[13.5px] italic text-gt-gray">{p.reason}</p> : (
        <>
          <p className="text-[13.5px] mb-1">
            <b>{s.contigs}</b> shared {s.contigs === 1 ? 'chromosome' : 'chromosomes'} · <b>{fmtInt(s.positions ?? 0)}</b> positions sampled in {p.window_bases}-base windows ·{' '}
            same letter <b>{fmtInt(s.same ?? 0)}</b> · different <b>{fmtInt(s.diff ?? 0)}</b> · missing/N <b>{fmtInt(s.missing ?? 0)}</b>
            {s.identity != null && <> · identity at called positions <b>{(s.identity * 100).toFixed(1)}%</b></>}
          </p>
          <p className="text-[12px] text-gt-gray/90 italic mb-3 max-w-[1000px]">{p.note}</p>
          <div className="flex items-center gap-2 text-[12px] mb-2">
            <span>0% same</span>
            <span className="inline-block w-40 h-3 border border-gt-gray/30" style={{ background: 'linear-gradient(to right, #ffffff, #764095)' }} />
            <span>100% same</span>
            <span className="inline-block w-3 h-3 ml-4 bg-[#d9d9d9] border border-gt-gray/30" /> <span>no called bases</span>
          </div>
          <div className="space-y-1.5 max-h-[420px] overflow-auto pr-2">
            {p.contigs.map((c) => <ContigStrip key={c.name} c={c} />)}
          </div>
        </>
      )}
    </section>
  )
}

interface Props { id: string; onOpenSequence?: (id: string, number: number) => void; onDirtyChange?: (d: boolean) => void }

const ComparisonViewer = forwardRef<ViewerHandle, Props>(function ComparisonViewer({ id, onOpenSequence, onDirtyChange }, ref) {
  const { user } = useAuth()
  const { data: c, error, setData } = useApi<Comparison>(`/comparisons/${id}/`)
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  useEffect(() => { if (c) setNotes(c.notes ?? '') }, [c?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = !!c && notes !== (c.notes ?? '')
  useEffect(() => { onDirtyChange?.(dirty) }, [dirty, onDirtyChange])

  async function patch(body: Partial<Comparison>) {
    setBusy(true); setErr('')
    try { const n = await api<Comparison>(`/comparisons/${id}/`, { method: 'PATCH', json: body }); setData(n); return n }
    catch (e) { setErr((e as Error).message); throw e }
    finally { setBusy(false) }
  }
  useImperativeHandle(ref, () => ({ isDirty: () => dirty, save: async () => { if (dirty) await patch({ notes }) } }))

  if (error) return <ErrorText>{error}</ErrorText>
  if (!c || !c.result) return <Spinner />
  const canEdit = !!user && (user.is_manager || c.created_by_name === user.username)

  async function rerun() {
    setBusy(true); setErr('')
    try { setData(await api<Comparison>(`/comparisons/${id}/rerun/`, { method: 'POST' })) }
    catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <div className="px-14 py-5">
      <div className="flex flex-wrap items-baseline gap-x-8 gap-y-1 mb-3">
        <h2 className="hdr text-[22px] tracking-[0.05em]">Comparison No. {c.number}</h2>
        <span className="hdr text-[18px] text-gt-gray">{c.name}</span>
        <div className="ml-auto flex items-center gap-3 text-[13px]">
          <label className="font-bold" htmlFor={`hyp-${c.id}`}>Hypothesis</label>
          <select id={`hyp-${c.id}`} className="field !py-0.5" value={c.hypothesis} disabled={!canEdit || busy}
            onChange={(e) => patch({ hypothesis: e.target.value as Hypothesis }).catch(() => {})}
            title={HYPOTHESES.find((h) => h.value === c.hypothesis)?.help}>
            {HYPOTHESES.map((h) => <option key={h.value} value={h.value}>{h.label}</option>)}
          </select>
          {canEdit && <Btn onClick={rerun} disabled={busy} title="Recompute with the sequences’ current data"><RefreshCw className={`w-3.5 h-3.5 inline mr-1 ${busy ? 'animate-spin' : ''}`} />Re-run</Btn>}
        </div>
      </div>
      <p className="text-[12.5px] text-gt-gray mb-3">
        {c.case_number ? <>Case {c.case_number} · </> : null}Run {fmtDate(c.run_at)} by {c.created_by_name || 'system'} · {c.method_version}
      </p>
      <ErrorText>{err}</ErrorText>
      <div className="flex flex-wrap gap-4 mb-6">
        <SideCard label="Sample A" color={A_COLOR} side={c.left_detail} onOpenSequence={onOpenSequence} />
        <SideCard label="Sample B" color={B_COLOR} side={c.right_detail} onOpenSequence={onOpenSequence} />
      </div>
      <StrPanel r={c.result.str} />
      <PositionsPanel p={c.result.positions} />
      <section className="mt-8 max-w-[1000px]">
        <h3 className="hdr text-gt-blue text-[19px] mb-1">Analyst Notes</h3>
        <textarea className="field w-full h-24" value={notes} disabled={!canEdit} onChange={(e) => setNotes(e.target.value)}
          placeholder={canEdit ? 'Interpretation, review status, follow-up…' : 'No notes.'} />
        {canEdit && <div className="mt-1"><Btn variant="primary" disabled={!dirty || busy} onClick={() => patch({ notes }).catch(() => {})}>Save notes</Btn></div>}
      </section>
      <p className="text-[11.5px] text-gt-gray/80 mt-6 italic max-w-[1000px]">
        Investigative screening material. Not an identity or kinship conclusion. Results require qualified analyst review,
        laboratory confirmation and validated statistical evaluation.
      </p>
    </div>
  )
})

export default ComparisonViewer
