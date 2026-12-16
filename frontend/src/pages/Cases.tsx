import { useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { FolderOpen, Upload, X, ZoomIn, ZoomOut } from 'lucide-react'
import type { Case, ViewerHandle } from '../lib/types'
import { fmtDate } from '../lib/format'
import { RecentTiles, RecordPicker, SearchableList } from '../components/Records'
import { Submenu, SubBtn } from '../components/ui'
import { UploadCaseModal } from '../components/UploadForms'
import CaseViewer from '../viewers/CaseViewer'

export default function CasesPage() {
  const { id } = useParams()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const viewer = useRef<ViewerHandle>(null)
  const [picker, setPicker] = useState(false)
  return (
    <div className="flex flex-col flex-1 min-h-0">
      <Submenu>
        <SubBtn onClick={() => setPicker(true)}><FolderOpen className="w-4 h-4" />Open Case</SubBtn>
        <SubBtn onClick={() => setParams({ upload: '1' })}><Upload className="w-4 h-4" />Upload Case File</SubBtn>
        <SubBtn disabled={!id} onClick={() => viewer.current?.zoomIn?.()}><ZoomIn className="w-4 h-4" />Zoom</SubBtn>
        <SubBtn disabled={!id} onClick={() => viewer.current?.zoomOut?.()}><ZoomOut className="w-4 h-4" />Zoom out</SubBtn>
        <SubBtn disabled={!id} onClick={() => navigate('/cases')}><X className="w-4 h-4" />Close</SubBtn>
      </Submenu>
      {id ? <CaseViewer key={id} id={id} ref={viewer} /> : (
        <div className="px-8 py-6">
          <RecentTiles kind="case" title="Recent Cases" />
          <SearchableList<Case> endpoint="/cases/" label="Search cases:" placeholder="Case number, subject name, title, agency"
            onOpen={(c) => navigate(`/cases/${c.id}`)}
            columns={[
              { head: 'Case No.', cell: (c) => c.case_number, className: 'w-28' },
              { head: 'Subject', cell: (c) => c.subject_display },
              { head: 'Title', cell: (c) => c.title },
              { head: 'Status', cell: (c) => <span className="capitalize">{c.status}</span> },
              { head: 'Received', cell: (c) => fmtDate(c.created_at) },
            ]} />
        </div>
      )}
      {picker && <RecordPicker kind="case" title="Open Case" onClose={() => setPicker(false)} onPick={(r) => { setPicker(false); navigate(`/cases/${r.id}`) }} />}
      {params.get('upload') === '1' && <UploadCaseModal onClose={() => setParams({})} onDone={(c) => { setParams({}); navigate(`/cases/${c.id}`) }} />}
    </div>
  )
}
