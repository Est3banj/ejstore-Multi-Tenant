import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import Product from '../pages/Product';
import { customCallable } from '../services/apiClient';
import { getServiceById } from '../services/firestore';
import { getAvailableServiceStock } from '../services/marketplace';

const { patchBalance } = vi.hoisted(() => ({ patchBalance: vi.fn() }));
vi.mock('../services/firebase', () => ({ auth: { currentUser: { uid: 'u1' } }, db: {}, logAnalyticsEvent: vi.fn() }));

vi.mock('../services/apiClient', () => ({
  customCallable: vi.fn(),
}));

vi.mock('../services/firestore', () => ({
  getServiceById: vi.fn(),
}));

// Este suite prueba el sync de saldo, no la disponibilidad: la compra por saldo
// sólo es válida con stock > 0 (stock 0 deshabilita el CTA de saldo).
vi.mock('../services/marketplace', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/marketplace')>()),
  getAvailableServiceStock: vi.fn(),
}));

vi.mock('../context/AppContext', () => ({
  useApp: () => ({
    settings: { primaryColor: '#E50914', whatsappNumber: '3100000000' },
    tenant: { id: 't1' },
    refreshServices: vi.fn(),
  }),
}));

vi.mock('../store/authStore', () => ({
  useAuthStore: Object.assign(
    (selector: (s: unknown) => unknown) =>
      selector({ customer: { uid: 'u1', email: 'cliente@test.com', balance: 50000 } }),
    { getState: () => ({ patchBalance }) }
  ),
}));

const subscriptionService = {
  id: 'svc-sub',
  tenantId: 't1',
  name: 'Netflix Premium',
  description: 'Cuenta compartida 1 mes',
  price: 20000,
  category: 'streaming',
  serviceType: 'subscription',
  images: [],
  image: '',
  isActive: true,
};

const diamondService = {
  id: 'svc-ff',
  tenantId: 't1',
  name: 'Diamantes 100',
  description: 'Paquete de diamantes Free Fire',
  price: 15000,
  category: 'diamantes',
  serviceType: 'diamond',
  images: [],
  image: '',
  isActive: true,
};

const renderProduct = (id: string) =>
  render(
    <MemoryRouter initialEntries={[`/servicio/${id}`]}>
      <Routes>
        <Route path="/servicio/:id" element={<Product />} />
      </Routes>
    </MemoryRouter>
  );

beforeEach(() => {
  patchBalance.mockReset();
  vi.mocked(customCallable).mockReset();
  vi.mocked(getServiceById).mockReset();
  vi.mocked(getAvailableServiceStock).mockReset();
  vi.mocked(getAvailableServiceStock).mockResolvedValue(10);
});

describe('patchBalance inmediato tras mutaciones que controlamos', () => {
  it('compra por saldo (subscription): parchea con el newBalance del callable', async () => {
    vi.mocked(getServiceById).mockResolvedValue(subscriptionService as never);
    vi.mocked(customCallable).mockResolvedValue({
      data: {
        purchaseId: 'p1',
        newBalance: 30000,
        durationDays: 30,
        account: {
          credential: 'user@test.com:secret',
          serviceName: 'Netflix Premium',
          profileName: 'Perfil 1',
          profilePin: '1234',
        },
      },
    } as never);

    renderProduct('svc-sub');
    fireEvent.click(await screen.findByRole('button', { name: /Comprar con saldo/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Confirmar compra/i }));

    await waitFor(() => expect(patchBalance).toHaveBeenCalledWith(30000));
    expect(patchBalance).toHaveBeenCalledTimes(1);
    expect(customCallable).toHaveBeenCalledWith(
      'processPurchase',
      expect.objectContaining({ serviceId: 'svc-sub', tenantId: 't1' })
    );
  });

  it('pedido de diamantes: parchea con el newBalance del callable', async () => {
    vi.mocked(getServiceById).mockResolvedValue(diamondService as never);
    vi.mocked(customCallable).mockResolvedValue({
      data: { success: true, orderId: 't1_abc', status: 'pending', price: 15000, newBalance: 35000 },
    } as never);

    renderProduct('svc-ff');
    fireEvent.click(await screen.findByRole('button', { name: /Comprar con saldo/i }));
    const input = await screen.findByTestId('ff-id-input');
    fireEvent.change(input, { target: { value: '123456789' } });
    fireEvent.click(screen.getByTestId('confirm-diamond-purchase'));

    await waitFor(() => expect(patchBalance).toHaveBeenCalledWith(35000));
    expect(patchBalance).toHaveBeenCalledTimes(1);
  });

  it('compra rechazada por el server NO parchea saldo', async () => {
    vi.mocked(getServiceById).mockResolvedValue(subscriptionService as never);
    vi.mocked(customCallable).mockRejectedValue(
      Object.assign(new Error('Saldo insuficiente'), { code: 'functions/failed-precondition' })
    );

    renderProduct('svc-sub');
    fireEvent.click(await screen.findByRole('button', { name: /Comprar con saldo/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Confirmar compra/i }));

    await waitFor(() =>
      expect(screen.getByText('Saldo insuficiente')).toBeInTheDocument()
    );
    expect(patchBalance).not.toHaveBeenCalled();
  });
});
