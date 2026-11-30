import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Only SDK and HTTP boundaries are replaced; firebase.ts and apiClient.ts are real.
const sdk = vi.hoisted(() => ({
  auth: {
    currentUser: null as null | {
      getIdToken: ReturnType<typeof vi.fn>;
      getIdTokenResult: ReturnType<typeof vi.fn>;
    },
    authStateReady: vi.fn(async () => {}),
  },
}));
vi.mock('firebase/app', () => ({ initializeApp: vi.fn(() => ({})) }));
vi.mock('firebase/auth', () => ({ getAuth: () => sdk.auth }));
vi.mock('firebase/firestore', () => ({ getFirestore: () => ({}) }));
vi.mock('firebase/storage', () => ({ getStorage: () => ({}) }));
vi.mock('firebase/analytics', () => ({
  getAnalytics: vi.fn(), isSupported: async () => false, logEvent: vi.fn(),
}));

import { customAdminCallable, customCallable } from '../apiClient';

const network = vi.fn();
function session(role: string, token = `${role}-token`) {
  return {
    getIdToken: vi.fn(async () => token),
    getIdTokenResult: vi.fn(async () => ({ token, claims: { role } })),
  };
}

beforeEach(() => {
  sdk.auth.currentUser = null;
  sdk.auth.authStateReady.mockReset().mockResolvedValue(undefined);
  network.mockReset().mockResolvedValue({ ok: true, json: async () => ({ result: { enabled: true } }) });
  vi.stubGlobal('fetch', network);
  vi.stubEnv('VITE_API_URL', '');
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('real API client unified-session contract', () => {
  it.each(['admin', 'superadmin', 'reseller'])('uses only the verified %s panel token', async role => {
    const user = session(role);
    sdk.auth.currentUser = user;
    expect(customAdminCallable).not.toBe(customCallable);
    await expect(customAdminCallable('getWompiAvailability', { tenantId: 'a' }))
      .resolves.toEqual({ data: { enabled: true } });
    expect(sdk.auth.authStateReady).toHaveBeenCalledOnce();
    expect(network).toHaveBeenCalledExactlyOnceWith('/api/getWompiAvailability', expect.objectContaining({
      headers: expect.objectContaining({ Authorization: `Bearer ${role}-token` }),
      body: JSON.stringify({ data: { tenantId: 'a' } }),
    }));
    expect(user.getIdToken).not.toHaveBeenCalled();
  });

  it('waits for Firebase restoration before selecting the panel identity', async () => {
    sdk.auth.authStateReady.mockImplementationOnce(async () => { sdk.auth.currentUser = session('reseller'); });
    await customAdminCallable('getWompiAvailability');
    expect(network.mock.calls[0][1].headers.Authorization).toBe('Bearer reseller-token');
  });

  it.each(['client', 'customer', '', 'unknown'])('rejects %s claims without sending a request', async role => {
    sdk.auth.currentUser = session(role);
    await expect(customAdminCallable('getWompiConfig')).rejects.toMatchObject({ code: 'functions/permission-denied' });
    expect(network).not.toHaveBeenCalled();
  });

  it('rejects a missing panel session without anonymous fallback', async () => {
    await expect(customAdminCallable('getWompiConfig')).rejects.toMatchObject({ code: 'functions/unauthenticated' });
    expect(network).not.toHaveBeenCalled();
  });

  it('rejects a session changed while resolving its claims', async () => {
    const user = session('admin');
    sdk.auth.currentUser = user;
    user.getIdTokenResult.mockImplementationOnce(async () => {
      sdk.auth.currentUser = session('client');
      return { token: 'old-admin-token', claims: { role: 'admin' } };
    });
    await expect(customAdminCallable('getWompiConfig')).rejects.toMatchObject({ code: 'functions/unauthenticated' });
    expect(network).not.toHaveBeenCalled();
  });

  it('rejects an empty panel token', async () => {
    sdk.auth.currentUser = session('admin', '');
    await expect(customAdminCallable('getWompiConfig')).rejects.toMatchObject({ code: 'functions/unauthenticated' });
    expect(network).not.toHaveBeenCalled();
  });

  it.each([false, true])('never sends anonymously after token failure (panel=%s)', async panel => {
    const user = session(panel ? 'reseller' : 'client');
    sdk.auth.currentUser = user;
    user.getIdToken.mockRejectedValue(new Error('token failure'));
    user.getIdTokenResult.mockRejectedValue(new Error('token failure'));
    await expect((panel ? customAdminCallable : customCallable)('getWompiAvailability'))
      .rejects.toMatchObject({ code: 'functions/unauthenticated' });
    expect(network).not.toHaveBeenCalled();
  });

  it.each([false, true])('propagates HTTP 401 without retry/fallback (panel=%s)', async panel => {
    sdk.auth.currentUser = session(panel ? 'reseller' : 'client');
    network.mockResolvedValue({ ok: false, status: 401, text: async () => '' });
    await expect((panel ? customAdminCallable : customCallable)('getWompiAvailability'))
      .rejects.toMatchObject({ code: 'functions/unauthenticated' });
    expect(network).toHaveBeenCalledOnce();
    expect(network.mock.calls[0][1].headers.Authorization).toBe(`Bearer ${panel ? 'reseller' : 'client'}-token`);
  });

  it('keeps the client callable on its own current token path', async () => {
    const user = session('client');
    sdk.auth.currentUser = user;
    await customCallable('getWompiAvailability');
    expect(network.mock.calls[0][1].headers.Authorization).toBe('Bearer client-token');
    expect(user.getIdTokenResult).not.toHaveBeenCalled();
  });
});
