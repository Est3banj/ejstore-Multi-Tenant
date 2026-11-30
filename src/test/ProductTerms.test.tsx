import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import Product from '../pages/Product';
import { getServiceById } from '../services/firestore';

vi.mock('../services/apiClient', () => ({
  customCallable: vi.fn(),
}));

vi.mock('../services/firestore', () => ({
  getServiceById: vi.fn(),
}));

// Sin `terms` general en el contexto: la única fuente de términos es service.terms
vi.mock('../context/AppContext', () => ({
  useApp: () => ({
    settings: { primaryColor: '#E50914', whatsappNumber: '3100000000' },
    tenant: { id: 't1' },
    refreshServices: vi.fn(),
  }),
}));

vi.mock('../store/authStore', () => ({
  useAuthStore: (selector: (s: unknown) => unknown) =>
    selector({ customer: { uid: 'u1', email: 'cliente@test.com', balance: 50000 } }),
}));

const baseDiamond = {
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

const serviceWithTerms = {
  ...baseDiamond,
  terms: 'Los diamantes se entregan en tu cuenta de Free Fire.',
};

const serviceWithoutTerms = { ...baseDiamond };

const serviceBlankTerms = { ...baseDiamond, terms: '   ' };

const renderProduct = () =>
  render(
    <MemoryRouter initialEntries={['/servicio/svc-ff']}>
      <Routes>
        <Route path="/servicio/:id" element={<Product />} />
      </Routes>
    </MemoryRouter>
  );

describe('Product — términos por servicio (fuente única: service.terms)', () => {
  beforeEach(() => {
    vi.mocked(getServiceById).mockReset();
  });

  it('el modal de términos muestra service.terms, sin fallback a términos genéricos', async () => {
    vi.mocked(getServiceById).mockResolvedValue(serviceWithTerms as never);
    renderProduct();

    // Con términos el checkbox aparece y la compra queda bloqueada hasta aceptar
    await screen.findByRole('checkbox');
    expect(screen.getByRole('button', { name: /Comprar con saldo/i })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /términos y condiciones/i }));

    expect(
      await screen.findByText('Los diamantes se entregan en tu cuenta de Free Fire.')
    ).toBeInTheDocument();
    expect(screen.queryByText(/No hay términos/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Aceptar y continuar/i }));
    expect(screen.getByRole('checkbox')).toBeChecked();
    expect(screen.getByRole('button', { name: /Comprar con saldo/i })).toBeEnabled();
  });

  it('servicio sin términos: oculta el checkbox y la compra no queda bloqueada', async () => {
    vi.mocked(getServiceById).mockResolvedValue(serviceWithoutTerms as never);
    renderProduct();

    const buyButton = await screen.findByRole('button', { name: /Comprar con saldo/i });
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByRole('button', { name: /términos y condiciones/i })).toBeNull();
    expect(buyButton).toBeEnabled();
    expect(screen.getByRole('button', { name: /Comprar por WhatsApp/i })).toBeEnabled();

    // Sin aceptar nada, el flujo de compra abre directo
    fireEvent.click(buyButton);
    expect(await screen.findByTestId('ff-id-input')).toBeInTheDocument();
  });

  it('términos en blanco (solo espacios) se tratan como ausentes', async () => {
    vi.mocked(getServiceById).mockResolvedValue(serviceBlankTerms as never);
    renderProduct();

    const buyButton = await screen.findByRole('button', { name: /Comprar con saldo/i });
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(buyButton).toBeEnabled();
  });
});
