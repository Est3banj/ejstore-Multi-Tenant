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

const orderResponse = {
  success: true,
  orderId: 't1_abc',
  status: 'pending',
  price: 15000,
  newBalance: 35000,
};

const mockedCallable = vi.mocked(customCallable);

const stubCallable = (verifyResponse: unknown) => {
  mockedCallable.mockImplementation((async (name: string) =>
    name === 'verifyFreeFireId'
      ? { data: verifyResponse }
      : { data: orderResponse }) as never);
};

const renderProduct = () =>
  render(
    <MemoryRouter initialEntries={['/servicio/svc-ff']}>
      <Routes>
        <Route path="/servicio/:id" element={<Product />} />
      </Routes>
    </MemoryRouter>
  );

const openModal = async () => {
  fireEvent.click(await screen.findByRole('checkbox'));
  fireEvent.click(await screen.findByRole('button', { name: /Comprar con saldo/i }));
  await screen.findByTestId('ff-id-input');
};

const typeId = (value: string) =>
  fireEvent.change(screen.getByTestId('ff-id-input'), { target: { value } });

const blurId = () => fireEvent.blur(screen.getByTestId('ff-id-input'));

describe('Diamond FF ID verification (blur-driven)', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.mocked(getServiceById).mockResolvedValue(diamondService as never);
    mockedCallable.mockReset();
    patchBalance.mockReset();
  });

  it('blurs with a valid ID → one verify call with "Verificando ID…" while in flight', async () => {
    let resolveVerify: (value: unknown) => void = () => {};
    mockedCallable.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveVerify = resolve;
        }) as never
    );

    renderProduct();
    await openModal();

    typeId('12345678');
    typeId('123456789');
    expect(mockedCallable).not.toHaveBeenCalled();

    blurId();
    expect(mockedCallable).toHaveBeenCalledTimes(1);
    expect(mockedCallable).toHaveBeenCalledWith('verifyFreeFireId', { freeFireId: '123456789' });
    expect(screen.getByTestId('ff-verify-pending')).toHaveTextContent('Verificando ID…');

    resolveVerify({ data: { ok: true, nickname: 'ElTuerto', level: 62, likes: 3 } });
    expect(await screen.findByTestId('ff-verify-ok')).toHaveTextContent('Jugador: ElTuerto · Nivel 62');
    expect(screen.getByTestId('confirm-diamond-purchase')).toBeEnabled();
  });

  it('no verify call on blur with an invalid format', async () => {
    stubCallable({ ok: false, reason: 'NOT_FOUND' });
    renderProduct();
    await openModal();

    typeId('1234567');
    blurId();

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mockedCallable).not.toHaveBeenCalled();
  });

  it('no verify call when blurring the same value twice', async () => {
    stubCallable({ ok: true, nickname: 'ElTuerto', level: 62, likes: 3 });
    renderProduct();
    await openModal();

    typeId('123456789');
    blurId();
    await screen.findByTestId('ff-verify-ok');

    blurId();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mockedCallable).toHaveBeenCalledTimes(1);
  });

  it('NOT_FOUND → inline error and the purchase CTA is blocked', async () => {
    stubCallable({ ok: false, reason: 'NOT_FOUND' });
    renderProduct();
    await openModal();

    typeId('12345678');
    blurId();

    expect(await screen.findByTestId('ff-verify-not-found')).toHaveTextContent(
      'ID no encontrado — verificá que sea correcto'
    );
    const confirm = screen.getByTestId('confirm-diamond-purchase');
    expect(confirm).toBeDisabled();

    fireEvent.click(confirm);
    expect(mockedCallable).not.toHaveBeenCalledWith('createDiamondOrder', expect.anything());
  });

  it('UNAVAILABLE → amber inline notice and the purchase CTA stays allowed', async () => {
    stubCallable({ ok: false, reason: 'UNAVAILABLE' });
    renderProduct();
    await openModal();

    typeId('123456789');
    blurId();

    expect(await screen.findByTestId('ff-verify-unavailable')).toHaveTextContent(
      'No se pudo verificar el ID'
    );
    const confirm = screen.getByTestId('confirm-diamond-purchase');
    expect(confirm).toBeEnabled();

    fireEvent.click(confirm);
    await screen.findByTestId('diamond-purchase-success');
    expect(mockedCallable).toHaveBeenCalledWith('createDiamondOrder', expect.objectContaining({
      freeFireId: '123456789',
    }));
  });

  it('thrown transport error (p.ej. resource-exhausted) → non-blocking unavailable', async () => {
    mockedCallable.mockImplementation((async (name: string) => {
      if (name === 'verifyFreeFireId') {
        throw Object.assign(new Error('Demasiadas verificaciones'), { code: 'functions/resource-exhausted' });
      }
      return { data: orderResponse };
    }) as never);

    renderProduct();
    await openModal();

    typeId('123456789');
    blurId();

    expect(await screen.findByTestId('ff-verify-unavailable')).toBeInTheDocument();
    expect(screen.getByTestId('confirm-diamond-purchase')).toBeEnabled();
  });

  it('editing the field clears the verification state and allows a re-verify on the next blur', async () => {
    stubCallable({ ok: false, reason: 'NOT_FOUND' });
    renderProduct();
    await openModal();

    typeId('12345678');
    blurId();
    await screen.findByTestId('ff-verify-not-found');
    expect(screen.getByTestId('confirm-diamond-purchase')).toBeDisabled();

    typeId('123456789');
    expect(screen.queryByTestId('ff-verify-not-found')).not.toBeInTheDocument();
    expect(screen.getByTestId('confirm-diamond-purchase')).toBeEnabled();

    blurId();
    await waitFor(() => expect(mockedCallable).toHaveBeenCalledTimes(2));
    expect(mockedCallable).toHaveBeenLastCalledWith('verifyFreeFireId', { freeFireId: '123456789' });
  });
});
