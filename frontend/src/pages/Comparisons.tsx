import { useRef, useState } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, FolderOpen, GitCompareArrows, X } from 'lucide-react'
import type { Comparison, ViewerHandle } from '../lib/types'
import { fmtDate } from '../lib/format'
import { RecentTiles, RecordPicker, SearchableList } from '../components/Records'
import { Submenu, SubBtn } from '../components/ui'
import { NewComparisonModal } from '../components/ComparisonForms'
import ComparisonViewer from '../viewers/ComparisonViewer'

/** Sequence Library > Comparisons: list, create (/sequences/comparisons/new) and view. */
export default function ComparisonsPage() {
  const { id } = useParams()
  const location = useLocation()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [picker, setPicker] = useState(false)
  const viewer = useRef<ViewerHandle>(null)
  const creating = location.pathname.endsWith('/comparisons/new')
  const showId = id && !creating ? id : null

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <Submenu>
        <SubBtn onClick={() => navigate('/sequences')}><ArrowLeft className="w-4 h-4" />Sequence Library</SubBtn>
        <SubBtn onClick={() => navigate('/sequences/comparisons/new')}><GitCompareArrows className="w-4 h-4" />New Comparison</SubBtn>
        <SubBtn onClick={() => setPicker(true)}><FolderOpen className="w-4 h-4" />Open Comparison</SubBtn>
        <SubBtn disabled={!showId} onClick={() => navigate('/sequences/comparisons')}><X className="w-4 h-4" />Close</SubBtn>
      </Submenu>
      {showId ? <ComparisonViewer key={showId} ref={viewer} id={showId} /> : (
        <div className="px-8 py-6">
          <RecentTiles kind="comparison" title="Recent Comparisons" />
          <SearchableList<Comparison> endpoint="/comparisons/" label="Search comparisons:"
            placeholder="Comparison or sequence number, subject name, CODIS Specimen ID, case number"
            onOpen={(c) => navigate(`/sequences/comparisons/${c.id}`)}
            columns={[
              { head: 'No.', cell: (c) => c.number, className: 'w-16' },
              { head: 'Name', cell: (c) => c.name },
              { head: 'Sample A', cell: (c) => c.left_label },
              { head: 'Sample B', cell: (c) => c.right_label },
              { head: 'Hypothesis', cell: (c) => c.hypothesis_display },
              { head: 'Loci sharing', cell: (c) => c.share_any || '—' },
              { head: 'Case', cell: (c) => c.case_number ?? '—' },
              { head: 'Run', cell: (c) => fmtDate(c.run_at) },
            ]} />
        </div>
      )}
      {picker && <RecordPicker kind="comparison" title="Open Comparison" onClose={() => setPicker(false)}
        onPick={(r) => { setPicker(false); navigate(`/sequences/comparisons/${r.id}`) }} />}
      {creating && <NewComparisonModal leftId={params.get('left')} onClose={() => navigate('/sequences/comparisons')}
        onDone={(c) => navigate(`/sequences/comparisons/${c.id}`, { replace: true })} />}
    </div>
  )
}
