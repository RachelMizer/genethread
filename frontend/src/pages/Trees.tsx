import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { FolderOpen, Plus, Save, X, ZoomIn, ZoomOut, FilePlus } from 'lucide-react'
import type { Tree, ViewerHandle } from '../lib/types'
import { fmtDate } from '../lib/format'
import { RecentTiles, RecordPicker, SearchableList } from '../components/Records'
import { Pipe, Submenu, SubBtn, Toast } from '../components/ui'
import { UnsavedGuard } from '../components/UnsavedGuard'
import TreeEditor from '../viewers/TreeEditor'

export default function TreesPage() {
  const { id } = useParams()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const editor = useRef<ViewerHandle>(null)
  const isNew = params.get('new') === '1'
  const [picker, setPicker] = useState(params.get('open') === '1')
  const [dirty, setDirty] = useState(false)
  const [toast, setToast] = useState('')
  const open = !!id || isNew
  useEffect(() => { if (params.get('open') === '1') setPicker(true) }, [params])
  useEffect(() => { setDirty(false) }, [id, isNew])

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <Submenu>
        <SubBtn onClick={() => navigate('/trees?new=1')}><FilePlus className="w-4 h-4" />New Tree</SubBtn>
        <SubBtn onClick={() => setPicker(true)}><FolderOpen className="w-4 h-4" />Open Tree</SubBtn>
        <SubBtn disabled={!open} onClick={() => editor.current?.zoomIn?.()}><ZoomIn className="w-4 h-4" />Zoom</SubBtn>
        <SubBtn disabled={!open} onClick={() => editor.current?.zoomOut?.()}><ZoomOut className="w-4 h-4" />Zoom out</SubBtn>
        <SubBtn disabled={!open} onClick={async () => { await editor.current?.save(); setToast('Tree saved') }}><Save className="w-4 h-4" />Save Tree</SubBtn>
        <SubBtn disabled={!open} onClick={() => navigate('/trees')}><X className="w-4 h-4" />Close Tree</SubBtn>
        <Pipe />
        <SubBtn disabled={!open} onClick={() => editor.current?.addMember?.()}><Plus className="w-4 h-4" />Add Member</SubBtn>
      </Submenu>
      {open ? (
        <TreeEditor key={id ?? 'new'} ref={editor} id={id ?? null} toolbar={false} onDirtyChange={setDirty}
          onCreated={(t) => { setDirty(false); navigate(`/trees/${t.id}`, { replace: true }) }} />
      ) : (
        <div className="px-8 py-6">
          <RecentTiles kind="tree" title="Recent Trees" />
          <SearchableList<Tree> endpoint="/trees/" label="Search trees:" placeholder="Tree number, tree name, member name, case number"
            onOpen={(t) => navigate(`/trees/${t.id}`)}
            columns={[
              { head: 'No.', cell: (t) => t.number, className: 'w-16' },
              { head: 'Name', cell: (t) => t.name },
              { head: 'Case', cell: (t) => t.case_number ?? '—' },
              { head: 'Members', cell: (t) => t.member_count ?? 0 },
              { head: 'Updated', cell: (t) => fmtDate(t.updated_at) },
            ]} />
        </div>
      )}
      {picker && <RecordPicker kind="tree" title="Open Tree" onClose={() => { setPicker(false); if (params.get('open')) setParams({}) }}
        onPick={(r) => { setPicker(false); navigate(`/trees/${r.id}`) }} />}
      <UnsavedGuard isDirty={() => editor.current?.isDirty() ?? false} dirtyHint={dirty}
        save={async () => { await editor.current?.save() }} message="Do you want to save this tree?" />
      {toast && <Toast message={toast} onDone={() => setToast('')} />}
    </div>
  )
}
