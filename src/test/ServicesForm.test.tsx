import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { describe, it, expect, vi } from 'vitest';
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Services from '../pages/admin/Services';

vi.mock('../context/AppContext', () => ({
  useApp: () => ({
    refreshServices: vi.fn(),
    tenant: { id: 'test-tenant-id' },
    userTenantId: 'test-tenant-id',
  }),
}));

vi.mock('../services/firestore', () => ({
  getAllServices: vi.fn(() => Promise.resolve([
    {
      id: 'svc-1',
      name: 'Netflix Premium',
      description: 'Acceso Netflix',
      price: 25000,
      category: 'pantallas',
      image: '',
      active: true,
      isPopular: false,
    },
  ])),
  createService: vi.fn(),
  updateService: vi.fn(),
  deleteService: vi.fn(),
}));

vi.mock('../services/storage', () => ({
  uploadImage: vi.fn(() => Promise.resolve('https://test.url')),
}));

vi.mock('../services/marketplace', () => ({
  getAccounts: vi.fn(() => Promise.resolve([])),
  createAccount: vi.fn(),
  updateAccount: vi.fn(),
  deleteAccount: vi.fn(),
  getServiceStock: vi.fn(() => Promise.resolve({ total: 0, available: 0, sold: 0 })),
}));

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false } },
});

const renderWithProviders = (component: ReactNode) => {
  return render(
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        {component}
      </BrowserRouter>
    </QueryClientProvider>
  );
};

describe('Services Form', () => {
  it('reports rejected account deletion and does not refresh as if it succeeded', async () => {
    const { getAccounts, deleteAccount } = await import('../services/marketplace');
    vi.mocked(getAccounts).mockResolvedValueOnce([{ id: 'account-1', credential: { email: 'fixture@example.invalid' }, status: 'available' }] as never);
    vi.mocked(deleteAccount).mockRejectedValueOnce(new Error('synthetic private provider details'));
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
    renderWithProviders(<Services />);
    fireEvent.click(await screen.findByText('Editar'));
    await screen.findByText('fixture@example.invalid');
    vi.mocked(getAccounts).mockClear();
    fireEvent.click(screen.getByTitle('Eliminar cuenta'));
    await waitFor(() => expect(alert).toHaveBeenCalledWith('No se pudo eliminar la cuenta. Intenta de nuevo.'));
    expect(deleteAccount).toHaveBeenCalledTimes(1);
    expect(getAccounts).not.toHaveBeenCalled();
    expect(screen.getByText('fixture@example.invalid')).toBeInTheDocument();
    confirm.mockRestore();
    alert.mockRestore();
  });

  it('renders services list', async () => {
    renderWithProviders(<Services />);
    expect(await screen.findByText('Netflix Premium')).toBeInTheDocument();
  });

  it('opens add modal when clicking Nuevo Servicio', async () => {
    renderWithProviders(<Services />);
    const addButton = await screen.findByText('Nuevo Servicio');
    fireEvent.click(addButton);
    expect(await screen.findByLabelText('Nombre')).toBeInTheDocument();
    expect(screen.getByLabelText('Precio')).toBeInTheDocument();
  });

  it('shows edit modal when clicking Editar', async () => {
    renderWithProviders(<Services />);
    const editButton = await screen.findByText('Editar');
    fireEvent.click(editButton);
    expect(await screen.findByDisplayValue('Netflix Premium')).toBeInTheDocument();
  });

  it('defaults to subscription and shows duration/pricing fields', async () => {
    renderWithProviders(<Services />);
    fireEvent.click(await screen.findByText('Nuevo Servicio'));
    const select = await screen.findByLabelText('Tipo de servicio');
    expect(select).toHaveValue('subscription');
    expect(screen.getByText('Días de Servicio')).toBeInTheDocument();
    expect(screen.getByText('Precios Manuales (Opcional)')).toBeInTheDocument();
    expect(screen.getByText('Beneficios')).toBeInTheDocument();
    expect(screen.getByText(/Precio Mayorista/)).toBeInTheDocument();
  });

  it('hides duration/pricing/benefits/wholesale fields when diamond is selected', async () => {
    renderWithProviders(<Services />);
    fireEvent.click(await screen.findByText('Nuevo Servicio'));
    const select = await screen.findByLabelText('Tipo de servicio');
    fireEvent.change(select, { target: { value: 'diamond' } });
    expect(select).toHaveValue('diamond');
    expect(screen.queryByText('Días de Servicio')).not.toBeInTheDocument();
    expect(screen.queryByText('Precios Manuales (Opcional)')).not.toBeInTheDocument();
    expect(screen.queryByText('Beneficios')).not.toBeInTheDocument();
    expect(screen.queryByText(/Precio Mayorista/)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Términos y Condiciones/)).toBeInTheDocument();
    expect(screen.getByLabelText('Precio (COP)')).toBeInTheDocument();
  });

  it('requires terms for diamond services on submit', async () => {
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const { createService } = await import('../services/firestore');
    vi.mocked(createService).mockClear();
    const { container } = renderWithProviders(<Services />);
    fireEvent.click(await screen.findByText('Nuevo Servicio'));
    const select = await screen.findByLabelText('Tipo de servicio');
    fireEvent.change(select, { target: { value: 'diamond' } });
    fireEvent.change(await screen.findByLabelText('Nombre'), { target: { value: 'Diamantes 100' } });
    fireEvent.change(screen.getByLabelText('Precio (COP)'), { target: { value: '15000' } });
    fireEvent.change(screen.getByLabelText(/Descripción/), { target: { value: 'Paquete FF' } });
    fireEvent.change(screen.getByLabelText(/Términos y Condiciones/), { target: { value: '' } });
    fireEvent.submit(container.querySelector('form')!);
    expect(alertSpy).toHaveBeenCalledWith(expect.stringMatching(/términos/i));
    expect(createService).not.toHaveBeenCalled();
    alertSpy.mockRestore();
  });

  it('persists serviceType diamond without duration/pricing keys on submit', async () => {
    const { createService } = await import('../services/firestore');
    vi.mocked(createService).mockClear();
    const { container } = renderWithProviders(<Services />);
    fireEvent.click(await screen.findByText('Nuevo Servicio'));
    const select = await screen.findByLabelText('Tipo de servicio');
    fireEvent.change(select, { target: { value: 'diamond' } });
    fireEvent.change(await screen.findByLabelText('Nombre'), { target: { value: 'Diamantes 100' } });
    fireEvent.change(screen.getByLabelText('Precio (COP)'), { target: { value: '15000' } });
    fireEvent.change(screen.getByLabelText(/Descripción/), { target: { value: 'Paquete FF' } });
    fireEvent.change(screen.getByLabelText(/Términos y Condiciones/), { target: { value: 'Términos del pedido' } });
    fireEvent.submit(container.querySelector('form')!);
    await vi.waitFor(() => {
      expect(createService).toHaveBeenCalledTimes(1);
    });
    const [payload] = vi.mocked(createService).mock.calls[0];
    expect(payload).toMatchObject({ serviceType: 'diamond', price: 15000, terms: 'Términos del pedido' });
    expect(payload).not.toHaveProperty('durationDays');
    expect(payload).not.toHaveProperty('pricing');
    expect(payload).not.toHaveProperty('wholesalePrice');
    expect(payload).not.toHaveProperty('benefits');
  });
});
