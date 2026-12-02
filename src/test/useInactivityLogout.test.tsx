import { render, screen, act, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { useInactivityLogout } from '../hooks/useInactivityLogout';
import { useAuthStore } from '../store/authStore';
import { useTenantStore } from '../store/tenantStore';
import { INACTIVITY_LIMIT_MS } from '../utils/constants';
import { TENANT_DEFAULTS } from '../types';

// El hook sólo depende de authStore + react-router: sin Firebase real.
vi.mock('../services/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/auth')>();
  return {
    ...actual,
    onAuthChange: vi.fn(() => vi.fn()),
    logout: vi.fn(async () => {}),
  };
});

const Probe = (): JSX.Element => {
  useInactivityLogout();
  const location = useLocation();
  return (
    <div data-testid="path">
      {location.pathname}
      {location.search}
    </div>
  );
};

const originalLogout = useAuthStore.getState().logout;
const mockLogout = vi.fn(async () => {});

const seedAuth = (overrides: Parameters<typeof useAuthStore.setState>[0] = {}) => {
  useAuthStore.setState({
    user: { uid: 'u1', email: 'u@test.dev', providerData: [] } as never,
    userTenantId: null,
    customer: null,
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

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Probe />
    </MemoryRouter>
  );

beforeEach(() => {
  vi.useFakeTimers();
  mockLogout.mockClear();
  seedAuth();
  seedTenant(null);
});

afterEach(() => {
  act(() => {
    vi.useRealTimers();
  });
  useAuthStore.setState({ logout: originalLogout });
  seedTenant(null);
});

describe('useInactivityLogout — timer de inactividad', () => {
  it('dispara logout() después del límite con sesión activa', async () => {
    renderAt('/mis-servicios');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(INACTIVITY_LIMIT_MS);
    });

    expect(mockLogout).toHaveBeenCalledTimes(1);
  });

  it('sin sesión NO hay timer (browse público ilimitado)', async () => {
    seedAuth({ user: null, role: null });
    renderAt('/');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(INACTIVITY_LIMIT_MS);
    });

    expect(mockLogout).not.toHaveBeenCalled();
  });

  it('cualquier actividad reinicia el timer', async () => {
    renderAt('/');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(INACTIVITY_LIMIT_MS - 1000);
    });
    expect(mockLogout).not.toHaveBeenCalled();

    // Actividad cerca del vencimiento → el contador arranca de cero
    await act(async () => {
      fireEvent.mouseDown(window);
      await vi.advanceTimersByTimeAsync(INACTIVITY_LIMIT_MS - 1000);
    });
    expect(mockLogout).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(mockLogout).toHaveBeenCalledTimes(1);
  });

  it('unmount limpia el timer (sin logout fantasma)', async () => {
    const { unmount } = renderAt('/');

    unmount();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(INACTIVITY_LIMIT_MS);
    });

    expect(mockLogout).not.toHaveBeenCalled();
  });

  it('logout por inactividad en ruta de cliente → navega a / preservando ?v=', async () => {
    seedTenant('ej');
    renderAt('/mis-servicios?v=ej');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(INACTIVITY_LIMIT_MS);
    });

    expect(mockLogout).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('path')).toHaveTextContent('/tienda/ej');
  });

  it('logout por inactividad en ruta admin → navega a /login', async () => {
    seedAuth({ role: 'admin', isAdmin: true });
    renderAt('/admin/dashboard');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(INACTIVITY_LIMIT_MS);
    });

    expect(mockLogout).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('path')).toHaveTextContent('/login');
  });

  it('panel reseller (/r/…) → /login; share link público con cliente → /', async () => {
    seedAuth({ role: 'reseller' });
    const panel = renderAt('/r/dashboard');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(INACTIVITY_LIMIT_MS);
    });
    expect(screen.getByTestId('path')).toHaveTextContent('/login');
    panel.unmount();

    // Cliente mirando un share link: NO es panel → surface de cliente
    seedAuth({ role: 'client' });
    renderAt('/r/A1B2C3D4E5F6G7H8I9J0');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(INACTIVITY_LIMIT_MS);
    });
    expect(screen.getByTestId('path')).toHaveTextContent('/');
  });

  it('si el logout falla, no navega y rearma el timer', async () => {
    mockLogout.mockRejectedValueOnce(new Error('network down'));
    renderAt('/mis-servicios');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(INACTIVITY_LIMIT_MS);
    });
    expect(mockLogout).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('path')).toHaveTextContent('/mis-servicios');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(INACTIVITY_LIMIT_MS);
    });
    expect(mockLogout).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('path')).toHaveTextContent('/');
  });
});
