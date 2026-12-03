import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Home, { EASE_OUT } from '../pages/Home';
import { SIGNUP_BONUS } from '../services/auth';
import { useTenantStore } from '../store/tenantStore';
import { TENANT_DEFAULTS } from '../types';
import { withTenantParam } from '../utils/tenantUrl';

const h = vi.hoisted(() => ({
  app: {} as Record<string, unknown>,
  auth: {} as Record<string, unknown>,
  reduced: false,
}));

vi.mock('../context/AppContext', () => ({
  useApp: () => h.app,
}));

vi.mock('../store/authStore', () => ({
  useAuthStore: (selector?: (state: Record<string, unknown>) => unknown) =>
    selector ? selector(h.auth) : h.auth,
}));

vi.mock('../services/apiClient', () => ({
  customCallable: vi.fn(),
}));

vi.mock('../services/marketplace', () => ({
  getAvailableServiceStock: vi.fn().mockResolvedValue(0),
  processPurchase: vi.fn(),
  createDiamondOrder: vi.fn(),
}));

// useReducedMotion mockeable por test (el real cachea matchMedia en el primer
// call a nivel de módulo, lo que volvería order-dependiente el path reduced).
// motion/whileInView/useSpring/useTransform siguen siendo los reales.
vi.mock('framer-motion', async (importOriginal) => {
  const actual = await importOriginal<typeof import('framer-motion')>();
  return {
    ...actual,
    useReducedMotion: () => h.reduced,
  };
});

vi.mock('../components/BannerSlider', () => ({ default: () => null }));
vi.mock('../components/Roulette', () => ({ default: () => null }));
vi.mock('../components/ServiceCard', () => ({ default: () => null }));

import { customCallable } from '../services/apiClient';

function LocationProbe() {
  const location = useLocation();
  return (
    <div data-testid="location-probe">
      {location.pathname}
      {location.search}
      {location.hash}
    </div>
  );
}

const renderHome = (statsMock?: () => Promise<unknown>) => {
  if (statsMock) {
    vi.mocked(customCallable).mockImplementation(statsMock as never);
  } else {
    vi.mocked(customCallable).mockResolvedValue({
      data: { rechargesThisMonth: 0 },
    } as never);
  }

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0, staleTime: 0 } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/?v=StoreA']}>
        <Routes>
          <Route path="/" element={<Home />} />
        </Routes>
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>
  );
};

beforeEach(() => {
  vi.clearAllMocks();
  h.reduced = false;
  h.app = {
    settings: { primaryColor: '#E50914' },
    services: [],
    banners: [],
    tenant: { id: 'StoreA' },
  };
  h.auth = { user: null, customer: null };
  useTenantStore.setState({
    tenant: { ...TENANT_DEFAULTS, id: 'StoreA', name: 'Store A' },
    loading: false,
    error: null,
  });
});

describe('Home CTA Option C — copy honesto', () => {
  it('badge "Diamantes Free Fire" estilo emerald (sin prefijo NUEVO)', () => {
    renderHome();
    const badge = screen.getByTestId('register-cta-badge');
    expect(badge).toHaveTextContent('Diamantes Free Fire');
    expect(badge).not.toHaveTextContent(/NUEVO/i);
    expect(badge.className).toContain('bg-emerald-500');
  });

  it('H1 "Comprá al instante" + sub con Bre-B; SIGNUP_BONUS en línea propia de bonificación', () => {
    renderHome();
    expect(screen.getByTestId('register-cta-title')).toHaveTextContent(
      'Comprá al instante'
    );
    const sub = screen.getByTestId('register-cta-sub');
    expect(sub).toHaveTextContent(
      'Creá tu cuenta, recargá saldo desde cualquier banco con llaves Bre-B y comprá en segundos.'
    );
    // El bono vive en su propio elemento (no en el sub), con el valor dinámico
    const bonus = screen.getByTestId('register-cta-bonus');
    expect(bonus).toHaveTextContent(
      `Bonificación de $${SIGNUP_BONUS.toLocaleString('es-AR')} al registrarte.`
    );
    expect(sub.textContent).not.toMatch(/\$[\d.]+/);
    // Copy prohibido
    expect(sub.textContent).not.toMatch(/sin whatsapp/i);
    expect(sub.textContent).not.toMatch(/netflix|disney|hbo/i);
    expect(screen.getByTestId('register-cta-section').textContent).not.toMatch(
      /forma automática/i
    );
  });

  it('micro-fila de confianza Google + sin tarjeta de crédito', () => {
    renderHome();
    expect(screen.getByTestId('register-cta-trust')).toHaveTextContent(
      'Registro con Google · Sin tarjeta de crédito'
    );
  });

  it('3 pasos en tira (crear cuenta → recargar saldo → comprar)', () => {
    renderHome();
    const steps = screen.getByTestId('register-cta-steps');
    expect(screen.getByTestId('register-cta-step-1')).toHaveTextContent(
      '1. Crear cuenta'
    );
    expect(screen.getByTestId('register-cta-step-2')).toHaveTextContent(
      '2. Recargar saldo'
    );
    expect(screen.getByTestId('register-cta-step-3')).toHaveTextContent(
      '3. Comprar'
    );
    expect(steps.className).toContain('flex-col');
    expect(steps.className).toContain('sm:flex-row');
  });

  it('sin emojis en el texto de la sección (copy profesional)', () => {
    renderHome();
    const text = screen.getByTestId('register-cta-section').textContent ?? '';
    // Bloques emoji Unicode: símbolos/pictogramas + flechas decorativas
    expect(text).not.toMatch(/[\u{1F000}-\u{1FAFF}]/u);
    expect(text).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);
    expect(text).not.toMatch(/[→✨🔥💎🎮⚡]/u);
  });
});

describe('Home CTA Option C — CTAs dobles', () => {
  it('primario "Crear cuenta" dispatch openAuthModal detail register', () => {
    renderHome();
    const primary = screen.getByTestId('register-cta-primary');
    expect(primary).toHaveTextContent('Crear cuenta');
    expect(primary.textContent).not.toMatch(/gratis/i);
    const listener = vi.fn();
    window.addEventListener('openAuthModal', listener);
    fireEvent.click(primary);
    expect(listener).toHaveBeenCalledTimes(1);
    expect((listener.mock.calls[0][0] as CustomEvent).detail).toBe('register');
    window.removeEventListener('openAuthModal', listener);
  });

  it('secundario "Ver diamantes" navega con ?v= + #servicios (withTenantParam)', async () => {
    renderHome();
    const expected = withTenantParam('/#servicios');
    expect(expected).toBe('/tienda/StoreA#servicios');

    const secondary = screen.getByTestId('register-cta-secondary');
    expect(secondary).toHaveTextContent('Ver diamantes');
    expect(secondary.textContent).not.toMatch(/catálogo/i);
    fireEvent.click(secondary);

    await waitFor(() => {
      expect(screen.getByTestId('location-probe').textContent).toBe(expected);
    });
  });
});

describe('Home CTA Option C — prueba social (umbral 10)', () => {
  it('muestra "{n} recargas este mes" cuando n >= 10 (sin emoji)', async () => {
    renderHome(async () => ({ data: { rechargesThisMonth: 42 } } as never));

    const stats = await screen.findByTestId('register-cta-stats');
    expect(stats).toHaveTextContent('42 recargas este mes');
    expect(stats.textContent).not.toMatch(/[\u{1F000}-\u{1FAFF}]/u);
  });

  it('oculta la línea cuando n < 10', async () => {
    renderHome(async () => ({ data: { rechargesThisMonth: 9 } } as never));
    await waitFor(() => {
      expect(customCallable).toHaveBeenCalledWith('getPublicStats', {});
    });
    expect(screen.queryByTestId('register-cta-stats')).toBeNull();
  });

  it('oculta la línea cuando el fetch falla (graceful)', async () => {
    renderHome(async () => {
      throw new Error('network');
    });
    await waitFor(() => {
      expect(customCallable).toHaveBeenCalledWith('getPublicStats', {});
    });
    // retry:false → query en error; sin data → sin stats
    await waitFor(() => {
      expect(screen.queryByTestId('register-cta-stats')).toBeNull();
    });
  });

  it('oculta la línea cuando n = 0', async () => {
    renderHome(async () => ({ data: { rechargesThisMonth: 0 } } as never));
    await waitFor(() => {
      expect(customCallable).toHaveBeenCalled();
    });
    expect(screen.queryByTestId('register-cta-stats')).toBeNull();
  });
});

describe('Home CTA Option C — gating por sesión', () => {
  it('logueado (customer presente) NO renderiza la sección', () => {
    h.auth = { user: { uid: 'u1' }, customer: { uid: 'u1', balance: 1000 } };
    renderHome();
    expect(screen.queryByTestId('register-cta-section')).toBeNull();
  });

  it('la query de stats está disabled cuando no hay sección (0 callables)', () => {
    h.auth = { user: { uid: 'u1' }, customer: { uid: 'u1', balance: 1000 } };
    renderHome();
    expect(customCallable).not.toHaveBeenCalled();
  });
});

// ─── Motion del CTA (entrada stagger + glow + reduced-motion) ──────────────

const ORIGINAL_MATCH_MEDIA = window.matchMedia;

// jsdom: sin matchMedia de puntero fino por defecto (setup.ts → matches:false).
// Este helper simula desktop (hover+fine) para el test del glow.
const mockFinePointer = (fine: boolean) => {
  window.matchMedia = ((query: string) => ({
    matches: fine && query.includes('hover: hover') && query.includes('pointer: fine'),
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as typeof window.matchMedia;
};

afterEach(() => {
  window.matchMedia = ORIGINAL_MATCH_MEDIA;
});

describe('Home CTA Option C — motion (entrada, glow, reduced)', () => {
  it('renderiza todos los hijos de la sección (sin regresión de visibilidad)', () => {
    renderHome();
    const testids = [
      'register-cta-card',
      'register-cta-badge',
      'register-cta-title',
      'register-cta-sub',
      'register-cta-bonus',
      'register-cta-trust',
      'register-cta-steps',
      'register-cta-step-1',
      'register-cta-step-2',
      'register-cta-step-3',
      'register-cta-primary',
      'register-cta-secondary',
      'register-cta-glow',
    ];
    for (const id of testids) {
      expect(screen.getByTestId(id)).toBeInTheDocument();
    }
    // Copy de pasos intacto a pesar de los círculos numerados
    expect(screen.getByTestId('register-cta-step-1')).toHaveTextContent(
      '1. Crear cuenta'
    );
    expect(screen.getByTestId('register-cta-step-2')).toHaveTextContent(
      '2. Recargar saldo'
    );
    expect(screen.getByTestId('register-cta-step-3')).toHaveTextContent(
      '3. Comprar'
    );
    // Números en círculo (spec: steps strip)
    const circle = screen.getByTestId('register-cta-step-1').querySelector('[aria-hidden]');
    expect(circle?.className).toContain('rounded-full');
  });

  it('entrada del card: opacity 0 + transform translateY(16px) vía whileInView once', () => {
    renderHome();
    // El mock de IntersectionObserver no dispara → el card queda en su
    // estado inicial, lo que demuestra que la entrada está cableada con el
    // transform string completo (no y: de framer-motion) y once:true.
    const card = screen.getByTestId('register-cta-card');
    expect(card.style.opacity).toBe('0');
    expect(card.style.transform).toContain('translateY(16px)');
  });

  it('EASE_OUT es cubic-bezier(0.23, 1, 0.32, 1) (curva exportada, sin ease-in nativo)', () => {
    expect(EASE_OUT).toEqual([0.23, 1, 0.32, 1]);
  });

  it('glow: capa radial con pointer-events:none, estática y centrada (jsdom = touch)', () => {
    renderHome();
    const glow = screen.getByTestId('register-cta-glow');
    expect(glow).toHaveClass('pointer-events-none');
    expect(glow.getAttribute('aria-hidden')).toBe('true');
    expect(glow.style.transform).toContain('translate(-50%');
    const opacity = parseFloat(glow.style.opacity);
    expect(opacity).toBeGreaterThanOrEqual(0.15);
    expect(opacity).toBeLessThanOrEqual(0.35);
  });

  it('reduced motion: entrance opacity-only (sin translateY) en card y badge', () => {
    h.reduced = true;
    renderHome();
    const card = screen.getByTestId('register-cta-card');
    expect(card.style.opacity).toBe('0');
    expect(card.style.transform).not.toContain('translateY');
    const badge = screen.getByTestId('register-cta-badge');
    expect(badge.style.opacity).toBe('0');
    expect(badge.style.transform).not.toContain('translateY');
  });

  it('reduced motion: glow permanece estático aunque el puntero sea fino', async () => {
    h.reduced = true;
    mockFinePointer(true);
    renderHome();
    const glow = screen.getByTestId('register-cta-glow');
    const before = glow.style.transform;
    fireEvent.pointerMove(screen.getByTestId('register-cta-card'), {
      clientX: 80,
      clientY: 40,
    });
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(glow.style.transform).toBe(before);
  });

  it('puntero fino: el glow sigue al puntero (sólo transform, spring-smoothed)', async () => {
    mockFinePointer(true);
    renderHome();
    const glow = screen.getByTestId('register-cta-glow');
    const before = glow.style.transform;
    fireEvent.pointerMove(screen.getByTestId('register-cta-card'), {
      clientX: 140,
      clientY: 90,
    });
    await waitFor(
      () => {
        expect(glow.style.transform).not.toBe(before);
      },
      { timeout: 2000 }
    );
    // Sigue siendo un translate compuesto (centrado + offset), sin rotación/scale
    expect(glow.style.transform).toContain('translate(-50%');
  });

  it('botones: sin transition-all, hover gated por (hover:hover) y (pointer:fine), press 0.98', () => {
    renderHome();
    for (const id of ['register-cta-primary', 'register-cta-secondary']) {
      const button = screen.getByTestId(id);
      expect(button.className).not.toContain('transition-all');
      expect(button.className).toContain(
        '[@media(hover:hover)_and_(pointer:fine)]:hover:scale-[1.02]'
      );
      expect(button.className).toContain(
        '[@media(hover:hover)_and_(pointer:fine)]:hover:active:scale-[0.98]'
      );
      expect(button.className).toContain('active:scale-[0.98]');
      // Curva y press-duration vía propiedades arbitrarias: Tailwind 3.4
      // descarta los valores arbitrarios de ease/duration por ambigüedad
      // (no generan CSS), así que se usan propiedades arbitrarias completas.
      expect(button.className).toContain(
        '[transition-timing-function:cubic-bezier(0.23,1,0.32,1)]'
      );
      expect(button.className).toContain('active:[transition-duration:120ms]');
      expect(button.className).toContain('duration-150');
    }
    // Propiedades de transición nombradas (nunca `transition: all`)
    expect(screen.getByTestId('register-cta-primary').className).toContain(
      'transition-[transform]'
    );
    expect(screen.getByTestId('register-cta-secondary').className).toContain(
      'transition-[color,text-decoration-color,transform]'
    );
  });
});
