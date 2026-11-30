import { render, screen, fireEvent } from '@testing-library/react';
import { BrowserRouter, MemoryRouter, Routes, Route } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import Product from '../pages/Product';
import ServiceCard from '../components/ServiceCard';
import AuthModal from '../components/AuthModal';
import { getServiceById } from '../services/firestore';
import { getAvailableServiceStock } from '../services/marketplace';
import { SIGNUP_BONUS } from '../services/auth';

const h = vi.hoisted(() => ({
  app: {} as Record<string, unknown>,
  auth: {} as Record<string, unknown>,
}));

vi.mock('../services/apiClient', () => ({
  customCallable: vi.fn(),
}));

vi.mock('../services/firestore', () => ({
  getServiceById: vi.fn(),
}));

vi.mock('../services/marketplace', () => ({
  getAvailableServiceStock: vi.fn(),
  processPurchase: vi.fn(),
  createDiamondOrder: vi.fn(),
}));

vi.mock('../context/AppContext', () => ({
  useApp: () => h.app,
}));

vi.mock('../store/authStore', () => ({
  useAuthStore: (selector?: (state: Record<string, unknown>) => unknown) =>
    selector ? selector(h.auth) : h.auth,
}));

// AuthModal sólo necesita las firmas del hook para montar (sin llamadas reales)
vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({
    login: vi.fn(),
    register: vi.fn(),
    signInWithGoogle: vi.fn(),
    emailVerified: true,
    refreshCustomer: vi.fn(),
    refreshVerification: vi.fn(),
    sendOtp: vi.fn(),
    verifyOtp: vi.fn(),
  }),
}));

const diamondService = {
  id: 'svc-diamond',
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

const subscriptionService = {
  id: 'svc-netflix',
  tenantId: 't1',
  name: 'Netflix Premium',
  description: 'Cuenta compartida 1 mes',
  price: 25000,
  category: 'pantallas',
  serviceType: 'subscription',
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

const renderCard = (service: typeof subscriptionService, stock?: number) =>
  render(
    <BrowserRouter>
      <ServiceCard service={service as never} index={0} stock={stock} />
    </BrowserRouter>
  );

const isFollowing = (a: Element, b: Element) =>
  !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

beforeEach(() => {
  vi.mocked(getServiceById).mockReset();
  vi.mocked(getAvailableServiceStock).mockReset();
  h.app = {
    settings: { primaryColor: '#E50914', whatsappNumber: '3100000000' },
    tenant: { id: 't1' },
    services: [],
    refreshServices: vi.fn(),
  };
  h.auth = {
    user: { uid: 'u1' },
    customer: { uid: 'u1', email: 'cliente@test.com', balance: 50000 },
  };
});

describe('Badge "NUEVO" — sólo diamantes', () => {
  it('Product: diamante muestra el badge NUEVO junto al título', async () => {
    vi.mocked(getServiceById).mockResolvedValue(diamondService as never);

    renderProduct('svc-diamond');

    const badge = await screen.findByTestId('nuevo-badge');
    expect(badge).toHaveTextContent('NUEVO');
  });

  it('Product: suscripción NO muestra el badge NUEVO', async () => {
    vi.mocked(getServiceById).mockResolvedValue(subscriptionService as never);
    vi.mocked(getAvailableServiceStock).mockResolvedValue(5);

    renderProduct('svc-netflix');

    expect(await screen.findByText('Netflix Premium')).toBeInTheDocument();
    expect(screen.queryByTestId('nuevo-badge')).toBeNull();
  });

  it('ServiceCard: diamante muestra NUEVO, suscripción no', () => {
    const { unmount } = renderCard(diamondService);
    expect(screen.getByText('NUEVO')).toBeInTheDocument();
    unmount();

    renderCard(subscriptionService, 5);
    expect(screen.queryByText('NUEVO')).toBeNull();
  });
});

describe('Stock 0 en suscripción → "por encargo" (nunca "Agotado")', () => {
  it('Product: badge ámbar "Disponible por encargo", sin string "Agotado"', async () => {
    vi.mocked(getServiceById).mockResolvedValue(subscriptionService as never);
    vi.mocked(getAvailableServiceStock).mockResolvedValue(0);

    renderProduct('svc-netflix');

    const badge = await screen.findByTestId('availability-badge');
    expect(badge).toHaveTextContent('Disponible por encargo');
    expect(badge.className).toContain('bg-amber-500/15');
    expect(screen.queryByText('Agotado')).toBeNull();
  });

  it('Product: WhatsApp es el CTA primario (verde, primero) y el de saldo queda deshabilitado', async () => {
    vi.mocked(getServiceById).mockResolvedValue(subscriptionService as never);
    vi.mocked(getAvailableServiceStock).mockResolvedValue(0);

    renderProduct('svc-netflix');

    const whatsapp = await screen.findByTestId('whatsapp-cta');
    const saldo = screen.getByTestId('saldo-cta');

    expect(whatsapp).toBeEnabled();
    expect(whatsapp.className).toContain('border-green-400/50');
    expect(isFollowing(whatsapp, saldo)).toBe(true);

    expect(saldo).toBeDisabled();
    expect(saldo).toHaveAttribute('title', 'Sin stock — pedí por WhatsApp');
    expect(saldo).toHaveTextContent('Sin stock — pedí por WhatsApp');
  });

  it('ServiceCard: badge ámbar "Por encargo" en vez de "Agotado"', () => {
    renderCard(subscriptionService, 0);

    const badge = screen.getByTestId('availability-badge');
    expect(badge).toHaveTextContent('Por encargo');
    expect(badge.className).toContain('bg-amber-500/15');
    expect(screen.queryByText('Agotado')).toBeNull();
  });
});

describe('Stock > 0 — regresión: ambos CTAs como siempre', () => {
  it('Product: stock 8 → "8 disponibles", saldo y WhatsApp habilitados y en el orden original', async () => {
    vi.mocked(getServiceById).mockResolvedValue(subscriptionService as never);
    vi.mocked(getAvailableServiceStock).mockResolvedValue(8);

    renderProduct('svc-netflix');

    expect(await screen.findByText('8 disponibles')).toBeInTheDocument();
    const saldo = screen.getByTestId('saldo-cta');
    const whatsapp = screen.getByTestId('whatsapp-cta');
    expect(saldo).toBeEnabled();
    expect(whatsapp).toBeEnabled();
    expect(whatsapp.className).toContain('border-white/20');
    expect(isFollowing(saldo, whatsapp)).toBe(true);
    expect(screen.queryByText(/por encargo/i)).toBeNull();
    expect(screen.queryByText('Agotado')).toBeNull();
    expect(screen.queryByTestId('register-incentive')).toBeNull();
  });

  it('Product: stock bajo (3) sigue mostrando "Solo 3" con el CTA de saldo operativo', async () => {
    vi.mocked(getServiceById).mockResolvedValue(subscriptionService as never);
    vi.mocked(getAvailableServiceStock).mockResolvedValue(3);

    renderProduct('svc-netflix');

    expect(await screen.findByText('Solo 3')).toBeInTheDocument();
    expect(screen.getByTestId('saldo-cta')).toBeEnabled();
    expect(screen.getByTestId('whatsapp-cta')).toBeEnabled();
  });

  it('ServiceCard: stock 8 → "8 disp." en verde, sin "Por encargo"', () => {
    renderCard(subscriptionService, 8);

    const badge = screen.getByTestId('availability-badge');
    expect(badge).toHaveTextContent('8 disp.');
    expect(badge.className).toContain('bg-emerald-500/15');
    expect(screen.queryByText(/por encargo/i)).toBeNull();
  });
});

describe('Deslogueado → incentivo de registro en el CTA de compra', () => {
  beforeEach(() => {
    h.auth = { user: null, customer: null };
  });

  it('Product: muestra "Registrate y comprá al instante" con el regalo formado desde SIGNUP_BONUS', async () => {
    vi.mocked(getServiceById).mockResolvedValue(subscriptionService as never);
    vi.mocked(getAvailableServiceStock).mockResolvedValue(5);

    renderProduct('svc-netflix');

    expect(await screen.findByTestId('register-cta')).toHaveTextContent(
      'Registrate y comprá al instante'
    );
    expect(screen.getByTestId('signup-bonus-copy')).toHaveTextContent(
      `$${SIGNUP_BONUS.toLocaleString('es-AR')} de regalo al registrarte`
    );
    expect(screen.queryByTestId('saldo-cta')).toBeNull();
    expect(screen.queryByRole('button', { name: /Comprar con saldo/i })).toBeNull();
    expect(screen.getByTestId('whatsapp-cta')).toBeEnabled();
  });

  it('Product: clic en el incentivo abre el AuthModal en modo register', async () => {
    vi.mocked(getServiceById).mockResolvedValue(subscriptionService as never);
    vi.mocked(getAvailableServiceStock).mockResolvedValue(5);

    renderProduct('svc-netflix');

    const listener = vi.fn();
    window.addEventListener('openAuthModal', listener);
    fireEvent.click(await screen.findByTestId('register-cta'));

    expect(listener).toHaveBeenCalledTimes(1);
    expect((listener.mock.calls[0][0] as CustomEvent).detail).toBe('register');
    window.removeEventListener('openAuthModal', listener);
  });
});

describe('AuthModal — jerarquía Google "1 clic"', () => {
  it('Google va primero (arriba del formulario), separado por "o con correo"', () => {
    render(<AuthModal mode="login" onModeChange={vi.fn()} onClose={vi.fn()} />);

    const googleBtn = screen.getByRole('button', { name: /Continuar con Google/i });
    // El <label> de Email no tiene htmlFor asociado → se busca por rol (único textbox en modo login)
    const emailInput = screen.getByRole('textbox');
    const submitBtn = screen.getByRole('button', { name: 'Iniciar Sesión' });

    expect(isFollowing(googleBtn, emailInput)).toBe(true);
    expect(isFollowing(emailInput, submitBtn)).toBe(true);
    expect(screen.getByText('o con correo')).toBeInTheDocument();
  });
});
