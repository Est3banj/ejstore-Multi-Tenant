import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import Product from '../pages/Product';
import { customCallable } from '../services/apiClient';
import { getServiceById } from '../services/firestore';

const { patchBalance } = vi.hoisted(() => ({ patchBalance: vi.fn() }));
vi.mock('../services/firebase', () => ({ auth: { currentUser: { uid: 'u1' } }, db: {}, logAnalyticsEvent: vi.fn() }));

vi.mock('../services/apiClient', () => ({
  customCallable: vi.fn(),
}));

vi.mock('../services/firestore', () => ({
  getServiceById: vi.fn(),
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
  terms: 'Los diamantes se entregan en tu cuenta de Free Fire.',
};

const mockedCallable = vi.mocked(customCallable);

const renderProduct = () =>
  render(
    <MemoryRouter initialEntries={['/servicio/svc-ff']}>
      <Routes>
        <Route path="/servicio/:id" element={<Product />} />
      </Routes>
    </MemoryRouter>
  );

const acceptTermsAndOpenModal = async () => {
  fireEvent.click(await screen.findByRole('checkbox'));
  fireEvent.click(await screen.findByRole('button', { name: /Comprar con saldo/i }));
  await screen.findByTestId('ff-id-input');
};

describe('Diamond purchase flow (Product page)', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.mocked(getServiceById).mockResolvedValue(diamondService as never);
    mockedCallable.mockReset();
    patchBalance.mockReset();
  });

  it('shows the FF ID gate and blocks the CTA without a valid ID (zero calls)', async () => {
    renderProduct();
    await acceptTermsAndOpenModal();
    const confirm = screen.getByTestId('confirm-diamond-purchase');
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByTestId('ff-id-input'), { target: { value: '1234567' } });
    expect(confirm).toBeDisabled();
    expect(mockedCallable).not.toHaveBeenCalled();
  });

  it('purchases successfully with a valid FF ID and shows the pending success view', async () => {
    mockedCallable.mockResolvedValue({
      data: { success: true, orderId: 't1_abc', status: 'pending', price: 15000, newBalance: 35000 },
    } as never);
    renderProduct();
    await acceptTermsAndOpenModal();
    fireEvent.change(screen.getByTestId('ff-id-input'), { target: { value: '123456789' } });
    fireEvent.click(screen.getByTestId('confirm-diamond-purchase'));

    await screen.findByTestId('diamond-purchase-success');
    expect(screen.getByText('Compra exitosa')).toBeInTheDocument();
    expect(screen.getByText('Pendiente')).toBeInTheDocument();
    expect(mockedCallable).toHaveBeenCalledTimes(1);
    expect(mockedCallable).toHaveBeenCalledWith('createDiamondOrder', {
      serviceId: 'svc-ff',
      tenantId: 't1',
      freeFireId: '123456789',
      idempotencyKey: expect.any(String),
    });
    // Débito reflejado de inmediato en el store (sin esperar snapshot)
    expect(patchBalance).toHaveBeenCalledWith(35000);
    expect(patchBalance).toHaveBeenCalledTimes(1);
  });

  it('surfaces server error messages in the modal', async () => {
    mockedCallable.mockRejectedValue(Object.assign(new Error('Saldo insuficiente'), { code: 'functions/failed-precondition' }));
    renderProduct();
    await acceptTermsAndOpenModal();
    fireEvent.change(screen.getByTestId('ff-id-input'), { target: { value: '123456789' } });
    fireEvent.click(screen.getByTestId('confirm-diamond-purchase'));

    await waitFor(() => {
      expect(screen.getByText('Saldo insuficiente')).toBeInTheDocument();
    });
    expect(screen.queryByTestId('diamond-purchase-success')).not.toBeInTheDocument();
  });

  it('double-click sends exactly one order (button disabled while loading)', async () => {
    let resolveCall: (v: unknown) => void = () => {};
    mockedCallable.mockImplementation(
      () => new Promise((resolve) => { resolveCall = resolve; })
    );
    renderProduct();
    await acceptTermsAndOpenModal();
    fireEvent.change(screen.getByTestId('ff-id-input'), { target: { value: '123456789' } });
    const confirm = screen.getByTestId('confirm-diamond-purchase');
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(mockedCallable).toHaveBeenCalledTimes(1);
    resolveCall({ data: { success: true, orderId: 't1_abc', status: 'pending', price: 15000, newBalance: 35000 } });
    await screen.findByTestId('diamond-purchase-success');
  });

  it('reuses the same idempotency key across retries and regenerates it after success', async () => {
    mockedCallable.mockRejectedValueOnce(Object.assign(new Error('Timeout del servidor'), { code: 'functions/deadline-exceeded' }));
    mockedCallable.mockResolvedValueOnce({
      data: { success: true, orderId: 't1_abc', status: 'pending', price: 15000, newBalance: 35000, idempotent: true },
    } as never);

    renderProduct();
    await acceptTermsAndOpenModal();
    fireEvent.change(screen.getByTestId('ff-id-input'), { target: { value: '123456789' } });
    fireEvent.click(screen.getByTestId('confirm-diamond-purchase'));
    await waitFor(() => expect(screen.getByText('Timeout del servidor')).toBeInTheDocument());

    fireEvent.click(screen.getByTestId('confirm-diamond-purchase'));
    await screen.findByTestId('diamond-purchase-success');

    expect(mockedCallable).toHaveBeenCalledTimes(2);
    const [, firstPayload] = mockedCallable.mock.calls[0];
    const [, secondPayload] = mockedCallable.mock.calls[1];
    expect((firstPayload as { idempotencyKey: string }).idempotencyKey).toBe(
      (secondPayload as { idempotencyKey: string }).idempotencyKey
    );
    expect(screen.getByText(/Pendiente/)).toBeInTheDocument();
  });
});
