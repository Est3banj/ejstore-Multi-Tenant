import { render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import App from '../App';
import { useAuthStore } from '../store/authStore';
import { useTenantStore } from '../store/tenantStore';
import { detectTenantFromUrl } from '../services/tenant';
import { TENANT_DEFAULTS } from '../types';

// onAuthChange real devuelve el resultado de onAuthStateChanged (mockeado en setup.ts,
// que devuelve undefined): el cleanup de authStore llamaría a undefined().
vi.mock('../services/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/auth')>();
  return { ...actual, onAuthChange: vi.fn(() => vi.fn()) };
});

// El tenant se siembra directo en el store; sin ?v= detectTenantFromUrl no resuelve nada.
vi.mock('../services/tenant', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/tenant')>();
  return {
    ...actual,
    detectTenantFromUrl: vi.fn(() => null),
    getTenantById: vi.fn(async () => ({ id: 'CentralStore', name: 'Central Store' })),
    getFeaturedTenants: vi.fn(async () => []),
  };
});

// Formato real: generateSecureToken(20) en functions/utils/crypto.js → 20 chars A-Z0-9.
const SHARE_TOKEN = 'A1B2C3D4E5F6G7H8I9J0';

const seedState = (overrides: Parameters<typeof useAuthStore.setState>[0] = {}) => {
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
  // Siempre después de auth: el subscriber pendiente de tenantStore puede limpiar el tenant.
  useTenantStore.setState({
    tenant: { ...TENANT_DEFAULTS, id: 'CentralStore', name: 'Central Store' },
    loading: false,
    error: null,
  });
};

const renderAt = (path: string) => {
  window.history.pushState({}, '', path);
  return render(<App />);
};

beforeEach(() => {
  vi.clearAllMocks();
  // Contexto de tienda (subdominio/?v=): TenantUrlSync exige que el tenant
  // sembrado esté justificado por la URL o por la sesión, si no lo limpia.
  vi.mocked(detectTenantFromUrl).mockReturnValue('CentralStore');
  seedState();
});

describe('ruta pública /r/:token vs panel reseller /r/*', () => {
  it('/r/dashboard sin sesión redirige a /login en lugar de renderizar VerCuenta', async () => {
    renderAt('/r/dashboard');

    // heading (h1) para evitar el match múltiple con el botón "Iniciar Sesión"
    expect(
      await screen.findByRole('heading', { name: 'Iniciar Sesión' }, { timeout: 5000 })
    ).toBeInTheDocument();
    expect(screen.queryByText('Buscar información')).toBeNull();
    await waitFor(() => expect(window.location.pathname).toBe('/login'));
  }, 10000);

  it('/r/<token de 20 chars> sigue renderizando VerCuenta (share link público)', async () => {
    renderAt(`/r/${SHARE_TOKEN}`);

    expect(
      await screen.findByRole('heading', { name: 'Buscar información' }, { timeout: 5000 })
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe(`/r/${SHARE_TOKEN}`);
  }, 10000);

  it('el share link /r/<token> funciona también con una sesión de reseller activa', async () => {
    // Share link en el apex SIN ?v=: el tenant viene de la sesión, no de la URL
    vi.mocked(detectTenantFromUrl).mockReturnValue(null);
    seedState({
      user: { uid: 'reseller-1', email: 'r@test.dev', providerData: [] } as never,
      role: 'reseller',
      userTenantId: 'CentralStore',
    });

    renderAt(`/r/${SHARE_TOKEN}`);

    expect(
      await screen.findByRole('heading', { name: 'Buscar información' }, { timeout: 5000 })
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe(`/r/${SHARE_TOKEN}`);
  }, 10000);
});
