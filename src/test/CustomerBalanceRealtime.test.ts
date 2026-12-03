import { waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { onSnapshot } from 'firebase/firestore';
import type { Mock } from 'vitest';

vi.mock('../services/auth', () => ({
  onAuthChange: vi.fn(),
  checkUserRole: vi.fn(),
  getCustomerData: vi.fn(),
  ensureUserRecord: vi.fn(),
  logout: vi.fn(),
}));

import { useAuthStore } from '../store/authStore';
import * as authSvc from '../services/auth';

type SnapNext = (snapshot: unknown) => void;

const mockedOnSnapshot = onSnapshot as unknown as Mock;

let authCallback: (user: unknown) => void | Promise<void> = () => {};
let snapshotNext: SnapNext | null = null;
const unsubscribeSpy = vi.fn();

const makeUser = (uid: string, role: string) =>
  ({
    uid,
    email: `${uid}@test.com`,
    emailVerified: true,
    providerData: [{ providerId: 'password' }],
    getIdTokenResult: vi.fn().mockResolvedValue({ claims: { role } }),
  }) as never;

const baseCustomer = {
  uid: 'u1',
  email: 'u1@test.com',
  firstName: 'Ana',
  lastName: 'Gómez',
  phone: '+573001112233',
  balance: 1000,
  createdAt: new Date(),
};

const customerFor = (uid: string) => ({
  ...baseCustomer,
  uid,
  email: `${uid}@test.com`,
});

const rawDoc = (overrides: Record<string, unknown> = {}) => ({
  exists: () => true,
  data: () => ({
    email: 'u1@test.com',
    firstName: 'Ana',
    lastName: 'Gómez',
    phone: '+573001112233',
    balance: 1000,
    ...overrides,
  }),
});

const captureAuthCallback = () => {
  vi.mocked(authSvc.onAuthChange).mockImplementation((cb: never) => {
    authCallback = cb as unknown as (user: unknown) => void | Promise<void>;
    return () => {};
  });
};

const armSnapshotListener = () => {
  mockedOnSnapshot.mockImplementation((_ref: unknown, onNext: SnapNext) => {
    snapshotNext = onNext;
    return unsubscribeSpy;
  });
};

const signInAs = async (uid: string, role: string) => {
  captureAuthCallback();
  armSnapshotListener();
  vi.mocked(authSvc.getCustomerData).mockImplementation(async (customerUid: string) =>
    customerFor(customerUid)
  );
  await useAuthStore.getState().initialize();
  await authCallback(makeUser(uid, role));
};

const setVisibility = (state: DocumentVisibilityState) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  document.dispatchEvent(new Event('visibilitychange'));
};

const resetAuthState = () => {
  useAuthStore.setState({
    user: null,
    userTenantId: null,
    customer: null,
    isAdmin: false,
    role: null,
    loading: false,
    initialized: false,
    emailVerified: false,
    requiresProfileCompletion: false,
    manualProfileCompletionOpen: false,
  });
};

beforeEach(() => {
  vi.clearAllMocks();
  snapshotNext = null;
  resetAuthState();
});

afterEach(async () => {
  // logout = detach del listener + reset de initPromise para el próximo test
  await useAuthStore.getState().logout();
  resetAuthState();
  snapshotNext = null;
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
});

describe('listener realtime de saldo (customers/{uid})', () => {
  it('cliente: el snapshot actualiza el saldo en el store sin recargar', async () => {
    await signInAs('u1', 'client');

    expect(mockedOnSnapshot).toHaveBeenCalledTimes(1);
    expect(useAuthStore.getState().customer?.balance).toBe(1000);

    snapshotNext!(rawDoc({ balance: 45000 }));

    expect(useAuthStore.getState().customer?.balance).toBe(45000);
    expect(useAuthStore.getState().customer?.uid).toBe('u1');
  });

  it('snapshot con los mismos campos NO dispara setState (misma referencia)', async () => {
    await signInAs('u1', 'client');
    const before = useAuthStore.getState().customer;

    snapshotNext!(rawDoc());

    expect(useAuthStore.getState().customer).toBe(before);
  });

  it('rol reseller NO adjunta listener (no tiene doc customers propio)', async () => {
    captureAuthCallback();
    armSnapshotListener();
    await useAuthStore.getState().initialize();
    await authCallback(makeUser('r1', 'reseller'));

    expect(mockedOnSnapshot).not.toHaveBeenCalled();
    expect(useAuthStore.getState().role).toBe('reseller');
    expect(useAuthStore.getState().customer).toBeNull();
  });

  it('rol admin NO adjunta listener', async () => {
    captureAuthCallback();
    armSnapshotListener();
    await useAuthStore.getState().initialize();
    await authCallback(makeUser('a1', 'admin'));

    expect(mockedOnSnapshot).not.toHaveBeenCalled();
    expect(useAuthStore.getState().isAdmin).toBe(true);
    expect(useAuthStore.getState().customer).toBeNull();
  });

  it('sin sesión (auth null) NO adjunta listener', async () => {
    captureAuthCallback();
    armSnapshotListener();
    await useAuthStore.getState().initialize();
    await authCallback(null);

    expect(mockedOnSnapshot).not.toHaveBeenCalled();
    expect(useAuthStore.getState().customer).toBeNull();
  });

  it('logout hace unsubscribe y el snapshot posterior NO escribe en el store', async () => {
    await signInAs('u1', 'client');
    const staleNext = snapshotNext!;

    await useAuthStore.getState().logout();

    expect(unsubscribeSpy).toHaveBeenCalledTimes(1);
    expect(useAuthStore.getState().customer).toBeNull();

    staleNext(rawDoc({ balance: 999999 }));

    expect(useAuthStore.getState().customer).toBeNull();
  });

  it('cambio de usuario baja el listener viejo e ignora su snapshot', async () => {
    await signInAs('u1', 'client');
    const staleNext = snapshotNext!;

    await authCallback(makeUser('u2', 'client'));

    expect(unsubscribeSpy).toHaveBeenCalledTimes(1);
    expect(useAuthStore.getState().customer?.uid).toBe('u2');

    staleNext(rawDoc({ balance: 999999 }));

    expect(useAuthStore.getState().customer?.uid).toBe('u2');
    expect(useAuthStore.getState().customer?.balance).toBe(1000);
  });

  it('visibilitychange → refetch barato del saldo al volver a la pestaña', async () => {
    await signInAs('u1', 'client');
    vi.mocked(authSvc.getCustomerData).mockResolvedValueOnce({ ...baseCustomer, balance: 77000 });

    setVisibility('visible');

    await waitFor(() => expect(useAuthStore.getState().customer?.balance).toBe(77000));
    expect(authSvc.getCustomerData).toHaveBeenCalledWith('u1');
  });

  it('tras logout el handler de visibilitychange queda removido (sin leak)', async () => {
    await signInAs('u1', 'client');
    await useAuthStore.getState().logout();
    const callsBefore = vi.mocked(authSvc.getCustomerData).mock.calls.length;

    setVisibility('visible');
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(authSvc.getCustomerData).toHaveBeenCalledTimes(callsBefore);
  });
});

describe('patchBalance (mutación controlada → reflejo inmediato)', () => {
  it('aplica el nuevo saldo de inmediato', () => {
    useAuthStore.setState({ customer: { ...baseCustomer } });

    useAuthStore.getState().patchBalance(9000);

    expect(useAuthStore.getState().customer?.balance).toBe(9000);
  });

  it('valor idéntico → no setea (misma referencia, cero re-render)', () => {
    useAuthStore.setState({ customer: { ...baseCustomer } });
    useAuthStore.getState().patchBalance(baseCustomer.balance);
    const reference = useAuthStore.getState().customer;

    useAuthStore.getState().patchBalance(baseCustomer.balance);

    expect(useAuthStore.getState().customer).toBe(reference);
  });

  it('sin customer en sesión no hace nada', () => {
    useAuthStore.getState().patchBalance(123);

    expect(useAuthStore.getState().customer).toBeNull();
  });
});
