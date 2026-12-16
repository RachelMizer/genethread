import { useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import type { Spread } from '../lib/types'
import { fmtDate } from '../lib/format'
import { RecentTiles, SearchableList } from '../components/Records'
import { Submenu, SubBtn } from '../components/ui'

export default function SpreadCatalog() {
  const navigate = useNavigate()
  return (
    <div className="flex flex-col flex-1 min-h-0">
      <Submenu>
        <SubBtn onClick={() => navigate('/spreads/new')}><Plus className="w-4 h-4" />New Spread</SubBtn>
      </Submenu>
      <div className="px-8 py-6">
        <RecentTiles kind="spread" title="Recent Spreads" />
        <SearchableList<Spread> endpoint="/spreads/" label="Search spreads:" placeholder="Spread number, name or case number"
          onOpen={(s) => navigate(`/spreads/${s.id}`)}
          columns={[
            { head: 'No.', cell: (s) => s.number, className: 'w-16' },
            { head: 'Name', cell: (s) => s.name },
            { head: 'Case', cell: (s) => s.case_number ?? '—' },
            { head: 'Tabs', cell: (s) => s.tab_count },
            { head: 'Owner', cell: (s) => s.created_by_name },
            { head: 'Updated', cell: (s) => fmtDate(s.updated_at) },
          ]} />
      </div>
    </div>
  )
}
