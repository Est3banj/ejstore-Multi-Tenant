import { render, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from '../App';
import { logAnalyticsEvent } from '../services/firebase';
import { useAuthStore } from '../store/authStore';
import { useTenantStore } from '../store/tenantStore';
import { TENANT_DEFAULTS } from '../types';

// Wrapper parcial: logAnalyticsEvent es un vi.fn() (el resto de exports
// reales — auth/db — siguen funcionando para el resto del árbol).
vi.mock('../services/firebase', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/firebase')>();
  return {
    ...actual,
    logAnalyticsEvent: vi.fn(),
  };
});

// Mismos motivos que tenantRouting.test.tsx: onAuthChange real devuelve el
// resultado del onAuthStateChanged mockeado de setup (undefined) → el
// cleanup del store llamaría a undefined().
vi.mock('../services/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/auth')>();
  return {
    ...actual,
    onAuthChange: vi.fn(() => vi.fn()),
    logout: vi.fn(async () => {}),
  };
});

// detectTenantFromUrl mockeado como implementación REAL de precedencia (?v=)
// para simular navegación SPA por popstate.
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

const spaNavigateTo = (path: string) => {
  window.history.pushState({}, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
};

beforeEach(() => {
  vi.clearAllMocks();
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
  });
  useTenantStore.setState({
    tenant: { ...TENANT_DEFAULTS, id: 'StoreA', name: 'Store StoreA' },
    loading: false,
    error: null,
  });
});

describe('GA4 page_view en cambios de ruta', () => {
  it('loguea page_view en el mount con el path actual', async () => {
    renderAppAt('/?v=StoreA');

    await waitFor(() => {
      expect(logAnalyticsEvent).toHaveBeenCalledWith(
        'page_view',
        expect.objectContaining({ page_path: '/?v=StoreA' })
      );
    });
    expect(logAnalyticsEvent).toHaveBeenCalledWith(
      'page_view',
      expect.objectContaining({ page_title: expect.any(String) })
    );
  }, 10000);

  it('loguea un page_view nuevo en cada navegación SPA (popstate)', async () => {
    renderAppAt('/?v=StoreA');
    await waitFor(() => {
      expect(logAnalyticsEvent).toHaveBeenCalledWith(
        'page_view',
        expect.objectContaining({ page_path: '/?v=StoreA' })
      );
    });

    spaNavigateTo('/mis-servicios?v=StoreA');

    await waitFor(() => {
      expect(logAnalyticsEvent).toHaveBeenCalledWith(
        'page_view',
        expect.objectContaining({ page_path: '/mis-servicios?v=StoreA' })
      );
    });
  }, 10000);
});
