import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { HYPOTHESES } from '../lib/types'
import type { Comparison, Hypothesis, RecordRef, Sequence } from '../lib/types'
import { RecordPicker } from './Records'
import { Btn, ErrorText, Field, Modal } from './ui'

function SeqChoice({ label, color, value, onPick }: {
  label: string; color: string; value: Sequence | null; onPick: () => void
}) {
  return (
    <div className="border border-gt-lilac">
      <div className="px-3 py-1 text-white link-caps text-[12px] font-bold" style={{ background: color }}>{label}</div>
      <div className="px-3 py-2 min-h-[92px] text-[13.5px]">
        {value ? (
          <>
            <div className="font-bold text-gt-blue">Sequence No. {value.number}</div>
            <div className="hdr text-[16px]">{value.subject_display || '—'}</div>
            <div className="text-[12.5px]">{value.codis_specimen_id || 'No specimen ID'} · {value.case_number ? `Case ${value.case_number}` : 'No case'}</div>
            <div className={`text-[12px] italic ${Object.keys(value.str_profile ?? {}).length ? 'text-gt-gray' : 'text-gt-red'}`}>
              {Object.keys(value.str_profile ?? {}).length ? `STR profile: ${Object.keys(value.str_profile).length} markers` : 'No STR profile: only the DNA position panel can run'}
            </div>
          </>
        ) : <p className="italic text-gt-gray/70">No sequence chosen.</p>}
        <Btn className="mt-2" onClick={onPick}>{value ? 'Change…' : 'Choose sequence…'}</Btn>
      </div>
    </div>
  )
}

/** Create a comparison of two sequences. `leftId` pre-selects sample A (e.g. from a sequence page). */
export function NewComparisonModal({ onClose, onDone, leftId }: {
  onClose: () => void; onDone: (c: Comparison) => void; leftId?: string | null
}) {
  const [left, setLeft] = useState<Sequence | null>(null)
  const [right, setRight] = useState<Sequence | null>(null)
  const [picking, setPicking] = useState<'left' | 'right' | null>(null)
  const [hypothesis, setHypothesis] = useState<Hypothesis>('exploratory')
  const [name, setName] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (leftId) api<Sequence>(`/sequences/${leftId}/`).then(setLeft).catch(() => {})
  }, [leftId])

  async function pick(r: RecordRef) {
    const which = picking
    setPicking(null)
    const s = await api<Sequence>(`/sequences/${r.id}/`)
    if (which === 'left') setLeft(s); else setRight(s)
  }

  async function submit() {
    if (!left || !right) { setError('Choose two sequences to compare.'); return }
    if (left.id === right.id) { setError('Choose two different sequences.'); return }
    setBusy(true); setError('')
    try {
      onDone(await api<Comparison>('/comparisons/', { method: 'POST', json: { left: left.id, right: right.id, hypothesis, name, notes } }))
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  const help = HYPOTHESES.find((h) => h.value === hypothesis)?.help
  return (
    <>
      <Modal title="Create New Comparison" onClose={onClose} wide
        footer={<><Btn variant="ghost" onClick={onClose}>Cancel</Btn><Btn variant="primary" disabled={busy} onClick={submit}>{busy ? 'Comparing…' : 'Compare'}</Btn></>}>
        <p className="text-[13px] mb-3">
          Compare two sequences’ STR markers (CODIS core loci) and, where both are FASTA files, their DNA letters at shared positions.
        </p>
        <div className="grid grid-cols-2 gap-3 mb-3">
          <SeqChoice label="Sample A" color="#005fa9" value={left} onPick={() => setPicking('left')} />
          <SeqChoice label="Sample B" color="#9a001c" value={right} onPick={() => setPicking('right')} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Hypothesis">
            <select className="field" value={hypothesis} onChange={(e) => setHypothesis(e.target.value as Hypothesis)}>
              {HYPOTHESES.map((h) => <option key={h.value} value={h.value}>{h.label}</option>)}
            </select>
          </Field>
          <Field label="Name (optional)">
            <input className="field" value={name} onChange={(e) => setName(e.target.value)}
              placeholder={left && right ? `${left.subject_display} vs ${right.subject_display}` : 'Defaults to “A vs B”'} />
          </Field>
        </div>
        <p className="text-[12px] text-gt-gray/90 mt-1">{help}</p>
        <div className="mt-3"><Field label="Analyst notes (optional)"><textarea className="field h-16" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field></div>
        <ErrorText>{error}</ErrorText>
      </Modal>
      {picking && <RecordPicker kind="sequence" title={`Choose ${picking === 'left' ? 'Sample A' : 'Sample B'}`}
        onClose={() => setPicking(null)} onPick={(r) => { pick(r).catch((e) => setError(e.message)) }} />}
    </>
  )
}
