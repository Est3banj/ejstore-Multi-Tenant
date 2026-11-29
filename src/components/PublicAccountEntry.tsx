import { lazy, Suspense, type ReactNode } from 'react';
import { matchPath, Route, Routes, useLocation } from 'react-router-dom';
import Loader from './Loader';

const VerCuenta = lazy(() => import('../pages/public/VerCuenta'));
const panelSegments = new Set([
  'dashboard', 'catalogo', 'mis-clientes', 'consultar-codigo',
  'mis-reportes', 'perfil', 'reportar', 'historial-recargas',
]);

// Mounted above StoreProvider: capability authority comes from the resolver,
// never from URL tenant hints, persisted identity or tenant bootstrap.
export default function PublicAccountEntry({ children }: { children: ReactNode }) {
  const { pathname, search } = useLocation();
  const path = matchPath('/r/:token', pathname);
  const legacyPath = matchPath('/cuenta/:token', pathname);
  const queryEntry = pathname === '/' && new URLSearchParams(search).has('token');
  const pathEntry = path && !panelSegments.has(path.params.token!.toLowerCase());
  if (!queryEntry && !pathEntry && !legacyPath) return <>{children}</>;
  return (
    <Suspense fallback={<Loader />}>
      <Routes>
        <Route path="/r/:token" element={<VerCuenta />} />
        <Route path="/cuenta/:token" element={<VerCuenta />} />
        <Route path="/" element={<VerCuenta />} />
      </Routes>
    </Suspense>
  );
}
