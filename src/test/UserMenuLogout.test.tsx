import { render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router-dom';
import UserMenu from '../components/UserMenu';
import { useAuthStore } from '../store/authStore';
import { useTenantStore } from '../store/tenantStore';
import { TENANT_DEFAULTS } from '../types';

// Bug del screenshot: logout() sin navigate dejaba /mis-servicios renderizado
// con la sesión vacía. El store sólo necesita el stub de logout acá.
const originalLogout = useAuthStore.getState().logout;
const mockLogout = vi.fn(async () => {});

const seedAuth = (overrides: Parameters<typeof useAuthStore.setState>[0] = {}) => {
  useAuthStore.setState({
    user: { uid: 'u1', email: 'cliente@test.dev', providerData: [] } as never,
    userTenantId: null,
    customer: {
      uid: 'u1',
      email: 'cliente@test.dev',
      firstName: 'Ana',
      lastName: 'Test',
      phone: '',
      balance: 1500,
    } as never,
    isAdmin: false,
    role: 'client',
    loading: false,
    initialized: true,
    emailVerified: true,
    requiresProfileCompletion: false,
    manualProfileCompletionOpen: false,
    logout: mockLogout,
    ...overrides,
  });
};

const seedTenant = (id: string | null) => {
  useTenantStore.setState({
    tenant: id ? { ...TENANT_DEFAULTS, id, name: `Store ${id}` } : null,
    loading: false,
    error: null,
  });
};

const LocationProbe = (): JSX.Element => {
  const location = useLocation();
  return (
    <div data-testid="path">
      {location.pathname}
      {location.search}
    </div>
  );
};

const renderMenu = (entry: string) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0, staleTime: 0 } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[entry]}>
        <LocationProbe />
        <UserMenu variant="mobile" onRecharge={vi.fn()} onCloseMobile={vi.fn()} />
      </MemoryRouter>
    </QueryClientProvider>
  );
};

beforeEach(() => {
  vi.clearAllMocks();
  seedAuth();
  seedTenant(null);
});

afterEach(() => {
  useAuthStore.setState({ logout: originalLogout });
  seedTenant(null);
});

describe('UserMenu logout → navigate al home (bug del screenshot)', () => {
  it('cerrar sesión desde /mis-servicios navega a / (sin dejar la ruta vacía)', async () => {
    renderMenu('/mis-servicios');

    const logoutBtn = await screen.findByRole('button', { name: /cerrar sesión/i });
    logoutBtn.click();

    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/'));
    expect(mockLogout).toHaveBeenCalledTimes(1);
    // Ya NO sigue en la ruta de la sesión vacía
    expect(screen.getByTestId('path')).not.toHaveTextContent('/mis-servicios');
  });

  it('preserva ?v= del tenant al salir (modelo de ruteo multi-tenant)', async () => {
    seedTenant('ej');
    renderMenu('/mis-servicios?v=ej');

    const logoutBtn = await screen.findByRole('button', { name: /cerrar sesión/i });
    logoutBtn.click();

    await waitFor(() =>
      expect(screen.getByTestId('path')).toHaveTextContent('/tienda/ej')
    );
    expect(mockLogout).toHaveBeenCalledTimes(1);
  });

  it('cierra el menú móvil tras el logout', async () => {
    const onCloseMobile = vi.fn();
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0, staleTime: 0 } },
    });
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/mis-servicios']}>
          <UserMenu variant="mobile" onRecharge={vi.fn()} onCloseMobile={onCloseMobile} />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const logoutBtn = await screen.findByRole('button', { name: /cerrar sesión/i });
    logoutBtn.click();

    await waitFor(() => expect(mockLogout).toHaveBeenCalledTimes(1));
    expect(onCloseMobile).toHaveBeenCalledTimes(1);
  });
});
