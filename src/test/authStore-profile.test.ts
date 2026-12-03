import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../services/auth', () => ({
  onAuthChange: vi.fn(),
  checkUserRole: vi.fn(),
  getCustomerData: vi.fn(),
  ensureUserRecord: vi.fn(),
  logout: vi.fn(),
}));

import { useAuthStore, computeProfileRequirement } from '../store/authStore';
import * as authSvc from '../services/auth';

const googleUser = {
  uid: 'g-1',
  email: 'google@test.com',
  emailVerified: true,
  providerData: [{ providerId: 'google.com' }],
  getIdTokenResult: vi.fn().mockResolvedValue({ claims: { role: 'client' } }),
} as never;

const passwordUser = {
  uid: 'p-1',
  email: 'pass@test.com',
  emailVerified: true,
  providerData: [{ providerId: 'password' }],
  getIdTokenResult: vi.fn().mockResolvedValue({ claims: { role: 'client' } }),
} as never;

const customerNoPhone = {
  uid: 'g-1',
  email: 'google@test.com',
  firstName: 'Ana',
  lastName: '',
  phone: '',
  balance: 1000,
  createdAt: new Date(),
};

const customerWithPhone = { ...customerNoPhone, phone: '+573001234567' };

let authCallback: (user: unknown) => Promise<void> | void = () => {};

const captureAuthCallback = () => {
  vi.mocked(authSvc.onAuthChange).mockImplementation((cb: never) => {
    authCallback = cb as unknown as (user: unknown) => Promise<void> | void;
    return () => {};
  });
};

describe('computeProfileRequirement derivation matrix', () => {
  it('client + google provider + missing phone → true', () => {
    expect(computeProfileRequirement(googleUser, 'client', { ...customerNoPhone })).toBe(true);
  });

  it('client + google provider + phone present → false', () => {
    expect(computeProfileRequirement(googleUser, 'client', { ...customerWithPhone })).toBe(false);
  });

  it('client + password provider + missing phone → false (never sees modal)', () => {
    expect(computeProfileRequirement(passwordUser, 'client', { ...customerNoPhone })).toBe(false);
  });

  it('admin role → false even if google and phoneless', () => {
    expect(computeProfileRequirement(googleUser, 'admin', { ...customerNoPhone })).toBe(false);
  });

  it('customer missing → false', () => {
    expect(computeProfileRequirement(googleUser, 'client', null)).toBe(false);
  });
});

describe('authStore flag wiring', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      user: googleUser,
      role: 'client',
      customer: { ...customerNoPhone },
      requiresProfileCompletion: true,
      initialized: false,
    });
  });

  it('setCustomer re-derives the flag (phone present clears gating)', () => {
    useAuthStore.getState().setCustomer({ ...customerNoPhone, phone: '+573000000001' });
    expect(useAuthStore.getState().requiresProfileCompletion).toBe(false);

    useAuthStore.getState().setCustomer({ ...customerNoPhone });
    expect(useAuthStore.getState().requiresProfileCompletion).toBe(true);
  });

  it('logout clears the flag', async () => {
    await useAuthStore.getState().logout();
    expect(useAuthStore.getState().requiresProfileCompletion).toBe(false);
    expect(useAuthStore.getState().customer).toBeNull();
  });

  it('session restore (initialize funnel) bootstraps google user and shows modal when phone missing', async () => {
    captureAuthCallback();
    vi.mocked(authSvc.ensureUserRecord).mockResolvedValue(undefined as never);
    vi.mocked(authSvc.getCustomerData).mockResolvedValue({ ...customerNoPhone });

    await useAuthStore.getState().initialize();
    await authCallback(googleUser);

    expect(authSvc.ensureUserRecord).toHaveBeenCalledWith('g-1');
    expect(useAuthStore.getState().requiresProfileCompletion).toBe(true);
  });

  it('session restore does not re-trigger once phone is present', async () => {
    captureAuthCallback();
    vi.mocked(authSvc.getCustomerData).mockResolvedValue({ ...customerWithPhone });

    await useAuthStore.getState().initialize();
    await authCallback(googleUser);

    expect(useAuthStore.getState().requiresProfileCompletion).toBe(false);
  });

  it('password user never bootstraps nor requires completion', async () => {
    captureAuthCallback();
    vi.mocked(authSvc.ensureUserRecord).mockClear();
    vi.mocked(authSvc.getCustomerData).mockResolvedValue({ ...customerNoPhone });

    await useAuthStore.getState().initialize();
    await authCallback(passwordUser);

    expect(authSvc.ensureUserRecord).not.toHaveBeenCalled();
    expect(useAuthStore.getState().requiresProfileCompletion).toBe(false);
  });
});
