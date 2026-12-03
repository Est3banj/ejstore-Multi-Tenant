import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const authState = vi.hoisted(() => ({
  currentUser: null as { getIdToken: () => Promise<string> } | null,
  authStateReady: async () => {},
}));

vi.mock('../firebase', () => ({ auth: authState }));

import { customCallable } from '../apiClient';

const fetchMock = vi.fn();

describe('customCallable', () => {
  beforeEach(() => {
    authState.currentUser = { getIdToken: async () => 'test-token' };
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('resolves with { data } unwrapped from the result envelope', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ result: { success: true, balance: 100 } }),
    });

    const res = await customCallable<{ success: boolean; balance: number }>('getRechargeHistory', {
      tenantId: 't1',
    });

    expect(res.data).toEqual({ success: true, balance: 100 });
    expect(res.data.balance).toBe(100);
  });

  it('POSTs to /api/{name} with body { data } and no Authorization header when signed out', async () => {
    authState.currentUser = null;
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ result: null }) });

    await customCallable('getPublicAccount', { token: 'abc' });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/getPublicAccount');
    expect(init.method).toBe('POST');
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(init.headers.Authorization).toBeUndefined();
    expect(init.body).toBe(JSON.stringify({ data: { token: 'abc' } }));
  });

  it('sends Authorization: Bearer <idToken> when a session exists', async () => {
    authState.currentUser = { getIdToken: async () => 'fresh-token' };
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ result: {} }) });

    await customCallable('processPurchase', {});

    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers.Authorization).toBe('Bearer fresh-token');
  });

  it('rejects with functions/<code> and the original message from the error envelope', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 403,
      text: async () =>
        JSON.stringify({
          error: {
            code: 'permission-denied',
            status: 'PERMISSION_DENIED',
            message: 'No tiene permisos de admin',
          },
        }),
    });

    const err = await customCallable('processRecharge', {}).catch((e) => e);
    expect(err.code).toBe('functions/permission-denied');
    expect(err.message).toBe('No tiene permisos de admin');
  });

  it('derives the code from the HTTP status when the error body has no envelope', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 401, text: async () => 'non-json' });

    const err = await customCallable('getRechargeHistory', {}).catch((e) => e);
    expect(err.code).toBe('functions/unauthenticated');
  });

  it('preserves structured membership errors so contact recovery never relies on message matching', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 409, text: async () => JSON.stringify({
      error: { code: 'failed-precondition', message: 'Revisión requerida', details: { code: 'MEMBRESIA_PENDIENTE' } },
    }) });
    await expect(customCallable('onUsuarioCreado', {})).rejects.toMatchObject({
      code: 'functions/failed-precondition', details: { code: 'MEMBRESIA_PENDIENTE' },
    });
  });

  it('rejects with functions/deadline-exceeded after the 70s timeout', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(
      (_url: string, init: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () =>
            reject(new DOMException('The operation was aborted.', 'AbortError'))
          );
        })
    );

    const pending = customCallable('extraerCodigo', {}).catch((e) => e);
    await vi.advanceTimersByTimeAsync(70_000);
    const err = await pending;

    expect(err.code).toBe('functions/deadline-exceeded');
    expect(err.message).toBe('La consulta tardó más de lo esperado. Revisá el estado de la operación antes de reintentar.');
  });

  it('rejects with functions/unavailable when the network is down', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));

    const err = await customCallable('processPurchase', {}).catch((e) => e);
    expect(err.code).toBe('functions/unavailable');
    expect(err.message).toBe('No se pudo conectar con el servidor. Intentá de nuevo.');
  });

  it('uses VITE_API_URL as absolute base when set', async () => {
    vi.stubEnv('VITE_API_URL', 'https://api.example.com');
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ result: null }) });

    await customCallable('getUserRole', {});

    expect(fetchMock.mock.calls[0][0]).toBe('https://api.example.com/api/getUserRole');
  });

  it('falls back to same-origin /api when VITE_API_URL is unset', async () => {
    vi.stubEnv('VITE_API_URL', '');
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ result: null }) });

    await customCallable('getUserRole', {});

    expect(fetchMock.mock.calls[0][0]).toBe('/api/getUserRole');
  });

  it('sends body {} when data is omitted (JSON.stringify drops undefined)', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ result: null }) });

    await customCallable('sendOtpVerification');

    expect(fetchMock.mock.calls[0][1].body).toBe('{}');
  });
});
