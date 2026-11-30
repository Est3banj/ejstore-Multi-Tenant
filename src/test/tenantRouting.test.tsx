import { render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from '../App';
import { useAuthStore } from '../store/authStore';
import { useTenantStore } from '../store/tenantStore';
import { TENANT_DEFAULTS } from '../types';
import { getTenantById } from '../services/tenant';
import { withTenantParam, currentTenantId } from '../utils/tenantUrl';

// onAuthChange real devuelve el resultado de onAuthStateChanged (mockeado en setup.ts,
// que devuelve undefined): el cleanup de authStore llamaría a undefined().
vi.mock('../services/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/auth')>();
  return {
    ...actual,
    onAuthChange: vi.fn(() => vi.fn()),
    logout: vi.fn(async () => {}),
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
    detectTenantFromUrl: vi.fn(
      () => new URLSearchParams(window.location.search).get('v')
    ),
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
  seedAuth();
  seedTenant(null);
});

describe('withTenantParam — propagación del ?v= en links internos', () => {
  it('agrega ?v= con el tenant del store y preserva params y hash', () => {
    seedTenant(tenantOf('StoreA'));
    expect(withTenantParam('/')).toBe('/?v=StoreA');
    expect(withTenantParam('/#categorias')).toBe('/?v=StoreA#categorias');
    expect(withTenantParam('/mis-servicios?x=1')).toBe('/mis-servicios?x=1&v=StoreA');
  });

  it('no duplica el parámetro si ya existe', () => {
    seedTenant(tenantOf('StoreA'));
    expect(withTenantParam('/?v=StoreA')).toBe('/?v=StoreA');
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
    window.history.pushState({}, '', '/');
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
    spaNavigateTo('/mis-servicios');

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
      expect(window.location.pathname + window.location.search).toBe('/?v=StoreA')
    );
  });
});

describe('links internos llevan el tenant actual', () => {
  it('logo y nav "Inicio" apuntan a /?v=<tenant>', async () => {
    window.history.pushState({}, '', '/?v=StoreA');
    seedTenant(tenantOf('StoreA'));

    renderAppAt('/?v=StoreA');

    const logo = await screen.findByRole('link', { name: 'Mi Tienda' }, { timeout: 5000 });
    expect(logo).toHaveAttribute('href', '/?v=StoreA');

    const inicio = await screen.findByRole('link', { name: 'Inicio' }, { timeout: 5000 });
    expect(inicio).toHaveAttribute('href', '/?v=StoreA');

    // Header + Footer: todos los links a categorías/servicios llevan ?v=
    const categorias = await screen.findAllByRole('link', { name: 'Categorías' }, { timeout: 5000 });
    expect(categorias.length).toBeGreaterThan(0);
    categorias.forEach((link) =>
      expect(link).toHaveAttribute('href', '/?v=StoreA#categorias')
    );

    const servicios = await screen.findAllByRole('link', { name: 'Servicios' }, { timeout: 5000 });
    expect(servicios.length).toBeGreaterThan(0);
    servicios.forEach((link) =>
      expect(link).toHaveAttribute('href', '/?v=StoreA#servicios')
    );
  }, 10000);
});
