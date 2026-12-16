import { useState } from 'react'
import { upload } from '../lib/api'
import { useApi } from '../lib/hooks'
import type { Case, Sequence } from '../lib/types'
import { Btn, ErrorText, Field, Modal } from './ui'

const SEQ_ACCEPT = '.fasta,.fa,.fna,.fastq,.fq,.bam,.cram,.vcf,.gvcf,.csv,.tsv,.txt,.gz'

function CaseSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { data } = useApi<{ results: Case[] }>('/cases/?limit=200')
  return (
    <select className="field" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">(none)</option>
      {data?.results.map((c) => <option key={c.id} value={c.id}>{c.case_number} · {c.subject_display}</option>)}
    </select>
  )
}

export function UploadSequenceModal({ onClose, onDone }: { onClose: () => void; onDone: (s: Sequence) => void }) {
  const [file, setFile] = useState<File | null>(null)
  const [f, setF] = useState<Record<string, string>>({})
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState('')
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF((p) => ({ ...p, [k]: e.target.value }))

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!file) { setError('Choose a file.'); return }
    const form = new FormData()
    form.append('file', file)
    for (const [k, v] of Object.entries(f)) if (v) form.append(k, v)
    setError(''); setProgress(0)
    try {
      onDone(await upload<Sequence>('/sequences/', form, setProgress))
    } catch (err) {
      setError((err as Error).message); setProgress(null)
    }
  }

  return (
    <Modal title="Upload Sequence" onClose={onClose} wide>
      <form onSubmit={submit} className="grid grid-cols-2 gap-3">
        <div className="col-span-2">
          <Field label="Sequence file *">
            <input type="file" accept={SEQ_ACCEPT} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </Field>
          <p className="text-[12px] text-gt-gray/80 mt-1">
            Accepted: FASTA, FASTQ, BAM, CRAM, VCF/gVCF, STR/SNP marker CSV/TSV (optionally .gz).
            GeneThread stores previously generated data; it does not sequence DNA. Files are checksummed (SHA-256) and never overwritten.
          </p>
        </div>
        <Field label="Subject first name"><input className="field" onChange={set('subject_first_name')} /></Field>
        <Field label="Subject last name"><input className="field" onChange={set('subject_last_name')} /></Field>
        <Field label="Case"><CaseSelect value={f.case ?? ''} onChange={(v) => setF((p) => ({ ...p, case: v }))} /></Field>
        <Field label="CODIS Specimen ID">
          <input className="field bg-gt-lilac/40" disabled placeholder="Assigned automatically"
            title="Assigned automatically from the collection date, case number and subject initials (e.g. 20200218JB-C103452). Requires a case and a collection date." />
        </Field>
        <Field label="Sample collection date"><input type="date" className="field" onChange={set('collection_date')} /></Field>
        <Field label="Date received"><input type="date" className="field" onChange={set('received_date')} /></Field>
        <Field label="Blood type">
          <select className="field" onChange={set('blood_type')} defaultValue="">
            <option value="">(unknown)</option>
            {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((b) => <option key={b}>{b}</option>)}
          </select>
        </Field>
        <Field label="DNA type"><input className="field" placeholder="e.g. Epithelial, Blood, Saliva" onChange={set('dna_type')} /></Field>
        <Field label="Reference build"><input className="field" placeholder="e.g. GRCh38" onChange={set('reference_build')} /></Field>
        <div className="col-span-2">
          <Field label="Sequence data details"><textarea className="field h-20" onChange={set('details')} /></Field>
        </div>
        <div className="col-span-2">
          <ErrorText>{error}</ErrorText>
          {progress !== null && (
            <div className="h-2 bg-gt-lilac" aria-label="Upload progress">
              <div className="h-2 bg-gt-blue transition-all" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
          )}
        </div>
        <div className="col-span-2 flex justify-end gap-2">
          <Btn type="button" variant="ghost" onClick={onClose}>Cancel</Btn>
          <Btn type="submit" variant="primary" disabled={progress !== null}>Upload</Btn>
        </div>
      </form>
    </Modal>
  )
}

export function UploadCaseModal({ onClose, onDone }: { onClose: () => void; onDone: (c: Case) => void }) {
  const [file, setFile] = useState<File | null>(null)
  const [f, setF] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF((p) => ({ ...p, [k]: e.target.value }))

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!f.case_number) { setError('Case number is required.'); return }
    const form = new FormData()
    if (file) form.append('file', file)
    for (const [k, v] of Object.entries(f)) if (v) form.append(k, v)
    setBusy(true); setError('')
    try { onDone(await upload<Case>('/cases/', form)) } catch (err) { setError((err as Error).message); setBusy(false) }
  }

  return (
    <Modal title="Upload Case File" onClose={onClose} wide>
      <form onSubmit={submit} className="grid grid-cols-2 gap-3">
        <div className="col-span-2">
          <Field label="Case file (PDF)">
            <input type="file" accept="application/pdf,.pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </Field>
        </div>
        <Field label="Case number *"><input className="field" onChange={set('case_number')} /></Field>
        <Field label="Case title"><input className="field" onChange={set('title')} /></Field>
        <Field label="Subject last name"><input className="field" onChange={set('subject_last_name')} /></Field>
        <Field label="Subject first name"><input className="field" onChange={set('subject_first_name')} /></Field>
        <Field label="Agency"><input className="field" onChange={set('agency')} /></Field>
        <Field label="Jurisdiction"><input className="field" onChange={set('jurisdiction')} /></Field>
        <Field label="Case type"><input className="field" onChange={set('case_type')} /></Field>
        <Field label="Legal basis / authorization"><input className="field" onChange={set('legal_basis')} /></Field>
        <div className="col-span-2"><Field label="Description"><textarea className="field h-20" onChange={set('description')} /></Field></div>
        <div className="col-span-2"><ErrorText>{error}</ErrorText></div>
        <div className="col-span-2 flex justify-end gap-2">
          <Btn type="button" variant="ghost" onClick={onClose}>Cancel</Btn>
          <Btn type="submit" variant="primary" disabled={busy}>{busy ? 'Uploading…' : 'Upload'}</Btn>
        </div>
      </form>
    </Modal>
  )
}

export { CaseSelect }
