import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';
import { isSupported, logEvent } from 'firebase/analytics';

// Fuerza el estado "soportado" ANTES de que services/firebase.ts ejecute su
// init lazy → import dinámico acá abajo (los imports estáticos ya corrieron,
// pero firebase.ts todavía no fue cargado por este archivo).
vi.mocked(isSupported).mockResolvedValue(true);
vi.stubEnv('VITE_FIREBASE_MEASUREMENT_ID', 'G-SYNTHETIC');
afterAll(() => vi.unstubAllEnvs());

const { logAnalyticsEvent } = await import('../services/firebase');

// El init corre en un .then(): hay que flushear los microtareas antes de
// asumir que analytics quedó seteado.
const flushInit = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('logAnalyticsEvent — analytics disponible', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('reenvía el evento a firebase logEvent con nombre y params', async () => {
    await flushInit();

    logAnalyticsEvent('login', { method: 'google' });

    expect(logEvent).toHaveBeenCalledTimes(1);
    expect(logEvent).toHaveBeenCalledWith(expect.anything(), 'login', { method: 'google' });
  });

  it('no lanza aunque logEvent reviente (nunca rompe el flujo del usuario)', async () => {
    await flushInit();
    vi.mocked(logEvent).mockImplementation(() => {
      throw new Error('gtag exploded');
    });

    expect(() => logAnalyticsEvent('purchase', { currency: 'COP', value: 1 })).not.toThrow();
  });
});
