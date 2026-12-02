import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from '../App';
import { useAuthStore } from '../store/authStore';
import { useTenantStore } from '../store/tenantStore';
import { TENANT_DEFAULTS } from '../types';
import { detectTenantFromUrl, getTenantById } from '../services/tenant';
import { MemoryRouter } from 'react-router-dom';
import PublicMetadata from '../components/PublicMetadata';
import { checkUserRole } from '../services/auth';
import { withTenantParam, currentTenantId } from '../utils/tenantUrl';

// onAuthChange real devuelve el resultado de onAuthStateChanged (mockeado en setup.ts,
// que devuelve undefined): el cleanup de authStore llamaría a undefined().
vi.mock('../services/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/auth')>();
  return {
    ...actual,
    onAuthChange: vi.fn(() => vi.fn()),
    logout: vi.fn(async () => {}),
    checkUserRole: vi.fn(async () => ({ role: 'client', tenantId: 'StoreA' })),
    login: vi.fn(async () => undefined),
  };
});

// Framer-motion (whileInView en LandingPage) usa IntersectionObserver en jsdom
class MockIntersectionObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}
Object.defineProperty(window, 'IntersectionObserver', {
  writable: true,
  value: MockIntersectionObserver,
});

// detectTenantFromUrl mockeado como implementación REAL de precedencia (?v=)
// para poder simular cambios de URL por SPA (popstate) en los tests.
vi.mock('../services/tenant', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/tenant')>();
  return {
    ...actual,
    detectTenantFromUrl: vi.fn(actual.detectTenantFromUrl),
    getTenantById: vi.fn(async (id: string) => ({ id, name: `Store ${id}` })),
    getFeaturedTenants: vi.fn(async () => []),
  };
});

const tenantOf = (id: string) => ({ ...TENANT_DEFAULTS, id, name: `Store ${id}` });

const seedAuth = (overrides: Parameters<typeof useAuthStore.setState>[0] = {}) => {
  useAuthStore.setState({
    user: null,
    userTenantId: null,
    customer: null,
    isAdmin: false,
    role: null,
    loading: false,
    initialized: true,
    emailVerified: false,
    requiresProfileCompletion: false,
    manualProfileCompletionOpen: false,
    ...overrides,
  });
};

const seedTenant = (tenant: ReturnType<typeof tenantOf> | null) => {
  useTenantStore.setState({
    tenant,
    loading: false,
    error: null,
  });
};

const renderAppAt = (path: string) => {
  window.history.pushState({}, '', path);
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  );
};

// Simula una navegación SPA (back/forward o link) a otra URL
const spaNavigateTo = (path: string) => {
  window.history.pushState({}, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
};

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState({}, '', '/');
  vi.mocked(getTenantById).mockImplementation(async (id: string) => ({ ...TENANT_DEFAULTS, id, name: `Store ${id}` }));
  seedAuth();
  seedTenant(null);
});

describe('canonical storefront and stable landing', () => {
  it.each(['loading', 'missing', 'resolved'] as const)('subdomain root never advertises the apex landing while %s', state => {
    // Model the existing hostname fallback before the legacy client replace runs.
    const detect = vi.mocked(detectTenantFromUrl).getMockImplementation()!;
    vi.mocked(detectTenantFromUrl).mockReturnValue('StoreB');
    useTenantStore.setState({ tenant: state === 'resolved' ? tenantOf('StoreB') : null, loading: state === 'loading', error: state === 'missing' ? 'Tenant no encontrado' : null });
    try {
      render(<MemoryRouter initialEntries={['/']}><PublicMetadata /></MemoryRouter>);
      expect(document.querySelector('link[rel="canonical"]')).toBeNull();
      expect(document.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex, follow');
    } finally {
      vi.mocked(detectTenantFromUrl).mockImplementation(detect);
    }
  });
  it('store login restores the same-store return path after explicit customer login', async () => {
    const target = '/tienda/StoreB/historial-recargas?wompi_ref=R1&id=TX1';
    renderAppAt(`/tienda/StoreB/login?returnTo=${encodeURIComponent(target)}`);
    const submit = await screen.findByRole('button', { name: 'Iniciar Sesión' });
    fireEvent.change(screen.getByPlaceholderText('correo@ejemplo.com'), { target: { value: 'synthetic@example.invalid' } });
    fireEvent.change(screen.getByPlaceholderText('••••••••••••••••'), { target: { value: 'synthetic-password' } });
    fireEvent.submit(submit.closest('form')!);
    await act(async () => {});
    act(() => seedAuth({ role: 'client', user: { uid: 'u1', providerData: [] } as never, emailVerified: true }));
    await waitFor(() => expect(window.location.pathname + window.location.search).toBe(target));
    expect(useTenantStore.getState().tenant?.id).toBe('StoreB');
  });
  it.each([null, 'admin', 'superadmin', 'reseller', 'client'] as const)('root stays landing for role %s even with a previously loaded tenant', async role => {
    seedAuth({ role, userTenantId: role ? 'StoreA' : null, ...(role ? { user: { uid: 'u1', providerData: [] } as never } : {}) });
    seedTenant(tenantOf('StoreA'));
    renderAppAt('/');
    expect(await screen.findByText('Plataforma líder en servicios digitales')).toBeInTheDocument();
    await waitFor(() => expect(useTenantStore.getState().tenant).toBeNull());
    expect(window.location.pathname).toBe('/');
    expect(document.title).toBe('EJ STREAM');
    expect(document.querySelector('link[rel="canonical"]')).toHaveAttribute('href', 'https://ejstreaming.shop/');
  });
  it('replaces a legacy return without dropping transaction locators or hash', async () => {
    renderAppAt('/historial-recargas?tenant=StoreB&wompi_ref=R1&id=TX1&provider=wompi#pago');
    await waitFor(() => expect(window.location.pathname).toBe('/tienda/StoreB/historial-recargas'));
    expect(new URLSearchParams(window.location.search).get('id')).toBe('TX1');
    expect(new URLSearchParams(window.location.search).get('wompi_ref')).toBe('R1');
    expect(window.location.hash).toBe('#pago');
    expect(await screen.findByText(/Iniciá sesión para consultar tu recarga/)).toBeInTheDocument();
  });
  it('canonical, title and description change across stores and reset on landing', async () => {
    renderAppAt('/tienda/StoreA?utm_source=local');
    await waitFor(() => expect(document.title).toBe('Store StoreA - Servicios Digitales'));
    expect(document.querySelector('link[rel="canonical"]')).toHaveAttribute('href', 'https://ejstreaming.shop/tienda/StoreA');
    spaNavigateTo('/tienda/StoreB');
    await waitFor(() => expect(document.title).toBe('Store StoreB - Servicios Digitales'));
    expect(document.querySelectorAll('link[rel="canonical"]')).toHaveLength(1);
    expect(document.querySelector('meta[name="description"]')?.getAttribute('content')).toContain('Store StoreB');
    expect(document.querySelector('link[rel="canonical"]')).toHaveAttribute('href', 'https://ejstreaming.shop/tienda/StoreB');
    spaNavigateTo('/?utm_source=local');
    await waitFor(() => expect(document.title).toBe('EJ STREAM'));
    expect(document.querySelector('meta[name="description"]')?.getAttribute('content')).not.toContain('StoreB');
    expect(document.querySelector('link[rel="canonical"]')).toHaveAttribute('href', 'https://ejstreaming.shop/');
  });
  it('unknown tenant clears the previous tenant and is not indexable', async () => {
    vi.mocked(getTenantById).mockResolvedValue(null);
    seedTenant(tenantOf('StoreA'));
    renderAppAt('/tienda/missing');
    await waitFor(() => expect(useTenantStore.getState().error).toBe('Tenant no encontrado'));
    expect(useTenantStore.getState().tenant).toBeNull();
    expect(document.querySelector('link[rel="canonical"]')).toBeNull();
    expect(document.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex, follow');
    expect(window.location.pathname).toBe('/tienda/missing');
  });
  it('forged public slug does not grant membership', async () => {
    renderAppAt('/tienda/StoreB');
    await waitFor(() => expect(useTenantStore.getState().tenant?.id).toBe('StoreB'));
    expect(await useTenantStore.getState().selectTenant('StoreB', 'u1')).toBe(false);
    expect(checkUserRole).toHaveBeenCalledWith('u1');
    expect(useTenantStore.getState().error).toBe('No tienes acceso a este tenant');
  });
});

describe('withTenantParam — propagación del ?v= en links internos', () => {
  it('agrega ?v= con el tenant del store y preserva params y hash', () => {
    seedTenant(tenantOf('StoreA'));
    expect(withTenantParam('/')).toBe('/tienda/StoreA');
    expect(withTenantParam('/#categorias')).toBe('/tienda/StoreA#categorias');
    expect(withTenantParam('/mis-servicios?x=1')).toBe('/tienda/StoreA/mis-servicios?x=1');
  });

  it('no duplica el parámetro si ya existe', () => {
    seedTenant(tenantOf('StoreA'));
    expect(withTenantParam('/?v=StoreA')).toBe('/tienda/StoreA');
  });

  it('sin tenant activo devuelve el path sin tocar', () => {
    window.history.pushState({}, '', '/');
    seedTenant(null);
    expect(withTenantParam('/')).toBe('/');
  });

  it('currentTenantId prefiere el tenant resuelto en el store', () => {
    seedTenant(tenantOf('StoreA'));
    expect(currentTenantId()).toBe('StoreA');
  });
});

describe('precedencia de tenant: URL ?v= vs sesión (auth)', () => {
  it('loadTenantFromAuth NO borra un tenant cargado desde URL (bug de mezcla)', async () => {
    // Admin/reseller con sesión en StoreA navegando ?v=StoreB
    window.history.pushState({}, '', '/?v=StoreB');
    seedTenant(tenantOf('StoreB'));

    await useTenantStore.getState().loadTenantFromAuth('StoreA');

    expect(useTenantStore.getState().tenant?.id).toBe('StoreB');
    expect(useTenantStore.getState().error).toBeNull();
  });

  it('loadTenantFromAuth SÍ carga el tenant de la sesión cuando la URL no pide ninguno', async () => {
    window.history.pushState({}, '', '/admin/dashboard');
    seedTenant(null);

    await useTenantStore.getState().loadTenantFromAuth('StoreA');

    expect(useTenantStore.getState().tenant?.id).toBe('StoreA');
    expect(getTenantById).toHaveBeenCalledWith('StoreA');
  });

  it('con sesión admin, ?v= StoreB en la URL resuelve StoreB (no la tienda de la sesión)', async () => {
    seedAuth({
      user: { uid: 'admin-1', email: 'a@test.dev', providerData: [] } as never,
      role: 'admin',
      isAdmin: true,
      userTenantId: 'StoreA',
    });
    seedTenant(null);

    renderAppAt('/?v=StoreB');

    await waitFor(() =>
      expect(useTenantStore.getState().tenant?.id).toBe('StoreB')
    );
    expect(getTenantById).toHaveBeenCalledWith('StoreB');
    // Está en contexto de tienda (catálogo), NO en la Landing del apex
    expect(
      screen.queryByText('Plataforma líder en servicios digitales')
    ).toBeNull();
  });
});

describe('re-sincronización SPA del tenant con la URL (back/forward)', () => {
  it('al navegar (popstate) a otro ?v= recarga la tienda de la URL', async () => {
    window.history.pushState({}, '', '/?v=StoreA');
    seedTenant(tenantOf('StoreA'));

    renderAppAt('/?v=StoreA');
    spaNavigateTo('/?v=StoreB');

    await waitFor(() =>
      expect(useTenantStore.getState().tenant?.id).toBe('StoreB')
    );
    expect(getTenantById).toHaveBeenCalledWith('StoreB');
  });

  it('al navegar (popstate) a una URL sin ?v= y sin sesión, limpia el tenant y muestra Landing', async () => {
    window.history.pushState({}, '', '/?v=StoreA');
    seedTenant(tenantOf('StoreA'));

    renderAppAt('/?v=StoreA');
    spaNavigateTo('/');

    await waitFor(() =>
      expect(useTenantStore.getState().tenant).toBeNull()
    );
    // Hero del Landing (la sección de tiendas destacadas requiere datos)
    expect(
      await screen.findByText('Plataforma líder en servicios digitales')
    ).toBeInTheDocument();
  });

  it('con sesión reseller, URL sin ?v= mantiene el tenant de la sesión (default)', async () => {
    seedAuth({
      user: { uid: 'reseller-1', email: 'r@test.dev', providerData: [] } as never,
      role: 'reseller',
      userTenantId: 'StoreA',
    });
    window.history.pushState({}, '', '/?v=StoreA');
    seedTenant(tenantOf('StoreA'));

    renderAppAt('/?v=StoreA');
    spaNavigateTo('/r/dashboard');

    await waitFor(() =>
      expect(useTenantStore.getState().tenant?.id).toBe('StoreA')
    );
  });
});

describe('fallback sin tenant: Landing sólo en /, deep paths redirigen', () => {
  it('deep path sin tenant ni sesión redirige a / (Landing)', async () => {
    renderAppAt('/mis-servicios');

    await waitFor(() => expect(window.location.pathname).toBe('/'));
    expect(
      await screen.findByText('Plataforma líder en servicios digitales', {}, { timeout: 5000 })
    ).toBeInTheDocument();
  }, 10000);

  it('share link público /r/<token> funciona en el apex SIN tenant', async () => {
    renderAppAt('/r/A1B2C3D4E5F6G7H8I9J0');

    expect(
      await screen.findByRole('heading', { name: 'Buscar información' }, { timeout: 5000 })
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe('/r/A1B2C3D4E5F6G7H8I9J0');
  }, 10000);

  it('/r/dashboard sin tenant redirige a /login (no a VerCuenta como token)', async () => {
    renderAppAt('/r/dashboard');

    await waitFor(
      () => expect(window.location.pathname).toBe('/login'),
      { timeout: 5000 }
    );
    expect(screen.queryByText('Buscar información')).toBeNull();
  }, 10000);
});

describe('logout y recarga: la tienda de la sesión no sobrevive donde no debe', () => {
  it('logout sin ?v= en URL limpia el tenant de la sesión', async () => {
    seedAuth({
      user: { uid: 'admin-1', email: 'a@test.dev', providerData: [] } as never,
      role: 'admin',
      isAdmin: true,
      userTenantId: 'StoreA',
    });
    window.history.pushState({}, '', '/');
    seedTenant(tenantOf('StoreA'));

    await useAuthStore.getState().logout();

    expect(useTenantStore.getState().tenant).toBeNull();
  });

  it('logout con ?v= en URL conserva el tenant pedido por la URL', async () => {
    seedAuth({
      user: { uid: 'admin-1', email: 'a@test.dev', providerData: [] } as never,
      role: 'admin',
      isAdmin: true,
      userTenantId: 'StoreA',
    });
    window.history.pushState({}, '', '/?v=StoreB');
    seedTenant(tenantOf('StoreB'));

    await useAuthStore.getState().logout();

    expect(useTenantStore.getState().tenant?.id).toBe('StoreB');
  });

  it('el manejo de ?recarga=1 preserva ?v= al limpiar el flag', async () => {
    window.history.pushState({}, '', '/?v=StoreA&recarga=1');
    seedTenant(tenantOf('StoreA'));

    renderAppAt('/?v=StoreA&recarga=1');

    await waitFor(() =>
      expect(window.location.pathname + window.location.search).toBe('/tienda/StoreA')
    );
  });
});

describe('links internos llevan el tenant actual', () => {
  it('logo y nav "Inicio" apuntan a /?v=<tenant>', async () => {
    window.history.pushState({}, '', '/?v=StoreA');
    seedTenant(tenantOf('StoreA'));

    renderAppAt('/?v=StoreA');

    const logo = await screen.findByRole('link', { name: 'Mi Tienda' }, { timeout: 5000 });
    expect(logo).toHaveAttribute('href', '/tienda/StoreA');

    const inicio = await screen.findByRole('link', { name: 'Inicio' }, { timeout: 5000 });
    expect(inicio).toHaveAttribute('href', '/tienda/StoreA');

    // Header + Footer: todos los links a categorías/servicios llevan ?v=
    const categorias = await screen.findAllByRole('link', { name: 'Categorías' }, { timeout: 5000 });
    expect(categorias.length).toBeGreaterThan(0);
    categorias.forEach((link) =>
      expect(link).toHaveAttribute('href', '/tienda/StoreA#categorias')
    );

    const servicios = await screen.findAllByRole('link', { name: 'Servicios' }, { timeout: 5000 });
    expect(servicios.length).toBeGreaterThan(0);
    servicios.forEach((link) =>
      expect(link).toHaveAttribute('href', '/tienda/StoreA#servicios')
    );
  }, 10000);
});
