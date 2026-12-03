import { render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import SmtpWarningBanner from '../components/SmtpWarningBanner';
import { useAuthStore } from '../store/authStore';
import { getSmtpConfig } from '../services/marketplace';

vi.mock('../services/marketplace', () => ({
  getSmtpConfig: vi.fn(),
}));

vi.mock('../services/tenant', () => ({
  detectTenantFromUrl: vi.fn(() => null),
}));

const mockedGetSmtpConfig = vi.mocked(getSmtpConfig);

const seedAuth = (overrides: Partial<Parameters<typeof useAuthStore.setState>[0]> = {}) => {
  useAuthStore.setState({
    user: { uid: 'admin-1', email: 'admin@test.com', providerData: [] } as never,
    userTenantId: 'tenant-1',
    customer: null,
    isAdmin: true,
    role: 'admin',
    loading: false,
    initialized: true,
    emailVerified: true,
    requiresProfileCompletion: false,
    manualProfileCompletionOpen: false,
    ...overrides,
  });
};

const renderBanner = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0, staleTime: 0 } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <SmtpWarningBanner />
      </MemoryRouter>
    </QueryClientProvider>
  );
};

describe('SmtpWarningBanner (admin onboarding)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Sin tenant en la URL → useEffectiveTenantId cae al userTenantId de sesión
    seedAuth();
  });

  it('getSmtpConfig vacío → warning visible con copy exacto', async () => {
    mockedGetSmtpConfig.mockResolvedValue(null);
    renderBanner();

    const banner = await screen.findByTestId('smtp-warning-banner', {}, { timeout: 3000 });
    expect(banner).toBeInTheDocument();
    expect(banner.textContent).toContain(
      'Tu tienda no tiene correo de notificaciones configurado'
    );
    expect(banner.textContent).toContain('los clientes no recibirán notificaciones');
    expect(banner.textContent).toContain('Configuralo en Configuración SMTP');
    expect(screen.getByRole('link', { name: /Configuración SMTP/i })).toHaveAttribute(
      'href',
      '/admin/settings'
    );
  });

  it('getSmtpConfig lanza error → warning visible', async () => {
    mockedGetSmtpConfig.mockRejectedValue(new Error('boom'));
    renderBanner();

    expect(await screen.findByTestId('smtp-warning-banner', {}, { timeout: 3000 })).toBeInTheDocument();
  });

  it('config existente → hidden', async () => {
    mockedGetSmtpConfig.mockResolvedValue({
      host: 'smtp.gmail.com',
      port: 465,
      user: 'u@test.com',
      pass: 'x',
      from: '',
    });
    renderBanner();

    await waitFor(() => expect(mockedGetSmtpConfig).toHaveBeenCalled());
    // Dar tiempo a que el query resuelva y decida no renderizar
    await waitFor(() => {
      expect(screen.queryByTestId('smtp-warning-banner')).toBeNull();
    }, { timeout: 3000 });
  });

  it('role gating: reseller → hidden (sin query)', async () => {
    seedAuth({ isAdmin: false, role: 'reseller', userTenantId: 'tenant-1' });
    renderBanner();

    await waitFor(() => {
      expect(screen.queryByTestId('smtp-warning-banner')).toBeNull();
    });
    expect(mockedGetSmtpConfig).not.toHaveBeenCalled();
  });

  it('role gating: superadmin SIN tenant scope → hidden (sin query)', async () => {
    seedAuth({ role: 'superadmin', userTenantId: null });
    renderBanner();

    await waitFor(() => {
      expect(screen.queryByTestId('smtp-warning-banner')).toBeNull();
    });
    expect(mockedGetSmtpConfig).not.toHaveBeenCalled();
  });

  it('superadmin CON tenant scope y sin config → warning visible', async () => {
    seedAuth({ role: 'superadmin', userTenantId: 'tenant-sa' });
    mockedGetSmtpConfig.mockResolvedValue(null);
    renderBanner();

    expect(await screen.findByTestId('smtp-warning-banner', {}, { timeout: 3000 })).toBeInTheDocument();
    expect(mockedGetSmtpConfig).toHaveBeenCalled();
  });
});
