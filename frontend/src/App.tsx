import { Navigate, Outlet, RouterProvider, createBrowserRouter, useLocation } from 'react-router-dom'
import { AuthProvider, useAuth } from './lib/auth'
import Layout from './components/Layout'
import { Spinner } from './components/ui'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import SpreadCatalog from './pages/SpreadCatalog'
import SpreadView from './pages/SpreadView'
import NotesPage from './pages/Notes'
import SequencesPage from './pages/Sequences'
import ComparisonsPage from './pages/Comparisons'
import CasesPage from './pages/Cases'
import TreesPage from './pages/Trees'
import Settings from './pages/Settings'
import Help from './pages/Help'

function Protected() {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return <div className="h-full bg-white"><Spinner /></div>
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  return <Layout><Outlet /></Layout>
}

function Root() {
  return <AuthProvider><Outlet /></AuthProvider>
}

const router = createBrowserRouter([
  {
    element: <Root />,
    children: [
      { path: '/login', element: <Login /> },
      {
        element: <Protected />,
        children: [
          { path: '/', element: <Dashboard /> },
          { path: '/spreads', element: <SpreadCatalog /> },
          { path: '/spreads/new', element: <SpreadView key="new" /> },
          { path: '/spreads/:id', element: <SpreadView /> },
          { path: '/notes', element: <NotesPage /> },
          { path: '/notes/:id', element: <NotesPage /> },
          { path: '/sequences', element: <SequencesPage /> },
          { path: '/sequences/comparisons', element: <ComparisonsPage /> },
          { path: '/sequences/comparisons/new', element: <ComparisonsPage /> },
          { path: '/sequences/comparisons/:id', element: <ComparisonsPage /> },
          { path: '/sequences/:id', element: <SequencesPage /> },
          { path: '/cases', element: <CasesPage /> },
          { path: '/cases/:id', element: <CasesPage /> },
          { path: '/trees', element: <TreesPage /> },
          { path: '/trees/:id', element: <TreesPage /> },
          { path: '/settings', element: <Settings /> },
          { path: '/help', element: <Help /> },
          { path: '*', element: <Navigate to="/" replace /> },
        ],
      },
    ],
  },
])

export default function App() {
  return <RouterProvider router={router} />
}
