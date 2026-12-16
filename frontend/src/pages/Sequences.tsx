import { useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { FolderOpen, GitCompareArrows, ListTree, Upload, X } from 'lucide-react'
import type { Sequence } from '../lib/types'
import { fmtBytes, fmtDate } from '../lib/format'
import { RecentTiles, RecordPicker, SearchableList } from '../components/Records'
import { Submenu, SubBtn } from '../components/ui'
import { UploadSequenceModal } from '../components/UploadForms'
import SequenceViewer from '../viewers/SequenceViewer'

export default function SequencesPage() {
  const { id } = useParams()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const [picker, setPicker] = useState(false)
  const uploading = params.get('upload') === '1'
  return (
    <div className="flex flex-col flex-1 min-h-0">
      <Submenu>
        <SubBtn onClick={() => setParams({ upload: '1' })}><Upload className="w-4 h-4" />Upload Sequence</SubBtn>
        <SubBtn onClick={() => setPicker(true)}><FolderOpen className="w-4 h-4" />Open Sequence</SubBtn>
        <SubBtn disabled={!id} onClick={() => navigate('/sequences')}><X className="w-4 h-4" />Close</SubBtn>
        <SubBtn className="ml-auto" onClick={() => navigate(id ? `/sequences/comparisons/new?left=${id}` : '/sequences/comparisons/new')}><GitCompareArrows className="w-4 h-4" />{id ? 'Compare This Sequence' : 'New Comparison'}</SubBtn>
        <SubBtn onClick={() => navigate('/sequences/comparisons')}><ListTree className="w-4 h-4" />Comparisons</SubBtn>
      </Submenu>
      {id ? <SequenceViewer key={id} id={id} /> : (
        <div className="px-8 py-6">
          <RecentTiles kind="sequence" title="Recent Sequences" />
          <SearchableList<Sequence> endpoint="/sequences/" label="Search sequences:" placeholder="Sequence number, subject name, CODIS Specimen ID, case number"
            onOpen={(s) => navigate(`/sequences/${s.id}`)}
            columns={[
              { head: 'No.', cell: (s) => s.number, className: 'w-16' },
              { head: 'Subject', cell: (s) => s.subject_display },
              { head: 'Case', cell: (s) => s.case_number ?? '—' },
              { head: 'Format', cell: (s) => s.format_display },
              { head: 'Size', cell: (s) => fmtBytes(s.file_size) },
              { head: 'Received', cell: (s) => fmtDate(s.received_date || s.created_at) },
            ]} />
        </div>
      )}
      {picker && <RecordPicker kind="sequence" title="Open Sequence" onClose={() => setPicker(false)} onPick={(r) => { setPicker(false); navigate(`/sequences/${r.id}`) }} />}
      {uploading && <UploadSequenceModal onClose={() => setParams({})} onDone={(s) => { setParams({}); navigate(`/sequences/${s.id}`) }} />}
    </div>
  )
}
