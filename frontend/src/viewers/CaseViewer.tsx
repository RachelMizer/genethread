import { forwardRef, useImperativeHandle, useState } from 'react'
import { Document, Page, pdfjs } from 'react-pdf'
import 'react-pdf/dist/Page/AnnotationLayer.css'
import 'react-pdf/dist/Page/TextLayer.css'
import { ZoomIn, ZoomOut } from 'lucide-react'
import { useApi } from '../lib/hooks'
import type { Case, ViewerHandle } from '../lib/types'
import { fmtBytes, fmtDate } from '../lib/format'
import { ErrorText, Spinner } from '../components/ui'

pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()

interface Props { id: string; toolbar?: boolean }

const CaseViewer = forwardRef<ViewerHandle, Props>(function CaseViewer({ id, toolbar }, ref) {
  const { data: c, error } = useApi<Case>(`/cases/${id}/`)
  const [scale, setScale] = useState(1.1)
  const [pages, setPages] = useState(0)
  const zoomIn = () => setScale((s) => Math.min(3, +(s + 0.2).toFixed(2)))
  const zoomOut = () => setScale((s) => Math.max(0.4, +(s - 0.2).toFixed(2)))
  useImperativeHandle(ref, () => ({ isDirty: () => false, save: async () => {}, zoomIn, zoomOut }))

  if (error) return <ErrorText>{error}</ErrorText>
  if (!c) return <Spinner />
  return (
    <div className="flex flex-col min-h-0 flex-1">
      {toolbar && (
        <div className="no-print bg-gt-lilac flex items-center gap-2 px-8 py-1.5 border-t border-white/60" role="toolbar" aria-label="Case file zoom">
          <button className="link-caps text-[13px] flex items-center gap-1 px-2 py-1 hover:bg-white/60" onClick={zoomIn}><ZoomIn className="w-4 h-4" />Zoom in</button>
          <button className="link-caps text-[13px] flex items-center gap-1 px-2 py-1 hover:bg-white/60" onClick={zoomOut}><ZoomOut className="w-4 h-4" />Zoom out</button>
          <span className="text-[12px] ml-2">{Math.round(scale * 100)}%</span>
        </div>
      )}
      <div className="px-10 py-4 grid grid-cols-[max-content_1fr_max-content_1fr] gap-x-5 gap-y-0.5 text-[14px]">
        <span className="font-bold">Case NO:</span><span className="text-tile-case-text font-bold">{c.case_number}</span>
        <span className="font-bold">Subject:</span><span>{c.subject_display || '—'}</span>
        <span className="font-bold">Title:</span><span>{c.title || '—'}</span>
        <span className="font-bold">Status:</span><span className="capitalize">{c.status}</span>
        <span className="font-bold">Agency:</span><span>{c.agency || '—'}</span>
        <span className="font-bold">Case type:</span><span>{c.case_type || '—'}</span>
        <span className="font-bold">Legal basis:</span><span>{c.legal_basis || '—'}</span>
        <span className="font-bold">Received:</span><span>{fmtDate(c.created_at)}</span>
        {c.has_file && <><span className="font-bold">File:</span><span className="col-span-3">{c.original_filename} · {fmtBytes(c.file_size)} · <span className="font-mono text-[11.5px]">SHA-256 {c.file_sha256}</span></span></>}
      </div>
      {c.is_synthetic && <p className="mx-10 mb-2 link-caps text-[11px] bg-tile-case text-tile-case-text px-2 py-0.5 w-fit">Synthetic demo data</p>}
      <div className="flex-1 overflow-auto bg-[#e9e7ec] p-6">
        {c.has_file ? (
          <Document file={`/api/v1/cases/${c.id}/file/`} onLoadSuccess={({ numPages }) => setPages(numPages)}
            loading={<Spinner label="Loading case file…" />} error={<ErrorText>Could not display this PDF.</ErrorText>}
            className="flex flex-col items-center gap-5">
            {Array.from({ length: pages }, (_, i) => (
              <Page key={i} pageNumber={i + 1} scale={scale} className="shadow-md" />
            ))}
          </Document>
        ) : <p className="italic">No case file uploaded for this case.</p>}
      </div>
    </div>
  )
})

export default CaseViewer
