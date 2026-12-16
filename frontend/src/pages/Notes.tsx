import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Archive, ArchiveRestore, Ban, FilePlus, FolderOpen, Save, SaveAll } from 'lucide-react'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import type { Note, ViewerHandle } from '../lib/types'
import { fmtDate } from '../lib/format'
import { RecentTiles, RecordPicker, SearchableList } from '../components/Records'
import { Btn, ErrorText, Modal, SectionTitle, Submenu, SubBtn, Toast } from '../components/ui'
import { UnsavedGuard } from '../components/UnsavedGuard'
import NoteEditor from '../viewers/NoteEditor'

function daysLeft(iso: string | null) {
  if (!iso) return ''
  const d = Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000)
  return d <= 0 ? 'today' : d === 1 ? '1 day' : `${d} days`
}

function OptionBtn({ label, onClick, disabled, title, children }: {
  label: string; onClick: () => void; disabled?: boolean; title?: string; children: React.ReactNode
}) {
  return (
    <button aria-label={label} title={title ?? label} disabled={disabled} onClick={onClick}
      className="p-1 rounded-sm text-gt-gray hover:bg-gt-lilac hover:text-gt-purple disabled:hover:bg-transparent">
      {children}
    </button>
  )
}

export default function NotesPage() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const isNew = params.get('new') === '1'
  const isManager = !!user?.is_manager
  // The archive is visible only to site managers.
  const showArchive = isManager && params.get('archive') === '1'
  const archiveDays = user?.archive_days ?? 30
  const editor = useRef<ViewerHandle>(null)
  const [dirty, setDirty] = useState(false)
  const [picker, setPicker] = useState(false)
  const [toast, setToast] = useState('')
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const discarding = useRef(false)
  const open = !!id || isNew
  useEffect(() => { setDirty(false); discarding.current = false }, [id, isNew])

  // Cancel: leave without saving (skips the "save?" prompt). Confirms first if there are edits.
  function discardAndClose() {
    discarding.current = true
    setConfirmCancel(false)
    setDirty(false)
    navigate('/notes')
  }
  function cancel() {
    if (editor.current?.isDirty()) setConfirmCancel(true)
    else discardAndClose()
  }

  const save = async () => { if (!editor.current) return; await editor.current.save(); setToast('Note saved') }
  const canManage = (n: Note) => !!user && (user.is_manager || n.created_by_name === user.username)

  async function archive(n: Note) {
    setError('')
    try {
      await api(`/notes/${n.id}/archive/`, { method: 'POST' })
      setRefresh((r) => r + 1)
      setToast(isManager
        ? `“${n.title}” moved to the archive for ${archiveDays} days`
        : `“${n.title}” archived. A site manager can restore it within ${archiveDays} days.`)
    } catch (e) { setError((e as Error).message) }
  }
  async function restore(n: Note) {
    setError('')
    try {
      await api(`/notes/${n.id}/restore/`, { method: 'POST' })
      setRefresh((r) => r + 1)
      setToast(`“${n.title}” restored`)
    } catch (e) { setError((e as Error).message) }
  }

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <Submenu>
        <SubBtn onClick={() => navigate('/notes?new=1')}><FilePlus className="w-4 h-4" />New Note</SubBtn>
        <SubBtn onClick={() => setPicker(true)}><FolderOpen className="w-4 h-4" />Open Note</SubBtn>
        <SubBtn disabled={!open} onClick={save}><Save className="w-4 h-4" />Save</SubBtn>
        <SubBtn disabled={!open} onClick={async () => { await editor.current?.save(); setDirty(false); navigate('/notes') }}><SaveAll className="w-4 h-4" />Save and Close</SubBtn>
        <SubBtn disabled={!open} onClick={cancel}><Ban className="w-4 h-4" />Cancel</SubBtn>
        {isManager && (
          <SubBtn className="ml-auto" onClick={() => navigate(showArchive ? '/notes' : '/notes?archive=1')}>
            <Archive className="w-4 h-4" />{showArchive ? 'Back to Notes' : 'Archive'}
          </SubBtn>
        )}
      </Submenu>
      {open ? (
        <NoteEditor key={id ?? 'new'} ref={editor} id={id ?? null} onDirtyChange={setDirty}
          onCreated={(n) => { setDirty(false); navigate(`/notes/${n.id}`, { replace: true }) }} />
      ) : showArchive ? (
        <div className="px-8 py-6">
          <SectionTitle>Notes Archive</SectionTitle>
          <p className="text-[13px] mb-2 max-w-[1190px]">
            Archived items are kept for {archiveDays} days and can be restored at any time before then. After that they are
            permanently deleted automatically. Only site managers can see the archive.
          </p>
          <ErrorText>{error}</ErrorText>
          <SearchableList<Note> endpoint="/notes/" query="&archived=1" refreshKey={refresh}
            label="Search archive:" placeholder="Title, content or case number" emptyText="The archive is empty."
            columns={[
              { head: 'No.', cell: (n) => n.number, className: 'w-16' },
              { head: 'Title', cell: (n) => n.title },
              { head: 'Case', cell: (n) => n.case_number ?? '—' },
              { head: 'Archived', cell: (n) => `${fmtDate(n.archived_at)}${n.archived_by_name ? ` by ${n.archived_by_name}` : ''}` },
              { head: 'Deleted in', cell: (n) => <span title={`Permanently deleted on ${fmtDate(n.purge_at)}`}>{daysLeft(n.purge_at)}</span> },
              {
                head: 'Options', className: 'w-24 text-center', noOpen: true,
                cell: (n) => (
                  <OptionBtn label={`Restore ${n.title}`} title="Restore from archive" onClick={() => restore(n)}>
                    <ArchiveRestore className="w-[18px] h-[18px]" />
                  </OptionBtn>
                ),
              },
            ]} />
        </div>
      ) : (
        <div className="px-8 py-6">
          <RecentTiles kind="note" title="Recent Notes" refreshKey={refresh} />
          <ErrorText>{error}</ErrorText>
          <SearchableList<Note> endpoint="/notes/" label="Search notes:" placeholder="Title, content or case number"
            refreshKey={refresh} onOpen={(n) => navigate(`/notes/${n.id}`)}
            columns={[
              { head: 'No.', cell: (n) => n.number, className: 'w-16' },
              { head: 'Title', cell: (n) => n.title },
              { head: 'Case', cell: (n) => n.case_number ?? '—' },
              { head: 'Author', cell: (n) => n.created_by_name },
              { head: 'Updated', cell: (n) => fmtDate(n.updated_at) },
              {
                head: 'Options', className: 'w-24 text-center', noOpen: true,
                cell: (n) => (
                  <OptionBtn label={`Archive ${n.title}`} title={canManage(n) ? `Send to archive (site managers can restore it for ${archiveDays} days)` : 'Only the author or a site manager can archive this note'}
                    disabled={!canManage(n)} onClick={() => archive(n)}>
                    <Archive className="w-[18px] h-[18px]" />
                  </OptionBtn>
                ),
              },
            ]} />
        </div>
      )}
      {picker && <RecordPicker kind="note" title="Open Note" onClose={() => setPicker(false)}
        onPick={(r) => { setPicker(false); navigate(`/notes/${r.id}`) }} />}
      {confirmCancel && (
        <Modal title={isNew ? 'Cancel new note' : 'Cancel changes'} onClose={() => setConfirmCancel(false)}
          footer={<>
            <Btn variant="danger" onClick={discardAndClose}>{isNew ? 'Discard note' : 'Discard changes'}</Btn>
            <Btn variant="ghost" onClick={() => setConfirmCancel(false)}>Keep editing</Btn>
          </>}>
          <p>{isNew ? 'This note has not been saved. Discard it?' : 'Your unsaved changes to this note will be lost. Discard them?'}</p>
        </Modal>
      )}
      <UnsavedGuard isDirty={() => !discarding.current && (editor.current?.isDirty() ?? false)} dirtyHint={dirty}
        save={async () => { await editor.current?.save() }} message="Do you want to save this note?" />
      {toast && <Toast message={toast} onDone={() => setToast('')} />}
    </div>
  )
}
