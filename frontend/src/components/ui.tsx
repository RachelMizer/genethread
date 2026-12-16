import { useEffect, useRef, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'

export function Modal({ title, onClose, children, wide, footer }: {
  title: string; onClose: () => void; children: ReactNode; wide?: boolean | 'xl'; footer?: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', h)
    ref.current?.querySelector<HTMLElement>('input,select,textarea,button')?.focus()
    return () => window.removeEventListener('keydown', h)
  }, [onClose])
  const width = wide === 'xl' ? 'w-[min(1100px,94vw)]' : wide ? 'w-[min(760px,94vw)]' : 'w-[min(480px,94vw)]'
  return (
    <div className="fixed inset-0 z-50 bg-black/35 flex items-center justify-center p-4" onMouseDown={onClose}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title}
        className={`${width} max-h-[92vh] flex flex-col bg-white shadow-xl border border-gt-lilac`}
        onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between bg-gt-lilac px-4 py-2">
          <h2 className="hdr text-[16px]">{title}</h2>
          <button aria-label="Close dialog" onClick={onClose} className="p-1 hover:text-gt-blue"><X className="w-4 h-4" /></button>
        </div>
        <div className="p-4 overflow-auto">{children}</div>
        {footer && <div className="px-4 py-3 border-t border-gt-lilac flex justify-end gap-2">{footer}</div>}
      </div>
    </div>
  )
}

export function Btn({ children, variant = 'default', ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'default' | 'primary' | 'danger' | 'ghost'
}) {
  const styles = {
    default: 'border border-gt-gray/40 bg-white hover:bg-gt-sky/40',
    primary: 'bg-gt-blue text-white hover:bg-[#004c88] border border-gt-blue',
    danger: 'bg-gt-red text-white hover:bg-[#7c0016] border border-gt-red',
    ghost: 'hover:bg-gt-sky/40',
  }[variant]
  return (
    <button {...rest} className={`link-caps text-[12.5px] px-3 py-1.5 rounded-sm transition-colors ${styles} ${rest.className ?? ''}`}>
      {children}
    </button>
  )
}

/** Yes / No / Cancel prompt used when closing tabs and spreads. */
export function SavePrompt({ message, onYes, onNo, onCancel }: {
  message: string; onYes: () => void; onNo: () => void; onCancel: () => void
}) {
  return (
    <Modal title="Unsaved changes" onClose={onCancel}
      footer={<>
        <Btn variant="primary" onClick={onYes}>Yes</Btn>
        <Btn onClick={onNo}>No</Btn>
        <Btn variant="ghost" onClick={onCancel}>Cancel</Btn>
      </>}>
      <p>{message}</p>
    </Modal>
  )
}

export function Submenu({ children }: { children: ReactNode }) {
  return (
    <div className="no-print bg-gt-lilac min-h-[47px] flex items-center gap-1 px-8 flex-wrap shrink-0" role="toolbar">
      {children}
    </div>
  )
}

export function SubBtn({ children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...rest}
      className={`hdr text-[16px] px-3 py-1.5 rounded-sm hover:bg-white/60 hover:text-gt-blue transition-colors flex items-center gap-1.5 ${rest.className ?? ''}`}>
      {children}
    </button>
  )
}

export function Pipe() {
  return <span aria-hidden className="mx-4 h-7 w-[2px] bg-gt-gray inline-block" />
}

export function Dropdown({ label, items }: { label: string; items: { label: string; onClick: () => void }[] }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    window.addEventListener('mousedown', h)
    return () => window.removeEventListener('mousedown', h)
  }, [open])
  return (
    <div className="relative" ref={ref}>
      <SubBtn aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{label}</SubBtn>
      {open && (
        <div role="menu" className="absolute left-0 top-full z-40 bg-white border border-gt-lilac shadow-lg min-w-[190px] py-1">
          {items.map((it) => (
            <button key={it.label} role="menuitem"
              className="block w-full text-left px-4 py-1.5 link-caps text-[12.5px] hover:bg-tile-spread hover:text-gt-purple"
              onClick={() => { setOpen(false); it.onClick() }}>
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-end justify-between border-b-2 border-gt-gray pb-0.5 mb-5">
      <h2 className="hdr text-gt-blue text-[20px]">{children}</h2>
      {right}
    </div>
  )
}

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return <p className="text-gt-gray/70 italic p-4" role="status">{label}</p>
}

export function ErrorText({ children }: { children: ReactNode }) {
  if (!children) return null
  return <p role="alert" className="text-gt-red text-[13px] my-2">{children}</p>
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-[13px]">
      <span className="font-bold">{label}</span>
      {children}
    </label>
  )
}

export function Toast({ message, onDone }: { message: string; onDone: () => void }) {
  useEffect(() => { const t = setTimeout(onDone, 2500); return () => clearTimeout(t) }, [onDone])
  return (
    <div role="status" className="fixed bottom-12 right-10 z-50 bg-gt-gray text-white px-4 py-2 shadow-lg link-caps text-[12px]">
      {message}
    </div>
  )
}
