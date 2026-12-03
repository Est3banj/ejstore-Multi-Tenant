import { Suspense, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import PublicAccountEntry from './components/PublicAccountEntry';
import { StoreProvider, useAuthStore, useTenantStore } from './store';
import { detectTenantFromUrl } from './services/tenant';
import { withTenantParam } from './utils/tenantUrl';
import MainLayout from './layouts/MainLayout';
import AdminLayout from './layouts/AdminLayout';
import ResellerLayout from './layouts/ResellerLayout';
import ResellerProtectedRoute from './components/ResellerProtectedRoute';
import ProtectedRoute from './components/ProtectedRoute';
import { AdminOriginGuard, CustomerOriginGuard } from './components/OriginGuards';
import { useInactivityLogout } from './hooks/useInactivityLogout';
import Loader from './components/Loader';
import NoTenantPage from './components/NoTenantPage';
import ErrorBoundary from './components/ErrorBoundary';
import RouteFallback from './components/RouteFallback';
import ProfileCompletionHost from './components/ProfileCompletionHost';
import { lazyWithRetry } from './utils/lazyRetry';
import { logAnalyticsEvent } from './services/firebase';
import { allowsSessionTenant, legacyStoreRedirect, storeRoute } from './utils/storePaths';
import PublicMetadata from './components/PublicMetadata';

const LandingPage = lazyWithRetry(() => import('./pages/LandingPage'));
const Home = lazyWithRetry(() => import('./pages/Home'));
const Product = lazyWithRetry(() => import('./pages/Product'));
const Login = lazyWithRetry(() => import('./pages/admin/Login'));
const Clientes = lazyWithRetry(() => import('./pages/admin/Clientes'));
const Dashboard = lazyWithRetry(() => import('./pages/admin/Dashboard'));
const Services = lazyWithRetry(() => import('./pages/admin/Services'));
const Banners = lazyWithRetry(() => import('./pages/admin/Banners'));
const Settings = lazyWithRetry(() => import('./pages/admin/Settings'));
const RouletteSettings = lazyWithRetry(() => import('./pages/admin/RouletteSettings'));
const Recharges = lazyWithRetry(() => import('./pages/admin/Recharges'));
const DiamondOrders = lazyWithRetry(() => import('./pages/admin/DiamondOrders'));
const PurchaseResult = lazyWithRetry(() => import('./pages/customer/PurchaseResult'));
const MisServicios = lazyWithRetry(() => import('./pages/customer/MisServicios'));
const Tenants = lazyWithRetry(() => import('./pages/admin/Tenants'));
const Admins = lazyWithRetry(() => import('./pages/admin/Admins'));
const AdminResellers = lazyWithRetry(() => import('./pages/admin/AdminResellers'));
const AdminTickets = lazyWithRetry(() => import('./pages/admin/AdminTickets'));
const EmailConfig = lazyWithRetry(() => import('./pages/admin/EmailConfig'));
const ResellerDashboard = lazyWithRetry(() => import('./pages/reseller/ResellerDashboard'));
const CatalogoMayorista = lazyWithRetry(() => import('./pages/reseller/CatalogoMayorista'));
const MisClientes = lazyWithRetry(() => import('./pages/reseller/MisClientes'));
const ConsultarCodigo = lazyWithRetry(() => import('./pages/reseller/ConsultarCodigo'));
const MisReportes = lazyWithRetry(() => import('./pages/reseller/MisReportes'));
const Perfil = lazyWithRetry(() => import('./pages/reseller/Perfil'));
const ResellerReportar = lazyWithRetry(() => import('./pages/reseller/ResellerReportar'));
const HistorialRecargas = lazyWithRetry(() => import('./pages/recargas/HistorialRecargas'));
const VerCuenta = lazyWithRetry(() => import('./pages/public/VerCuenta'));

// Hook que combina loading states
const useAppLoading = () => {
  const tenantLoading = useTenantStore((state) => state.loading);
  const authLoading = useAuthStore((state) => state.loading);
  const initialized = useAuthStore((state) => state.initialized);
  
  return tenantLoading || authLoading || !initialized;
};

// Montaje del timer de inactividad a nivel app (una sola instancia para
// ambas surfaces: customer y admin). Debe vivir DENTRO de BrowserRouter
// (usa useNavigate) y de StoreProvider (la auth ya inicializada).
const InactivityLogout = (): null => {
  useInactivityLogout();
  return null;
};

// Wrapper components with ErrorBoundary for each layout (as component types for Route element)
// CustomerOriginGuard es el externo: si este layout se monta en el origin
// admin, el redirect de origin completo es lo primero (nada pinta en el
// origin equivocado).
const MainLayoutWithBoundary = (): React.ReactElement => (
  <CustomerOriginGuard>
    <ErrorBoundary fallback={RouteFallback}>
      <MainLayout />
    </ErrorBoundary>
  </CustomerOriginGuard>
);

const AdminLayoutWithBoundary = (): React.ReactElement => (
  <ErrorBoundary fallback={RouteFallback}>
    <AdminLayout />
  </ErrorBoundary>
);

const ResellerLayoutWithBoundary = (): React.ReactElement => (
  <ErrorBoundary fallback={RouteFallback}>
    <ResellerLayout />
  </ErrorBoundary>
);

// GA4: page_view en cada cambio de ruta (SPA). El wrapper es no-op si
// analytics no está disponible — jamás puede romper el render.
const PageViewTracker = (): null => {
  const location = useLocation();

  useEffect(() => {
    logAnalyticsEvent('page_view', {
      page_path: location.pathname + location.search,
      page_title: document.title
    });
  }, [location]);

  return null;
};

// Segmentos del panel reseller /r/<segmento> — deben declararse EXPLÍCITAMENTE
// en el fallback sin tenant para que no matcheen contra /r/:token (el token
// dinámico gana ranking sobre cualquier otro segmento dinámico).
const RESELLER_PANEL_SEGMENTS = [
  'dashboard',
  'catalogo',
  'mis-clientes',
  'consultar-codigo',
  'mis-reportes',
  'perfil',
  'reportar',
  'historial-recargas',
];

// Ruta > query legacy > subdominio. La sesión sólo aporta default en panel/login;
// nunca transforma la landing pública en una tienda al restaurarse.
const TenantUrlSync = (): null => {
  const location = useLocation();

  useEffect(() => {
    const urlTenant = detectTenantFromUrl();
    const { role, userTenantId } = useAuthStore.getState();
    const authDefault =
      role === 'admin' || role === 'superadmin' || role === 'reseller' ? userTenantId : null;
    const desired = urlTenant || (allowsSessionTenant(location.pathname) ? authDefault : null) || null;
    const current = useTenantStore.getState().tenant?.id ?? null;

    // null tenant can also mean an in-flight read. Leaving for landing must
    // invalidate that read, even before it has produced a tenant or an error.
    const state = useTenantStore.getState();
    if (desired === current && (desired || (!state.error && !state.loading))) return;

    if (desired) {
      useTenantStore.getState().loadTenant(desired);
    } else {
      useTenantStore.getState().clearTenant();
    }
  }, [location]);

  return null;
};

const PublicRoutes = () => {
  const { loading, tenant, error } = useTenantStore();
  const appLoading = useAppLoading();
  const { role } = useAuthStore();
  const hasTenant = !!tenant;
  const location = useLocation();

  // Root is marketing for EVERY session unless the URL explicitly asks for a store.
  if (location.pathname === '/' && !detectTenantFromUrl()) {
    const params = new URLSearchParams(location.search);
    if (params.has('v') || params.has('tenant')) return <CustomerOriginGuard><NoTenantPage /></CustomerOriginGuard>;
    return <CustomerOriginGuard><LandingPage /></CustomerOriginGuard>;
  }

  if (loading || appLoading) {
    return <Loader />;
  }

  const requestedStore = storeRoute(location.pathname);
  if (error === 'Error cargando tenant' && detectTenantFromUrl()) {
    return <CustomerOriginGuard><NoTenantPage onRetry={() => {
      const tenantId = detectTenantFromUrl();
      if (tenantId) void useTenantStore.getState().loadTenant(tenantId);
    }} /></CustomerOriginGuard>;
  }
  if (requestedStore && (!requestedStore.slug || !tenant || tenant.id !== requestedStore.slug || error)) {
    return <CustomerOriginGuard><NoTenantPage /></CustomerOriginGuard>;
  }

  // Share links públicos /r/:token — SIN auth, SIN layout, SIN tenant.
  // Los tokens son 20 chars A-Z0-9 (generateSecureToken(20)), nunca coinciden
  // con los segmentos estáticos del panel. Deben funcionar también en el apex
  // sin ?v= (VerCuenta resuelve sólo por token).
  const publicTokenRoute = (
    <Route path="/r/:token" element={<VerCuenta />} />
  );

  // Sin tenant en URL ni sesión: la Landing vive SOLO en `/`. Un deep path
  // (/mis-servicios, /servicio/:id, …) sin tenant redirige a `/` para que el
  // URL refleje lo que se muestra en pantalla ( Landing ), no una ruta de tienda.
  if (!hasTenant) {
    return (
      <Routes>
        {/* Panel /r sin tenant y sin sesión → /login (mismo destino que con
            tenant vía ResellerProtectedRoute); evita que /r/dashboard caiga
            en /r/:token como "token" */}
        <Route path="/r" element={<Navigate to="/login" replace />} />
        {RESELLER_PANEL_SEGMENTS.map((segment) => (
          <Route
            key={segment}
            path={`/r/${segment}`}
            element={<Navigate to="/login" replace />}
          />
        ))}
        {publicTokenRoute}
        {error ? (
          // ?v= apunta a un tenant inexistente: NoTenantPage en cualquier path público
          <Route
            path="*"
            element={
              <CustomerOriginGuard>
                <NoTenantPage />
              </CustomerOriginGuard>
            }
          />
        ) : (
          <>
            <Route
              path="/"
              element={
                <CustomerOriginGuard>
                  <LandingPage />
                </CustomerOriginGuard>
              }
            />
            <Route
              path="*"
              element={<Navigate to={{ pathname: '/', search: location.search }} replace />}
            />
          </>
        )}
      </Routes>
    );
  }

  // Declarado SIEMPRE (fuera del condicional de role): React Router v6 prioriza rutas
  // estáticas sobre dinámicas, así /r/dashboard (y el resto del panel) matchea acá y pasa
  // por ResellerProtectedRoute → /login si no es reseller, en lugar de caer en /r/:token.
  const resellerPanelRoute = (
    <Route path="/r" element={<ResellerProtectedRoute><ResellerLayoutWithBoundary /></ResellerProtectedRoute>}>
      <Route index element={<Navigate to="dashboard" replace />} />
      <Route path="dashboard" element={<ResellerDashboard />} />
      <Route path="catalogo" element={<CatalogoMayorista />} />
      <Route path="mis-clientes" element={<MisClientes />} />
      <Route path="consultar-codigo" element={<ConsultarCodigo />} />
      <Route path="mis-reportes" element={<MisReportes />} />
      <Route path="perfil" element={<Perfil />} />
      <Route path="reportar" element={<ResellerReportar />} />
      <Route path="historial-recargas" element={<HistorialRecargas />} />
    </Route>
  );

  const renderResellerRoutes = () => (
    <>
      {/* Same return route before/after login, including an expired reseller session. */}
      <Route path="/historial-recargas" element={<MainLayoutWithBoundary />}>
        <Route index element={<HistorialRecargas />} />
      </Route>
      <Route path="/tienda/:slug" element={<MainLayoutWithBoundary />}>
        <Route index element={<Home />} />
        <Route path="servicio/:id" element={<Product />} />
        <Route path="compra-exitosa/:purchaseId" element={<PurchaseResult />} />
        <Route path="mis-servicios" element={<MisServicios />} />
        <Route path="historial-recargas" element={<HistorialRecargas />} />
      </Route>
      <Route path="*" element={<Navigate to="/r/dashboard" replace />} />
    </>
  );

  const renderClientRoutes = () => (
    <>
      <Route path="/tienda/:slug" element={<MainLayoutWithBoundary />}>
        <Route index element={<Home />} />
        <Route path="servicio/:id" element={<Product />} />
        <Route path="compra-exitosa/:purchaseId" element={<PurchaseResult />} />
        <Route path="mis-servicios" element={<MisServicios />} />
        <Route path="historial-recargas" element={<HistorialRecargas />} />
      </Route>
      <Route path="*" element={<Navigate to={withTenantParam('/')} replace />} />
    </>
  );

  return (
    <Routes>
      {resellerPanelRoute}

      {publicTokenRoute}

      {role === 'reseller' ? (
        renderResellerRoutes()
      ) : (
        renderClientRoutes()
      )}
    </Routes>
  );
};

const AdminRoutes = () => {
  const renderAdminRoutes = () => (
    <Route
      path="/admin"
      element={
        // AdminOriginGuard es el externo: las rutas /admin servidas desde el
        // origin de cliente (apex, www, subdominio de tienda) reescriben a
        // admin.ejstreaming.shop ANTES del chequeo de auth (sin flash del
        // panel ni del loader en el origin equivocado).
        <AdminOriginGuard>
          <ProtectedRoute>
            <AdminLayoutWithBoundary />
          </ProtectedRoute>
        </AdminOriginGuard>
      }
    >
      <Route path="dashboard" element={<Dashboard />} />
      <Route path="clientes" element={<Clientes />} />
      <Route path="services" element={<Services />} />
      <Route path="banners" element={<Banners />} />
      <Route path="settings" element={<Settings />} />
      <Route path="roulette" element={<RouletteSettings />} />
      <Route path="recargas" element={<Recharges />} />
      <Route path="pedidos" element={<DiamondOrders />} />
      <Route path="tenants" element={<Tenants />} />
      <Route path="admins" element={<Admins />} />
      <Route path="resellers" element={<AdminResellers />} />
      <Route path="tickets" element={<AdminTickets />} />
      <Route path="email-config" element={<EmailConfig />} />
      <Route index element={<Navigate to="/admin/dashboard" replace />} />
    </Route>
  );

  return (
    <Routes>
      {renderAdminRoutes()}
    </Routes>
  );
};

const AppRoutes = () => {
  const location = useLocation();
  const { role, initialized } = useAuthStore();
  const { tenant, loading: tenantLoading, error: tenantError } = useTenantStore();
  const isAdminRoute = location.pathname.startsWith('/admin');
  const canonical = legacyStoreRedirect(location.pathname, location.search, location.hash, detectTenantFromUrl());
  if (canonical) return <Navigate to={canonical} replace />;

  // Login global y entrada de tienda con retorno validado; no cambian los roles.
  if (location.pathname === '/login' || (storeRoute(location.pathname)?.slug && storeRoute(location.pathname)?.path === '/login')) {
    const slug = storeRoute(location.pathname)?.slug;
    if (slug) {
      if (tenantLoading || (!tenantError && tenant?.id !== slug)) return <Loader />;
      if (tenantError || tenant?.id !== slug) return <NoTenantPage />;
    }
    return <Login />;
  }
  
  // /admin/login redirige a /login — pasando por AdminOriginGuard para que
  // en el apex el bookmark viejo /admin/login caiga también en el origin
  // admin (es ruta bajo /admin); en el origin admin/localhost sólo hace el
  // Navigate interno a /login.
  if (location.pathname === '/admin/login') {
    return (
      <AdminOriginGuard>
        <Navigate to="/login" replace />
      </AdminOriginGuard>
    );
  }
  
  // Reseller routes take priority over admin/public
  if (initialized && role === 'reseller') {
    return <PublicRoutes />;
  }
  
  if (isAdminRoute) {
    return <AdminRoutes />;
  }
  
  return <PublicRoutes />;
};

function App() {
  return (
    <BrowserRouter>
      <PublicAccountEntry>
      <StoreProvider>
        <TenantUrlSync />
        <PublicMetadata />
        <PageViewTracker />
        <InactivityLogout />
        <ProfileCompletionHost />
        <Suspense fallback={<Loader />}>
          <AppRoutes />
        </Suspense>
      </StoreProvider>
      </PublicAccountEntry>
    </BrowserRouter>
  );
}

export default App;
