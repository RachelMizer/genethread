import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Printer, Save, X } from 'lucide-react'
import { api } from '../lib/api'
import type { Kind, RecordRef, Report, Spread, SpreadTab, TabType, ViewerHandle } from '../lib/types'
import { uid } from '../lib/format'
import { Btn, Dropdown, ErrorText, Pipe, SavePrompt, Spinner, Submenu, Toast } from '../components/ui'
import { RecordPicker } from '../components/Records'
import { UploadCaseModal, UploadSequenceModal } from '../components/UploadForms'
import { PdfPreview, PrintTabsDialog } from '../components/Printing'
import { UnsavedGuard } from '../components/UnsavedGuard'
import NoteEditor from '../viewers/NoteEditor'
import SequenceViewer from '../viewers/SequenceViewer'
import CaseViewer from '../viewers/CaseViewer'
import TreeEditor from '../viewers/TreeEditor'
import ComparisonViewer from '../viewers/ComparisonViewer'
import { NewComparisonModal } from '../components/ComparisonForms'

const TAB_STYLE: Record<TabType, { base: string; active: string }> = {
  sequence: { base: 'bg-tab-seq text-white', active: 'bg-tab-seq-active text-white' },
  case: { base: 'bg-tab-case text-white', active: 'bg-tab-case-active text-white' },
  note: { base: 'bg-tab-note text-white', active: 'bg-tab-note-active text-white' },
  tree: { base: 'bg-tab-tree text-gt-gray', active: 'bg-tab-tree-active text-gt-gray' },
  comparison: { base: 'bg-tab-cmp text-white', active: 'bg-tab-cmp-active text-white' },
  blank: { base: 'bg-white text-gt-gray/70', active: 'bg-white text-gt-gray' },
}

const blankTab = (): SpreadTab => ({ id: uid(), type: 'blank', ref: null, title: 'BLANK TAB' })

function titleFor(r: RecordRef): string {
  switch (r.kind) {
    case 'sequence': return r.label.replace(/^Sequence No\.\s*/i, 'SEQ ')
    case 'case': return r.label.replace(/^Case No\.\s*/i, 'CASE ')
    case 'tree': return r.label.replace(/^Tree No\.\s*/i, 'TREE ')
    case 'note': return (r.title || 'NOTE').toUpperCase()
    case 'comparison': return r.label.replace(/^Comparison No\.\s*/i, 'CMP ')
    default: return r.label.toUpperCase()
  }
}

function IconBtn({ label, onClick, children, disabled }: { label: string; onClick: () => void; children: React.ReactNode; disabled?: boolean }) {
  return (
    <button aria-label={label} title={label} onClick={onClick} disabled={disabled}
      className="p-1.5 rounded-sm text-[#222] hover:bg-white/60 hover:text-gt-blue">{children}</button>
  )
}

type CreateWhat = 'note' | 'tree' | 'sequence' | 'case' | 'comparison'

function BlankTab({ onAdd, onCreate }: { onAdd: (k: Kind) => void; onCreate: (what: CreateWhat) => void }) {
  return (
    <div className="flex-1 flex items-center justify-center p-10">
      <div className="text-center max-w-[560px]">
        <p className="hdr text-gt-blue text-[19px] mb-2">Blank tab</p>
        <p className="mb-6 text-[13.5px]">Add something to this spread. The first thing you add replaces this blank tab.</p>
        <div className="grid grid-cols-2 gap-3">
          <Btn onClick={() => onAdd('sequence')}>Add sequence</Btn>
          <Btn onClick={() => onAdd('case')}>Add case</Btn>
          <Btn onClick={() => onAdd('note')}>Add note</Btn>
          <Btn onClick={() => onAdd('tree')}>Add tree</Btn>
          <Btn onClick={() => onAdd('comparison')}>Add comparison</Btn>
          <Btn onClick={() => onCreate('comparison')}>Create comparison</Btn>
          <Btn onClick={() => onCreate('note')}>Create note</Btn>
          <Btn onClick={() => onCreate('tree')}>Create tree</Btn>
          <Btn onClick={() => onCreate('sequence')}>Upload sequence</Btn>
          <Btn onClick={() => onCreate('case')}>Upload case</Btn>
        </div>
      </div>
    </div>
  )
}

export default function SpreadView() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [spread, setSpread] = useState<Spread | null>(null)
  const [name, setName] = useState('Untitled spread')
  const [tabs, setTabs] = useState<SpreadTab[]>(() => [blankTab()])
  const [active, setActive] = useState<string>('')
  const [dirtyTabs, setDirtyTabs] = useState<Set<string>>(new Set())
  const [layoutDirty, setLayoutDirty] = useState(false)
  const [loading, setLoading] = useState(!!id)
  const [error, setError] = useState('')
  const [picker, setPicker] = useState<Kind | null>(null)
  const [uploadKind, setUploadKind] = useState<'sequence' | 'case' | null>(null)
  const [newComparison, setNewComparison] = useState(false)
  const [printDialog, setPrintDialog] = useState(false)
  const [preview, setPreview] = useState<Report | null>(null)
  const [closeTabPrompt, setCloseTabPrompt] = useState<string | null>(null)
  const [closeSpreadPrompt, setCloseSpreadPrompt] = useState(false)
  const [toast, setToast] = useState('')
  const handles = useRef(new Map<string, ViewerHandle | null>())
  const dragId = useRef<string | null>(null)
  const layoutDirtyRef = useRef(false)
  layoutDirtyRef.current = layoutDirty

  // Load (skip when we just created this spread ourselves and the URL caught up).
  useEffect(() => {
    if (!id) { const t = blankTab(); setTabs([t]); setActive(t.id); setLoading(false); return }
    if (spread?.id === id) return
    setLoading(true)
    api<Spread>(`/spreads/${id}/`).then((s) => {
      setSpread(s); setName(s.name)
      const ts = s.state?.tabs?.length ? s.state.tabs : [blankTab()]
      setTabs(ts)
      setActive(ts.find((t) => t.id === s.state?.active)?.id ?? ts[0].id)
      setDirtyTabs(new Set()); setLayoutDirty(false)
    }).catch((e) => setError(e.message)).finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  const activeTab = tabs.find((t) => t.id === active) ?? tabs[0]
  const anyDirty = () => layoutDirtyRef.current || [...handles.current.values()].some((h) => h?.isDirty())

  const setTabDirty = useCallback((tabId: string, d: boolean) => {
    setDirtyTabs((s) => {
      if (s.has(tabId) === d) return s
      const n = new Set(s); if (d) n.add(tabId); else n.delete(tabId); return n
    })
  }, [])

  function addTab(type: TabType, ref: string | null, title: string) {
    const tab: SpreadTab = { id: uid(), type, ref, title }
    setTabs((ts) => {
      const cur = ts.find((t) => t.id === active)
      if (cur && cur.type === 'blank') return ts.map((t) => (t.id === cur.id ? tab : t)) // first add replaces blank
      return [...ts, tab]
    })
    setActive(tab.id)
    setLayoutDirty(true)
  }

  function updateTab(tabId: string, patch: Partial<SpreadTab>) {
    const cur = tabs.find((t) => t.id === tabId)
    if (cur && (Object.keys(patch) as (keyof SpreadTab)[]).every((k) => cur[k] === patch[k])) return
    setTabs((ts) => ts.map((t) => (t.id === tabId ? { ...t, ...patch } : t)))
    setLayoutDirty(true)
  }

  function removeTab(tabId: string) {
    handles.current.delete(tabId)
    setTabDirty(tabId, false)
    setTabs((ts) => {
      const idx = ts.findIndex((t) => t.id === tabId)
      const rest = ts.filter((t) => t.id !== tabId)
      const next = rest.length ? rest : [blankTab()]
      if (tabId === active) setActive(next[Math.max(0, idx - 1)]?.id ?? next[0].id)
      return next
    })
    setLayoutDirty(true)
  }

  async function saveTab(tabId: string) {
    const h = handles.current.get(tabId)
    if (h?.isDirty()) await h.save()
  }

  async function saveSpread(): Promise<Spread> {
    setError('')
    for (const t of tabs) await saveTab(t.id) // save every tab's content first
    // read latest tabs (refs may have been filled in by onCreated during the saves above)
    const latest = await new Promise<SpreadTab[]>((resolve) => setTabs((ts) => { resolve(ts); return ts }))
    const state = { tabs: latest.filter((t) => t.type === 'blank' || t.ref), active }
    const body = { name: name.trim() || 'Untitled spread', state }
    const s = spread
      ? await api<Spread>(`/spreads/${spread.id}/`, { method: 'PATCH', json: body })
      : await api<Spread>('/spreads/', { method: 'POST', json: body })
    layoutDirtyRef.current = false
    setSpread(s); setLayoutDirty(false)
    if (!spread) navigate(`/spreads/${s.id}`, { replace: true })
    return s
  }

  async function printTab(tab: SpreadTab) {
    if (!tab.ref || tab.type === 'blank') return
    try {
      setPreview(await api<Report>('/reports/compile/', {
        method: 'POST', json: { title: `${spread ? `Spread ${spread.number} · ` : ''}${tab.title}`, spread: spread?.id ?? null, tabs: [tab] },
      }))
    } catch (e) { setError((e as Error).message) }
  }

  function create(what: CreateWhat) {
    if (what === 'comparison') setNewComparison(true)
    else if (what === 'note') addTab('note', null, 'NEW NOTE')
    else if (what === 'tree') addTab('tree', null, 'NEW TREE')
    else setUploadKind(what)
  }

  // drag-to-reorder tabs
  function onDrop(targetId: string) {
    const from = dragId.current
    dragId.current = null
    if (!from || from === targetId) return
    setTabs((ts) => {
      const arr = [...ts]
      const fi = arr.findIndex((t) => t.id === from), ti = arr.findIndex((t) => t.id === targetId)
      const [moved] = arr.splice(fi, 1)
      arr.splice(ti, 0, moved)
      return arr
    })
    setLayoutDirty(true)
  }

  if (loading) return <Spinner />
  const tabDirty = activeTab ? dirtyTabs.has(activeTab.id) : false

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <Submenu>
        <Dropdown label="Add" items={[
          { label: 'Blank tab', onClick: () => { const t = blankTab(); setTabs((ts) => [...ts, t]); setActive(t.id); setLayoutDirty(true) } },
          { label: 'Sequence', onClick: () => setPicker('sequence') },
          { label: 'Case', onClick: () => setPicker('case') },
          { label: 'Note', onClick: () => setPicker('note') },
          { label: 'Tree', onClick: () => setPicker('tree') },
          { label: 'Comparison', onClick: () => setPicker('comparison') },
        ]} />
        <Dropdown label="Create" items={[
          { label: 'New sequence', onClick: () => create('sequence') },
          { label: 'Upload case', onClick: () => create('case') },
          { label: 'Create note', onClick: () => create('note') },
          { label: 'Create tree', onClick: () => create('tree') },
          { label: 'New comparison', onClick: () => create('comparison') },
          { label: 'Compile report', onClick: () => setPrintDialog(true) },
        ]} />
        <Pipe />
        <span className="hdr text-[16px] mr-1">Tab:</span>
        <IconBtn label="Close tab" onClick={() => { if (handles.current.get(activeTab.id)?.isDirty()) setCloseTabPrompt(activeTab.id); else removeTab(activeTab.id) }}><X className="w-5 h-5" /></IconBtn>
        <IconBtn label="Save tab" disabled={!tabDirty} onClick={async () => { try { await saveTab(activeTab.id); setToast('Tab saved') } catch { /* shown in viewer */ } }}><Save className="w-5 h-5" /></IconBtn>
        <IconBtn label="Print tab" disabled={!activeTab.ref} onClick={() => printTab(activeTab)}><Printer className="w-5 h-5" /></IconBtn>
        <Pipe />
        <span className="hdr text-[16px] mr-1">Spread:</span>
        <IconBtn label="Close spread" onClick={() => { if (anyDirty()) setCloseSpreadPrompt(true); else navigate('/spreads') }}><X className="w-5 h-5" /></IconBtn>
        <IconBtn label="Save spread" onClick={async () => { try { await saveSpread(); setToast('Spread saved') } catch (e) { setError((e as Error).message) } }}><Save className="w-5 h-5" /></IconBtn>
        <IconBtn label="Print spread" onClick={() => setPrintDialog(true)}><Printer className="w-5 h-5" /></IconBtn>
        {(layoutDirty || dirtyTabs.size > 0) && <span className="ml-3 link-caps text-[11px] text-gt-red">Unsaved changes</span>}
      </Submenu>

      <div className="flex items-baseline gap-14 px-6 pt-3">
        <h1 className="hdr text-[19px] tracking-[0.06em] whitespace-nowrap">{spread ? `Spread ${spread.number}` : 'New spread'}</h1>
        <input aria-label="Spread name" value={name} onChange={(e) => { setName(e.target.value); setLayoutDirty(true) }}
          className="hdr text-[19px] tracking-[0.06em] flex-1 bg-transparent border-b border-transparent hover:border-gt-lilac focus:border-gt-blue outline-none" />
      </div>
      <ErrorText>{error}</ErrorText>

      <div role="tablist" aria-label="Spread tabs" className="no-print flex items-end gap-0 px-2.5 pt-2 border-b border-gt-gray/40 overflow-x-auto">
        {tabs.map((t) => {
          const st = TAB_STYLE[t.type]
          const isActive = t.id === activeTab?.id
          return (
            <button key={t.id} role="tab" aria-selected={isActive} draggable
              onDragStart={() => { dragId.current = t.id }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => onDrop(t.id)}
              onClick={() => setActive(t.id)}
              onAuxClick={(e) => { if (e.button === 1) { if (dirtyTabs.has(t.id)) setCloseTabPrompt(t.id); else removeTab(t.id) } }}
              className={`${isActive ? st.active : st.base} min-w-[162px] px-4 h-[26px] rounded-t-[7px] border border-gt-gray/40 border-b-0 font-bold link-caps text-[13px] whitespace-nowrap cursor-grab active:cursor-grabbing ${isActive ? 'relative top-px' : 'opacity-95 hover:opacity-100'}`}>
              {t.title}{dirtyTabs.has(t.id) ? ' •' : ''}
            </button>
          )
        })}
      </div>

      <div className="flex-1 min-h-0 flex flex-col border-x border-b border-gt-gray/40 mx-0 overflow-auto">
        {tabs.map((t) => {
          const visible = t.id === activeTab?.id
          const setRef = (h: ViewerHandle | null) => { if (h) handles.current.set(t.id, h); else handles.current.delete(t.id) }
          return (
            <div key={t.id} role="tabpanel" hidden={!visible} className={visible ? 'flex flex-col flex-1 min-h-0' : ''}>
              {t.type === 'blank' && <BlankTab onAdd={(k) => setPicker(k)} onCreate={create} />}
              {t.type === 'sequence' && t.ref && (
                <SequenceViewer ref={setRef} id={t.ref}
                  onOpenComparison={(cid, num) => {
                    const existing = tabs.find((x) => x.type === 'comparison' && x.ref === cid)
                    if (existing) setActive(existing.id); else addTab('comparison', cid, `CMP ${num}`)
                  }}
                  onOpenCase={(caseId, num) => {
                    const existing = tabs.find((x) => x.type === 'case' && x.ref === caseId)
                    if (existing) setActive(existing.id); else addTab('case', caseId, `CASE ${num}`)
                  }} />
              )}
              {t.type === 'case' && t.ref && <CaseViewer ref={setRef} id={t.ref} toolbar />}
              {t.type === 'comparison' && t.ref && (
                <ComparisonViewer ref={setRef} id={t.ref} onDirtyChange={(d) => setTabDirty(t.id, d)}
                  onOpenSequence={(seqId, num) => {
                    const existing = tabs.find((x) => x.type === 'sequence' && x.ref === seqId)
                    if (existing) setActive(existing.id); else addTab('sequence', seqId, `SEQ ${num}`)
                  }} />
              )}
              {t.type === 'note' && (
                <NoteEditor ref={setRef} id={t.ref} onDirtyChange={(d) => setTabDirty(t.id, d)}
                  onSaved={(n) => updateTab(t.id, { ref: n.id, title: n.title.toUpperCase() })} />
              )}
              {t.type === 'tree' && (
                <TreeEditor ref={setRef} id={t.ref} active={visible} onDirtyChange={(d) => setTabDirty(t.id, d)}
                  onSaved={(tr) => updateTab(t.id, { ref: tr.id, title: `TREE ${tr.number}` })} />
              )}
            </div>
          )
        })}
      </div>

      {picker && (
        <RecordPicker kind={picker} title={`Add ${picker}`} onClose={() => setPicker(null)}
          onPick={(r) => {
            setPicker(null)
            const existing = tabs.find((x) => x.type === r.kind && x.ref === r.id)
            if (existing) setActive(existing.id); else addTab(r.kind as TabType, r.id, titleFor(r))
          }} />
      )}
      {uploadKind === 'sequence' && <UploadSequenceModal onClose={() => setUploadKind(null)} onDone={(s) => { setUploadKind(null); addTab('sequence', s.id, `SEQ ${s.number}`) }} />}
      {newComparison && <NewComparisonModal onClose={() => setNewComparison(false)} onDone={(c) => { setNewComparison(false); addTab('comparison', c.id, `CMP ${c.number}`) }} />}
      {uploadKind === 'case' && <UploadCaseModal onClose={() => setUploadKind(null)} onDone={(c) => { setUploadKind(null); addTab('case', c.id, `CASE ${c.case_number}`) }} />}
      {printDialog && (
        <PrintTabsDialog tabs={tabs} spreadId={spread?.id} dirtyTabIds={[...dirtyTabs]}
          title={spread ? `Spread ${spread.number} · ${name}` : name}
          onClose={() => setPrintDialog(false)} onCompiled={(r) => { setPrintDialog(false); setPreview(r) }} />
      )}
      {preview && <PdfPreview report={preview} onClose={() => setPreview(null)} />}
      {closeTabPrompt && (
        <SavePrompt message="Do you want to save this tab?"
          onYes={async () => { const tid = closeTabPrompt; try { await saveTab(tid); setCloseTabPrompt(null); removeTab(tid) } catch { setCloseTabPrompt(null) } }}
          onNo={() => { const tid = closeTabPrompt; setCloseTabPrompt(null); removeTab(tid) }}
          onCancel={() => setCloseTabPrompt(null)} />
      )}
      {closeSpreadPrompt && (
        <SavePrompt message="Do you want to save all tabs?"
          onYes={async () => { try { await saveSpread(); setCloseSpreadPrompt(false); layoutDirtyRef.current = false; handles.current.clear(); navigate('/spreads') } catch (e) { setCloseSpreadPrompt(false); setError((e as Error).message) } }}
          onNo={() => { setCloseSpreadPrompt(false); layoutDirtyRef.current = false; handles.current.clear(); navigate('/spreads') }}
          onCancel={() => setCloseSpreadPrompt(false)} />
      )}
      <UnsavedGuard isDirty={anyDirty} dirtyHint={layoutDirty || dirtyTabs.size > 0}
        save={async () => { await saveSpread() }} message="Do you want to save all tabs in this spread?" />
      {toast && <Toast message={toast} onDone={() => setToast('')} />}
    </div>
  )
}
