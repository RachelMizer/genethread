import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import {
  Background, BaseEdge, ConnectionMode, EdgeLabelRenderer, Handle, MarkerType, Position, ReactFlow,
  ReactFlowProvider, getSmoothStepPath, useNodesState, useReactFlow,
  type Connection, type Edge, type EdgeProps, type Node, type NodeProps,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { Plus, Search, X, ZoomIn, ZoomOut } from 'lucide-react'
import { api } from '../lib/api'
import { useApi } from '../lib/hooks'
import type { Sequence, Sex, Tree, TreeMember, TreeRelationship, ViewerHandle } from '../lib/types'
import { fmtDate, uid } from '../lib/format'
import { Btn, ErrorText, Field, Modal, Spinner } from '../components/ui'

// ---------- vocabulary ----------
export const REL_TYPES: { value: string; label: string; symmetric?: boolean; vertical?: boolean }[] = [
  { value: 'parent', label: 'Parent (mother / father)', vertical: true },
  { value: 'step_parent', label: 'Step-parent (step-mother / step-father)', vertical: true },
  { value: 'adoptive_parent', label: 'Adoptive parent', vertical: true },
  { value: 'grandparent', label: 'Grandparent', vertical: true },
  { value: 'great_grandparent', label: 'Great-grandparent', vertical: true },
  { value: 'guardian', label: 'Guardian', vertical: true },
  { value: 'spouse', label: 'Spouse (married)', symmetric: true },
  { value: 'ex_spouse', label: 'Ex-spouse (divorced)', symmetric: true },
  { value: 'partner', label: 'Partner', symmetric: true },
  { value: 'sibling', label: 'Sibling (brother / sister)', symmetric: true },
  { value: 'half_sibling', label: 'Half-sibling', symmetric: true },
  { value: 'step_sibling', label: 'Step-sibling (step-brother / step-sister)', symmetric: true },
  { value: 'aunt_uncle', label: 'Aunt / Uncle' },
  { value: 'great_aunt_uncle', label: 'Great-aunt / Great-uncle' },
  { value: 'cousin', label: 'Cousin', symmetric: true },
  { value: 'other', label: 'Other' },
]
export const EVIDENCE: { value: string; label: string; dash?: string; color: string; width: number }[] = [
  { value: 'documented', label: 'Documented', color: '#515151', width: 1.6 },
  { value: 'genetic', label: 'Genetically supported', color: '#005fa9', width: 2.4 },
  { value: 'hypothesized', label: 'Hypothesized', dash: '7 5', color: '#764095', width: 1.6 },
  { value: 'disputed', label: 'Disputed', dash: '3 4', color: '#9a001c', width: 1.6 },
  { value: 'unknown', label: 'Unknown', dash: '1 4', color: '#8a8a8a', width: 1.6 },
]
const relMeta = (t: string) => REL_TYPES.find((r) => r.value === t) ?? REL_TYPES[REL_TYPES.length - 1]
const evMeta = (e: string) => EVIDENCE.find((x) => x.value === e) ?? EVIDENCE[0]

const GENDERED: Record<string, [string, string, string]> = {
  parent: ['Mother', 'Father', 'Parent'],
  step_parent: ['Step-mother', 'Step-father', 'Step-parent'],
  adoptive_parent: ['Adoptive mother', 'Adoptive father', 'Adoptive parent'],
  grandparent: ['Grandmother', 'Grandfather', 'Grandparent'],
  great_grandparent: ['Great-grandmother', 'Great-grandfather', 'Great-grandparent'],
  sibling: ['Sister', 'Brother', 'Sibling'],
  half_sibling: ['Half-sister', 'Half-brother', 'Half-sibling'],
  step_sibling: ['Step-sister', 'Step-brother', 'Step-sibling'],
  aunt_uncle: ['Aunt', 'Uncle', 'Aunt/Uncle'],
  great_aunt_uncle: ['Great-aunt', 'Great-uncle', 'Great-aunt/uncle'],
}
function relLabel(r: TreeRelationship, source?: TreeMember) {
  const g = GENDERED[r.relationship_type]
  const year = (d: string | null) => (d ? d.slice(0, 4) : '')
  let base: string
  if (g) base = g[source?.sex === 'female' ? 0 : source?.sex === 'male' ? 1 : 2]
  else if (r.relationship_type === 'spouse') base = `Married${r.start_date ? ' ' + year(r.start_date) : ''}`
  else if (r.relationship_type === 'ex_spouse') base = `Divorced${r.start_date || r.end_date ? ` (m.${year(r.start_date) || '?'}–d.${year(r.end_date) || '?'})` : ''}`
  else base = relMeta(r.relationship_type).label
  const tag: Record<string, string> = { genetic: ' (DNA)', hypothesized: ' (hyp.)', disputed: ' (disputed)', unknown: ' (?)' }
  return base + (tag[r.evidence_state] ?? '')
}

const blankMember = (x: number, y: number): TreeMember => ({
  id: uid(), first_name: '', last_name: '', sex: 'unknown', birth_date: null, death_date: null,
  birth_location: '', death_location: '', marital_status: 'unknown', vital_status: 'unknown', notes: '',
  sequence: null, pos_x: x, pos_y: y,
})

// ---------- node ----------
type MemberNodeData = { member: TreeMember; match: 'hit' | 'dim' | null }
type MemberNode = Node<MemberNodeData, 'member'>

const SEX_STYLE: Record<Sex, { head: string; text: string; fill: string }> = {
  female: { head: 'bg-female', text: 'text-female-text', fill: '#ffd5d5' },
  male: { head: 'bg-male', text: 'text-male-text', fill: '#d1ebff' },
  unknown: { head: 'bg-tile-tree', text: 'text-gt-gray', fill: '#e2e2e2' },
}

function Silhouette({ fill }: { fill: string }) {
  return (
    <svg viewBox="0 0 80 74" className="w-[76px] h-[70px] mx-auto" aria-hidden>
      <circle cx="40" cy="20" r="18" fill={fill} />
      <path d="M40 34 C22 34 16 58 12 74 L68 74 C64 58 58 34 40 34 Z" fill={fill} />
    </svg>
  )
}

const handleCls = '!w-2.5 !h-2.5 !bg-gt-blue/70 !border-white opacity-0 group-hover:opacity-100 transition-opacity'
const MemberCard = memo(function MemberCard({ data, selected }: NodeProps<MemberNode>) {
  const m = data.member
  const s = SEX_STYLE[m.sex] ?? SEX_STYLE.unknown
  const name = [m.first_name, m.last_name].filter(Boolean).join(' ') || 'Unnamed member'
  return (
    <div className={`group w-[150px] bg-white border-2 ${selected ? 'border-gt-blue' : 'border-gt-gray'} ${data.match === 'hit' ? 'ring-4 ring-gt-blue/40' : ''} ${data.match === 'dim' ? 'opacity-30' : ''} transition-opacity`}
      title={m.notes || undefined}>
      <Handle type="source" position={Position.Top} id="top" className={handleCls} />
      <Handle type="source" position={Position.Bottom} id="bottom" className={handleCls} />
      <Handle type="source" position={Position.Left} id="left" className={handleCls} />
      <Handle type="source" position={Position.Right} id="right" className={handleCls} />
      <div className={`${s.head} ${s.text} text-center font-bold link-caps text-[11.5px] px-1 py-0.5 truncate`}>{name}</div>
      <div className="pt-2"><Silhouette fill={s.fill} /></div>
      <div className="px-2.5 pt-1.5 pb-2 text-[11.5px] leading-tight">
        {m.birth_date && <div><b>DOB:</b> {fmtDate(m.birth_date)}</div>}
        {m.death_date && <div><b>DOD:</b> {fmtDate(m.death_date)}</div>}
        {m.vital_status !== 'unknown' && <div className="capitalize">{m.vital_status}</div>}
        {m.marital_status !== 'unknown' && <div className="capitalize">{m.marital_status}</div>}
        {m.sequence && <div className="text-gt-blue link-caps text-[10px] mt-0.5">DNA on file</div>}
      </div>
    </div>
  )
})

// ---------- edge ----------
type RelEdge = Edge<{ rel: TreeRelationship; label: string }, 'rel'>
function RelationshipEdge(p: EdgeProps<RelEdge>) {
  const ev = evMeta(p.data?.rel.evidence_state ?? 'documented')
  const [path, mx, my] = getSmoothStepPath({ ...p, borderRadius: 4 })
  // Vertical (parent-style) edges: label just above the arrow, offset toward the source side,
  // so labels from two parents to the same child never sit on top of each other.
  const vertical = p.targetPosition === Position.Top || p.targetPosition === Position.Bottom
  const lx = vertical ? p.targetX + (p.sourceX < p.targetX - 2 ? -34 : p.sourceX > p.targetX + 2 ? 34 : 0) : mx
  const ly = vertical ? p.targetY + (p.targetPosition === Position.Top ? -26 : 26) : my
  return (
    <>
      <BaseEdge id={p.id} path={path} markerEnd={p.markerEnd}
        style={{ stroke: ev.color, strokeWidth: p.selected ? ev.width + 1.2 : ev.width, strokeDasharray: ev.dash }} />
      <EdgeLabelRenderer>
        <div className="nodrag nopan absolute text-[10px] bg-white/95 px-1 border border-gt-lilac pointer-events-auto cursor-pointer whitespace-nowrap"
          style={{ transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)`, color: ev.color }}>
          {p.data?.label}
        </div>
      </EdgeLabelRenderer>
    </>
  )
}

const nodeTypes = { member: MemberCard }
const edgeTypes = { rel: RelationshipEdge }

function handlesFor(rel: TreeRelationship, a?: TreeMember, b?: TreeMember) {
  if (!a || !b) return {}
  const meta = relMeta(rel.relationship_type)
  if (meta.vertical) {
    return b.pos_y >= a.pos_y ? { sourceHandle: 'bottom', targetHandle: 'top' } : { sourceHandle: 'top', targetHandle: 'bottom' }
  }
  if (Math.abs(a.pos_y - b.pos_y) > 160 && !meta.symmetric) {
    return b.pos_y >= a.pos_y ? { sourceHandle: 'bottom', targetHandle: 'top' } : { sourceHandle: 'top', targetHandle: 'bottom' }
  }
  return b.pos_x >= a.pos_x ? { sourceHandle: 'right', targetHandle: 'left' } : { sourceHandle: 'left', targetHandle: 'right' }
}

// ---------- dialogs ----------
function RelationshipDialog({ rel, members, onSave, onDelete, onClose }: {
  rel: TreeRelationship; members: Map<string, TreeMember>
  onSave: (r: TreeRelationship) => void; onDelete?: () => void; onClose: () => void
}) {
  const [r, setR] = useState(rel)
  const nm = (id: string) => { const m = members.get(id); return m ? [m.first_name, m.last_name].filter(Boolean).join(' ') || 'Unnamed' : '?' }
  const meta = relMeta(r.relationship_type)
  const isUnion = ['spouse', 'ex_spouse', 'partner'].includes(r.relationship_type)
  return (
    <Modal title={onDelete ? 'Edit connection' : 'New connection'} onClose={onClose}
      footer={<>
        {onDelete && <Btn variant="danger" className="mr-auto" onClick={onDelete}>Delete connection</Btn>}
        <Btn variant="ghost" onClick={onClose}>Cancel</Btn>
        <Btn variant="primary" onClick={() => onSave(r)}>Save</Btn>
      </>}>
      <div className="space-y-3">
        <p className="text-[14px]">
          <b>{nm(r.source)}</b> is the <b>{meta.label.split(' (')[0].toLowerCase()}</b> of <b>{nm(r.target)}</b>
          {!meta.symmetric && (
            <button className="ml-2 link-caps text-[11px] text-gt-blue hover:text-gt-purple" onClick={() => setR({ ...r, source: r.target, target: r.source })}>⇄ swap</button>
          )}
        </p>
        <Field label="Relationship">
          <select className="field" value={r.relationship_type} onChange={(e) => setR({ ...r, relationship_type: e.target.value })}>
            {REL_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </Field>
        <Field label="Evidence state">
          <select className="field" value={r.evidence_state} onChange={(e) => setR({ ...r, evidence_state: e.target.value })}>
            {EVIDENCE.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </Field>
        {isUnion && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Marriage / union date"><input type="date" className="field" value={r.start_date ?? ''} onChange={(e) => setR({ ...r, start_date: e.target.value || null })} /></Field>
            <Field label="Divorce / end date"><input type="date" className="field" value={r.end_date ?? ''} onChange={(e) => setR({ ...r, end_date: e.target.value || null })} /></Field>
          </div>
        )}
        <Field label="Evidence / source notes"><textarea className="field h-20" value={r.notes} onChange={(e) => setR({ ...r, notes: e.target.value })} /></Field>
        <p className="text-[11.5px] text-gt-gray/80">Connections are investigative hypotheses unless documented. Multiple marriages and divorces can be recorded as separate connections.</p>
      </div>
    </Modal>
  )
}

function MemberPanel({ member, onChange, onDelete, onClose }: {
  member: TreeMember; onChange: (m: TreeMember) => void; onDelete: () => void; onClose: () => void
}) {
  const { data: seqs } = useApi<{ results: Sequence[] }>('/sequences/?limit=200')
  const set = <K extends keyof TreeMember>(k: K, v: TreeMember[K]) => onChange({ ...member, [k]: v })
  const txt = (k: 'first_name' | 'last_name' | 'birth_location' | 'death_location' | 'notes') =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(k, e.target.value)
  const date = (k: 'birth_date' | 'death_date') => (e: React.ChangeEvent<HTMLInputElement>) => set(k, e.target.value || null)
  return (
    <aside aria-label="Family member details" className="absolute right-0 top-0 bottom-0 w-[330px] bg-white border-l-2 border-gt-lilac shadow-xl z-10 flex flex-col">
      <div className="flex items-center justify-between bg-gt-lilac px-4 py-2">
        <h3 className="hdr text-[15px]">Family member</h3>
        <button aria-label="Close member panel" onClick={onClose}><X className="w-4 h-4" /></button>
      </div>
      <div className="p-4 space-y-2.5 overflow-auto text-[13px]">
        <div className="grid grid-cols-2 gap-2">
          <Field label="First name"><input className="field" value={member.first_name} onChange={txt('first_name')} /></Field>
          <Field label="Last name"><input className="field" value={member.last_name} onChange={txt('last_name')} /></Field>
        </div>
        <Field label="Sex">
          <select className="field" value={member.sex} onChange={(e) => set('sex', e.target.value as Sex)}>
            <option value="female">Female</option><option value="male">Male</option><option value="unknown">Unknown</option>
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Birthdate"><input type="date" className="field" value={member.birth_date ?? ''} onChange={date('birth_date')} /></Field>
          <Field label="Deathdate"><input type="date" className="field" value={member.death_date ?? ''} onChange={date('death_date')} /></Field>
        </div>
        <Field label="Birth location"><input className="field" value={member.birth_location} onChange={txt('birth_location')} /></Field>
        <Field label="Death location"><input className="field" value={member.death_location} onChange={txt('death_location')} /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Living / deceased">
            <select className="field" value={member.vital_status} onChange={(e) => set('vital_status', e.target.value)}>
              <option value="living">Living</option><option value="deceased">Deceased</option><option value="unknown">Unknown</option>
            </select>
          </Field>
          <Field label="Marital status">
            <select className="field" value={member.marital_status} onChange={(e) => set('marital_status', e.target.value)}>
              {['single', 'married', 'divorced', 'widowed', 'separated', 'unknown'].map((s) => <option key={s} value={s} className="capitalize">{s[0].toUpperCase() + s.slice(1)}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Linked sequence">
          <select className="field" value={member.sequence ?? ''} onChange={(e) => set('sequence', e.target.value || null)}>
            <option value="">(none)</option>
            {seqs?.results.map((s) => <option key={s.id} value={s.id}>No. {s.number} · {s.subject_display}</option>)}
          </select>
        </Field>
        <Field label="Notes for member"><textarea className="field h-24" value={member.notes} onChange={txt('notes')} /></Field>
        <p className="text-[11.5px] text-gt-gray/80">Drag from the dots on a card's edges to another card to connect family members.</p>
        <Btn variant="danger" onClick={onDelete}>Remove member</Btn>
      </div>
    </aside>
  )
}

// ---------- editor ----------
interface Props {
  id: string | null
  toolbar?: boolean
  active?: boolean
  onCreated?: (t: Tree) => void
  onSaved?: (t: Tree) => void
  onDirtyChange?: (dirty: boolean) => void
}

const Inner = forwardRef<ViewerHandle, Props>(function Inner({ id, toolbar = true, active = true, onCreated, onSaved, onDirtyChange }, ref) {
  const flow = useReactFlow()
  const wrap = useRef<HTMLDivElement>(null)
  const [tree, setTree] = useState<Tree | null>(null)
  const [name, setName] = useState('Untitled tree')
  const [nodes, setNodes, onNodesChange] = useNodesState<MemberNode>([])
  const [rels, setRels] = useState<TreeRelationship[]>([])
  const [loading, setLoading] = useState(!!id)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  const [relDialog, setRelDialog] = useState<{ rel: TreeRelationship; existing: boolean } | null>(null)
  const dirty = useRef(false)
  const idRef = useRef(id)
  const fitted = useRef(false)

  const markDirty = useCallback((d: boolean) => {
    if (dirty.current !== d) { dirty.current = d; onDirtyChange?.(d) }
  }, [onDirtyChange])

  const toNode = (m: TreeMember): MemberNode => ({ id: m.id, type: 'member', position: { x: m.pos_x, y: m.pos_y }, data: { member: m, match: null } })

  useEffect(() => {
    idRef.current = id
    if (!id) { setLoading(false); return }
    setLoading(true)
    api<Tree>(`/trees/${id}/`).then((t) => {
      setTree(t); setName(t.name)
      setNodes(t.members.map(toNode)); setRels(t.relationships)
      fitted.current = false
      markDirty(false)
    }).catch((e) => setError(e.message)).finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  // Fit once the canvas is actually visible (tabs in a spread mount hidden).
  useEffect(() => {
    if (active && !loading && !fitted.current) {
      fitted.current = true
      setTimeout(() => flow.fitView({ padding: 0.25, maxZoom: 1.1 }), 60)
    }
  }, [active, loading, flow, nodes.length])

  const members = useMemo(() => new Map(nodes.map((n) => [n.id, { ...n.data.member, pos_x: n.position.x, pos_y: n.position.y }])), [nodes])

  // search highlight
  const q = query.trim().toLowerCase()
  const displayNodes = useMemo(() => nodes.map((n) => {
    const m = n.data.member
    const hay = `${m.first_name} ${m.last_name} ${m.birth_location} ${m.death_location} ${m.notes}`.toLowerCase()
    const match: MemberNodeData['match'] = !q ? null : hay.includes(q) ? 'hit' : 'dim'
    return n.data.match === match ? n : { ...n, data: { ...n.data, match } }
  }), [nodes, q])

  const edges: RelEdge[] = useMemo(() => rels.map((r) => {
    const a = members.get(r.source), b = members.get(r.target)
    const meta = relMeta(r.relationship_type)
    return {
      id: r.id, source: r.source, target: r.target, type: 'rel', ...handlesFor(r, a, b),
      data: { rel: r, label: relLabel(r, a) },
      markerEnd: meta.symmetric ? undefined : { type: MarkerType.ArrowClosed, color: evMeta(r.evidence_state).color, width: 14, height: 14 },
    }
  }), [rels, members])

  const updateMember = (m: TreeMember) => {
    setNodes((ns) => ns.map((n) => (n.id === m.id ? { ...n, data: { ...n.data, member: m } } : n)))
    markDirty(true)
  }

  const addMember = useCallback(() => {
    const r = wrap.current?.getBoundingClientRect()
    const p = r ? flow.screenToFlowPosition({ x: r.left + r.width / 2 - 75, y: r.top + r.height / 2 - 90 }) : { x: 0, y: 0 }
    const off = (nodes.length % 5) * 24
    const m = blankMember(Math.round(p.x + off), Math.round(p.y + off))
    setNodes((ns) => [...ns, toNode(m)])
    setSelected(m.id)
    markDirty(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flow, nodes.length, setNodes, markDirty])

  const onConnect = (c: Connection) => {
    if (!c.source || !c.target || c.source === c.target) return
    const a = members.get(c.source), b = members.get(c.target)
    const vertical = (c.sourceHandle === 'bottom' && c.targetHandle === 'top') || (c.sourceHandle === 'top' && c.targetHandle === 'bottom')
    let source = c.source, target = c.target
    if (vertical && a && b && a.pos_y > b.pos_y) { source = c.target; target = c.source } // upper card is the parent
    setRelDialog({
      existing: false,
      rel: { id: uid(), source, target, relationship_type: vertical ? 'parent' : 'spouse', evidence_state: 'documented', start_date: null, end_date: null, notes: '' },
    })
  }

  async function save() {
    setError('')
    const payload = {
      name: name.trim() || 'Untitled tree',
      viewport: flow.getViewport(),
      members: [...members.values()].map((m) => ({ ...m, pos_x: Math.round(m.pos_x), pos_y: Math.round(m.pos_y) })),
      relationships: rels,
    }
    try {
      let treeId = idRef.current
      let created: Tree | null = null
      if (!treeId) {
        created = await api<Tree>('/trees/', { method: 'POST', json: { name: payload.name } })
        treeId = created.id
        idRef.current = treeId
      }
      const t = await api<Tree>(`/trees/${treeId}/graph/`, { method: 'PUT', json: payload })
      markDirty(false)
      setTree(t)
      if (created) onCreated?.(t)
      onSaved?.(t)
    } catch (e) { setError((e as Error).message); throw e }
  }

  useImperativeHandle(ref, () => ({
    isDirty: () => dirty.current, save,
    zoomIn: () => flow.zoomIn(), zoomOut: () => flow.zoomOut(), addMember,
  }))

  if (loading) return <Spinner />
  const sel = selected ? members.get(selected) : null
  const tb = 'link-caps text-[13px] flex items-center gap-1 px-2 py-1 hover:bg-white/60 rounded-sm'

  return (
    <div className="flex flex-col flex-1 min-h-[560px]">
      {toolbar && (
        <div className="no-print bg-gt-lilac flex items-center gap-1 px-8 py-1.5 border-t border-white/60 flex-wrap" role="toolbar" aria-label="Tree tools">
          <button className={tb} onClick={addMember}><Plus className="w-4 h-4" />Add member</button>
          <button className={tb} onClick={() => flow.zoomIn()} aria-label="Zoom in"><ZoomIn className="w-4 h-4" />Zoom in</button>
          <button className={tb} onClick={() => flow.zoomOut()} aria-label="Zoom out"><ZoomOut className="w-4 h-4" />Zoom out</button>
          <span aria-hidden className="mx-5 h-5 w-px bg-gt-gray" />
          <label htmlFor={`tree-search-${id ?? 'new'}`} className="link-caps text-[13px] flex items-center gap-1"><Search className="w-4 h-4" />Search tree:</label>
          <input id={`tree-search-${id ?? 'new'}`} className="field flex-1 min-w-[160px] max-w-[380px] !py-0.5" value={query} onChange={(e) => setQuery(e.target.value)} />
          <button className={tb} onClick={() => setQuery('')}>× Clear</button>
        </div>
      )}
      <div className="flex items-center gap-3 px-6 py-2">
        <span className="hdr text-[14px]">{tree ? `Tree No. ${tree.number}` : 'New tree'}</span>
        <input aria-label="Tree name" className="font-header text-[17px] border-b border-transparent hover:border-gt-lilac focus:border-gt-blue outline-none min-w-[260px]"
          value={name} onChange={(e) => { setName(e.target.value); markDirty(true) }} />
        {tree?.is_synthetic && <span className="link-caps text-[10.5px] bg-tile-case text-tile-case-text px-2 py-0.5">Synthetic demo data</span>}
        <ErrorText>{error}</ErrorText>
      </div>
      <div ref={wrap} className="relative flex-1 border-t border-gt-lilac">
        <ReactFlow<MemberNode, RelEdge>
          nodes={displayNodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
          onNodeDragStop={() => markDirty(true)}
          onNodeClick={(_, n) => setSelected(n.id)}
          onEdgeClick={(_, e) => { const r = rels.find((x) => x.id === e.id); if (r) setRelDialog({ rel: r, existing: true }) }}
          onPaneClick={() => setSelected(null)}
          onConnect={onConnect}
          connectionMode={ConnectionMode.Loose}
          deleteKeyCode={null}
          minZoom={0.15} maxZoom={2.5}
          defaultViewport={tree?.viewport?.zoom ? { x: tree.viewport.x, y: tree.viewport.y, zoom: tree.viewport.zoom } : undefined}
          proOptions={{ hideAttribution: true }}
        >
          <Background gap={24} color="#ece9ef" />
        </ReactFlow>
        {nodes.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <p className="italic text-gt-gray/70">Empty tree. Use “Add member” to place the first family member.</p>
          </div>
        )}
        <div className="absolute left-3 bottom-3 bg-white/95 border border-gt-lilac px-3 py-2 text-[11px] space-y-0.5 pointer-events-none" aria-label="Connection legend">
          {EVIDENCE.map((e) => (
            <div key={e.value} className="flex items-center gap-2">
              <svg width="30" height="6" aria-hidden><line x1="0" y1="3" x2="30" y2="3" stroke={e.color} strokeWidth={e.width} strokeDasharray={e.dash} /></svg>
              {e.label}
            </div>
          ))}
        </div>
        {sel && (
          <MemberPanel member={sel} onChange={updateMember} onClose={() => setSelected(null)}
            onDelete={() => {
              setNodes((ns) => ns.filter((n) => n.id !== sel.id))
              setRels((rs) => rs.filter((r) => r.source !== sel.id && r.target !== sel.id))
              setSelected(null); markDirty(true)
            }} />
        )}
      </div>
      {relDialog && (
        <RelationshipDialog rel={relDialog.rel} members={members} onClose={() => setRelDialog(null)}
          onSave={(r) => {
            setRels((rs) => relDialog.existing ? rs.map((x) => (x.id === r.id ? r : x)) : [...rs, r])
            setRelDialog(null); markDirty(true)
          }}
          onDelete={relDialog.existing ? () => { setRels((rs) => rs.filter((x) => x.id !== relDialog.rel.id)); setRelDialog(null); markDirty(true) } : undefined} />
      )}
    </div>
  )
})

const TreeEditor = forwardRef<ViewerHandle, Props>(function TreeEditor(props, ref) {
  return <ReactFlowProvider><Inner {...props} ref={ref} /></ReactFlowProvider>
})

export default TreeEditor
