import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { Markdown } from 'tiptap-markdown'
import {
  Bold, Code, Download, Heading1, Heading2, Heading3, Italic, List, ListOrdered, Minus, Quote,
  Redo2, Strikethrough, Undo2, FileCode2,
} from 'lucide-react'
import { api } from '../lib/api'
import type { Note, ViewerHandle } from '../lib/types'
import { CaseSelect } from '../components/UploadForms'
import { ErrorText, Spinner } from '../components/ui'
import { fmtDate } from '../lib/format'

interface Props {
  id: string | null
  onCreated?: (note: Note) => void
  onSaved?: (note: Note) => void
  onDirtyChange?: (dirty: boolean) => void
}

function getMarkdown(editor: ReturnType<typeof useEditor>): string {
  // tiptap-markdown stores its serializer on editor.storage.markdown
  const storage = editor?.storage as unknown as { markdown?: { getMarkdown: () => string } }
  return storage?.markdown?.getMarkdown() ?? ''
}

/** Markdown note editor: edit in a regular (rich) view, saved as Markdown. */
const NoteEditor = forwardRef<ViewerHandle, Props>(function NoteEditor({ id, onCreated, onSaved, onDirtyChange }, ref) {
  const [note, setNote] = useState<Note | null>(null)
  const [title, setTitle] = useState('Untitled note')
  const [caseId, setCaseId] = useState('')
  const [loading, setLoading] = useState(!!id)
  const [error, setError] = useState('')
  const [sourceMode, setSourceMode] = useState(false)
  const [source, setSource] = useState('')
  const dirty = useRef(false)
  const idRef = useRef(id)

  const markDirty = (d: boolean) => {
    if (dirty.current !== d) { dirty.current = d; onDirtyChange?.(d) }
  }

  const editor = useEditor({
    extensions: [StarterKit, Markdown.configure({ html: false, tightLists: true, linkify: true, breaks: false })],
    content: '',
    editorProps: { attributes: { class: 'note-prose min-h-[50vh] px-9 py-5', 'aria-label': 'Note content' } },
    onUpdate: () => markDirty(true),
  })

  const active = useEditorState({
    editor,
    selector: ({ editor: e }) => e ? {
      h1: e.isActive('heading', { level: 1 }), h2: e.isActive('heading', { level: 2 }), h3: e.isActive('heading', { level: 3 }),
      bold: e.isActive('bold'), italic: e.isActive('italic'), strike: e.isActive('strike'),
      bullet: e.isActive('bulletList'), ordered: e.isActive('orderedList'), quote: e.isActive('blockquote'), code: e.isActive('code'),
    } : null,
  })

  useEffect(() => {
    idRef.current = id
    if (!id || !editor) { setLoading(false); return }
    let cancelled = false
    setLoading(true)
    api<Note>(`/notes/${id}/`)
      .then((n) => {
        if (cancelled || editor.isDestroyed) return
        setNote(n); setTitle(n.title); setCaseId(n.case ?? '')
        editor.commands.setContent(n.content_md ?? '', { emitUpdate: false })
        markDirty(false)
      })
      .catch((e) => { if (!cancelled) setError(e.message) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, editor])

  function currentMarkdown() {
    return sourceMode ? source : getMarkdown(editor)
  }

  useImperativeHandle(ref, () => ({
    isDirty: () => dirty.current,
    save: async () => {
      const body = { title: title.trim() || 'Untitled note', content_md: currentMarkdown(), case: caseId || null }
      setError('')
      try {
        if (idRef.current) {
          const n = await api<Note>(`/notes/${idRef.current}/`, { method: 'PATCH', json: body })
          markDirty(false); setNote(n); onSaved?.(n)
        } else {
          const n = await api<Note>('/notes/', { method: 'POST', json: body })
          markDirty(false); idRef.current = n.id; setNote(n); onCreated?.(n); onSaved?.(n)
        }
      } catch (e) { setError((e as Error).message); throw e }
    },
  }))

  function toggleSource() {
    if (!editor) return
    if (sourceMode) {
      editor.commands.setContent(source, { emitUpdate: false })
    } else {
      setSource(getMarkdown(editor))
    }
    setSourceMode(!sourceMode)
  }

  const B = ({ on, label, icon, run }: { on?: boolean; label: string; icon: React.ReactNode; run: () => void }) => (
    <button type="button" aria-label={label} title={label} aria-pressed={on} disabled={sourceMode}
      onMouseDown={(e) => e.preventDefault()} onClick={run}
      className={`p-1.5 rounded-sm hover:bg-white/70 ${on ? 'bg-white text-gt-blue' : ''}`}>{icon}</button>
  )
  const i = 'w-[18px] h-[18px]'

  return (
    <div className="flex flex-col min-h-0 flex-1">
      <div className="no-print bg-gt-lilac flex items-center gap-0.5 px-5 py-1 flex-wrap border-t border-white/60" role="toolbar" aria-label="Markdown formatting">
        <B label="Heading 1" on={active?.h1} icon={<Heading1 className={i} />} run={() => editor?.chain().focus().toggleHeading({ level: 1 }).run()} />
        <B label="Heading 2" on={active?.h2} icon={<Heading2 className={i} />} run={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()} />
        <B label="Heading 3" on={active?.h3} icon={<Heading3 className={i} />} run={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()} />
        <span className="w-px h-5 bg-gt-gray/40 mx-1" />
        <B label="Bold" on={active?.bold} icon={<Bold className={i} />} run={() => editor?.chain().focus().toggleBold().run()} />
        <B label="Italic" on={active?.italic} icon={<Italic className={i} />} run={() => editor?.chain().focus().toggleItalic().run()} />
        <B label="Strikethrough" on={active?.strike} icon={<Strikethrough className={i} />} run={() => editor?.chain().focus().toggleStrike().run()} />
        <B label="Inline code" on={active?.code} icon={<Code className={i} />} run={() => editor?.chain().focus().toggleCode().run()} />
        <span className="w-px h-5 bg-gt-gray/40 mx-1" />
        <B label="Bulleted list" on={active?.bullet} icon={<List className={i} />} run={() => editor?.chain().focus().toggleBulletList().run()} />
        <B label="Numbered list" on={active?.ordered} icon={<ListOrdered className={i} />} run={() => editor?.chain().focus().toggleOrderedList().run()} />
        <B label="Quote" on={active?.quote} icon={<Quote className={i} />} run={() => editor?.chain().focus().toggleBlockquote().run()} />
        <B label="Divider" icon={<Minus className={i} />} run={() => editor?.chain().focus().setHorizontalRule().run()} />
        <span className="w-px h-5 bg-gt-gray/40 mx-1" />
        <B label="Undo" icon={<Undo2 className={i} />} run={() => editor?.chain().focus().undo().run()} />
        <B label="Redo" icon={<Redo2 className={i} />} run={() => editor?.chain().focus().redo().run()} />
        <span className="flex-1" />
        <button type="button" onClick={toggleSource} aria-pressed={sourceMode}
          className={`link-caps text-[11.5px] px-2 py-1 rounded-sm flex items-center gap-1 hover:bg-white/70 ${sourceMode ? 'bg-white text-gt-blue' : ''}`}>
          <FileCode2 className="w-4 h-4" /> {sourceMode ? 'Rich view' : 'Markdown source'}
        </button>
        {note && (
          <a href={`/api/v1/notes/${note.id}/download/`} className="link-caps text-[11.5px] px-2 py-1 rounded-sm flex items-center gap-1 hover:bg-white/70">
            <Download className="w-4 h-4" /> .md
          </a>
        )}
      </div>
      <div className="flex items-center gap-4 px-9 pt-4 flex-wrap">
        <input aria-label="Note title" className="font-header text-[22px] flex-1 min-w-[240px] border-b border-transparent hover:border-gt-lilac focus:border-gt-blue outline-none"
          value={title} onChange={(e) => { setTitle(e.target.value); markDirty(true) }} />
        <label className="flex items-center gap-2 text-[12.5px]">
          <span className="link-caps">Case</span>
          <CaseSelect value={caseId} onChange={(v) => { setCaseId(v); markDirty(true) }} />
        </label>
        {note && <span className="text-[12px] italic text-gt-gray/70">Saved {fmtDate(note.updated_at)}</span>}
      </div>
      {note?.archived_at && (
        <p role="status" className="mx-9 mt-3 px-3 py-2 bg-tile-case text-tile-case-text text-[13px]">
          This note is in the archive and will be permanently deleted on {fmtDate(note.purge_at)}.
          Restore it from Notes &gt; Archive to keep it.
        </p>
      )}
      <ErrorText>{error}</ErrorText>
      {loading && <Spinner label="Loading note…" />}
      {sourceMode ? (
        <textarea aria-label="Markdown source" className="font-mono text-[13px] flex-1 min-h-[50vh] mx-9 my-4 p-3 border border-gt-lilac outline-none"
          value={source} onChange={(e) => { setSource(e.target.value); markDirty(true) }} />
      ) : (
        <EditorContent editor={editor} className={`flex-1 ${loading ? 'invisible' : ''}`} />
      )}
    </div>
  )
})

export default NoteEditor
