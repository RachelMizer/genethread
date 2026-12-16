import type { ReactNode } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { BookOpen, FileText, FolderOpen, Layers, Network } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { useNow } from '../lib/hooks'

function SideSection({ icon, to, label, subs }: {
  icon: ReactNode; to: string; label: ReactNode; subs: { to: string; label: string }[]
}) {
  return (
    <div className="mb-5 text-center">
      <NavLink
        to={to}
        end
        className={({ isActive }) =>
          `inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded transition-colors link-caps font-bold text-[15px] text-gt-purple/85 hover:bg-tile-spread hover:text-gt-purple ${isActive ? 'bg-tile-spread text-gt-purple' : ''}`
        }
      >
        <span aria-hidden className="opacity-70">{icon}</span>
        {/* tight leading so a wrapped label reads as one link */}
        <span className="leading-[1.1]">{label}</span>
      </NavLink>
      {subs.map((s) => (
        <Link key={s.to} to={s.to}
          className="block mx-auto w-fit px-2 py-1 rounded link-caps text-[13px] leading-[1.15] text-gt-gray hover:bg-gt-sky/50 hover:text-gt-blue transition-colors">
          + {s.label}
        </Link>
      ))}
    </div>
  )
}

function Sidebar() {
  const { logout } = useAuth()
  const navigate = useNavigate()
  const ic = 'w-4 h-4'
  return (
    <nav aria-label="Main menu" className="no-print w-[250px] shrink-0 bg-white flex flex-col pb-10">
      <Link to="/" aria-label="GeneThread home" className="block px-2 pt-14 pb-10">
        <img src="/logo.png" alt="GeneThread" className="w-[226px] mx-auto" />
      </Link>
      <h2 className="hdr text-center text-gt-blue text-[24px] underline underline-offset-4 decoration-2 mb-5">Menu</h2>
      <SideSection icon={<Layers className={ic} />} to="/spreads" label="Spread Catalog"
        subs={[{ to: '/spreads/new', label: 'New Spread' }]} />
      <SideSection icon={<FileText className={ic} />} to="/notes" label="Notes"
        subs={[{ to: '/notes?new=1', label: 'New Note' }]} />
      <SideSection icon={<BookOpen className={ic} />} to="/sequences" label={<>Sequence<br />Library</>}
        subs={[{ to: '/sequences?upload=1', label: 'Upload Sequence' }, { to: '/sequences/comparisons/new', label: 'Create New Comparison' }]} />
      <SideSection icon={<FolderOpen className={ic} />} to="/cases" label="Case Catalog"
        subs={[{ to: '/cases?upload=1', label: 'Upload Case File' }]} />
      <SideSection icon={<Network className={ic} />} to="/trees" label="Tree Library"
        subs={[{ to: '/trees?new=1', label: 'New Tree' }, { to: '/trees?open=1', label: 'Open Tree' }]} />
      <div className="mt-auto pt-10 flex flex-col items-center gap-0.5 text-[16px]">
        <Link to="/settings" className="hover:text-gt-blue px-2">User Settings</Link>
        <Link to="/help" className="hover:text-gt-blue px-2">Help</Link>
        <button className="hover:text-gt-blue px-2" onClick={async () => { await logout(); navigate('/login') }}>
          Log Out
        </button>
      </div>
    </nav>
  )
}

function Header() {
  const { user } = useAuth()
  const now = useNow()
  const date = now.toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' })
  const time = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  return (
    <header className="no-print h-[58px] flex items-center justify-between pl-6 pr-7 shrink-0">
      <p className="hdr text-[19px] tracking-[0.1em] text-gt-gray">
        Welcome, {user?.first_name || user?.username}!
      </p>
      <p className="font-header text-[19px] tracking-wide text-gt-gray">
        <span className="mr-8">Today is {date}</span>
        <span>It is {time}</span>
      </p>
    </header>
  )
}

function Footer() {
  const { user } = useAuth()
  const year = new Date().getFullYear()
  const email = user?.support_email ?? 'support@genethread.local'
  return (
    <footer className="no-print h-[28px] bg-gt-footer text-white text-[12.5px] link-caps tracking-[0.14em] flex items-center px-8 shrink-0">
      <span className="flex-1" />
      <span>© {year} GeneThread · Forensic Genetic Intelligence</span>
      <span className="flex-1 flex justify-end gap-16">
        <a href={`mailto:${email}?subject=GeneThread%20support`} className="hover:text-gt-sky">Support</a>
        <a href="/admin/" className="hover:text-gt-sky">Admin Login</a>
      </span>
    </footer>
  )
}

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <div className="h-full flex flex-col">
      <div className="flex flex-1 min-h-0">
        <Sidebar />
        <div className="flex-1 min-w-0 flex flex-col pl-6 pr-7">
          <Header />
          <main className="flex-1 min-h-0 bg-white overflow-auto flex flex-col">{children}</main>
        </div>
      </div>
      <div className="h-[17px] shrink-0" />
      <Footer />
    </div>
  )
}
