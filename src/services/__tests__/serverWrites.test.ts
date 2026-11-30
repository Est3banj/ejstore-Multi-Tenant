import { beforeEach, describe, expect, it, vi } from 'vitest';
import { doc, addDoc, updateDoc, setDoc, getDoc } from 'firebase/firestore';
import { customCallable } from '../apiClient';
import { createTicket, updateTicket, processPurchase, processBulkPurchase, createDiamondOrder } from '../marketplace';
import { auth } from '../firebase';
import { register, login, signInWithGoogle, ensureUserRecord, getCustomerData } from '../auth';
import { createRechargeRequest, approveRecharge, rejectRecharge } from '../firestore';

vi.mock('../firebase', () => ({ auth: { currentUser: { uid: 'uid' } }, db: {}, logAnalyticsEvent: vi.fn() }));
vi.mock('../apiClient', () => ({ customCallable: vi.fn() }));
vi.mock('../tenant', () => ({ detectTenantFromUrl: () => 'tenant' }));
vi.mock('firebase/app', () => ({ FirebaseError: class FirebaseError extends Error {} }));
vi.mock('firebase/auth', () => ({
  signInWithEmailAndPassword: vi.fn(async () => ({ user: { uid: 'uid' } })),
  createUserWithEmailAndPassword: vi.fn(async () => ({ user: { uid: 'uid' } })),
  signInWithPopup: vi.fn(async () => ({ user: { uid: 'uid', displayName: 'Test User' } })),
  setPersistence: vi.fn(), browserLocalPersistence: {}, GoogleAuthProvider: class {},
  onAuthStateChanged: vi.fn(), signOut: vi.fn(),
}));

const callable = vi.mocked(customCallable);
beforeEach(() => {
  sessionStorage.clear();
  vi.clearAllMocks();
  callable.mockReset().mockResolvedValue({ data: { ticketId: 'stable-id' } });
  vi.mocked(doc).mockReturnValue({ id: 'stable-id' } as never);
  vi.mocked(getDoc).mockResolvedValue({ exists: () => false } as never);
});

describe('financial intent lifecycle', () => {
  it.each(['purchase', 'bulk', 'diamond'])('%s persists key across ambiguous retry/remount; success starts a new intent', async mode => {
    const submit = () => mode === 'purchase' ? processPurchase({ serviceId: 's', tenantId: 't' })
      : mode === 'bulk' ? processBulkPurchase({ serviceId: 's', tenantId: 't', quantity: 2, customerName: 'B' })
        : createDiamondOrder({ serviceId: 's', tenantId: 't', freeFireId: '123456789', idempotencyKey: 'old-ui-key' });
    callable.mockRejectedValueOnce(new Error('lost response'));
    await expect(submit()).rejects.toThrow('lost response');
    const first = callable.mock.calls[0][1] as { idempotencyKey: string };
    expect(first.idempotencyKey).toMatch(/^fin2_[a-f0-9-]+$/);
    await submit();
    expect(callable.mock.calls[1][1]).toEqual(first);
    await submit();
    expect((callable.mock.calls[2][1] as { idempotencyKey: string }).idempotencyKey).not.toBe(first.idempotencyKey);
  });
  it('scopes pending requests to actor, operation, quantity and beneficiary', async () => {
    callable.mockRejectedValue(new Error('ambiguous'));
    const submit = (quantity = 1, customerName = 'A') => processBulkPurchase({ serviceId: 's', tenantId: 't', quantity, customerName }).catch(() => {});
    await submit(); await submit(2); await submit(1, 'B');
    const original = auth.currentUser!.uid;
    Object.assign(auth.currentUser!, { uid: 'other' });
    try { await submit(); } finally { Object.assign(auth.currentUser!, { uid: original }); }
    const keys = callable.mock.calls.map(call => (call[1] as { idempotencyKey: string }).idempotencyKey);
    expect(new Set(keys).size).toBe(4);
  });
  it('storage failure before sending fails closed; cleanup failure after confirmed success stays successful', async () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementationOnce(() => { throw new Error('storage unavailable'); });
    try { await expect(processPurchase({ serviceId: 's', tenantId: 't' })).rejects.toThrow('storage unavailable'); }
    finally { get.mockRestore(); }
    expect(callable).not.toHaveBeenCalled();
    const remove = vi.spyOn(Storage.prototype, 'removeItem').mockImplementationOnce(() => { throw new Error('cleanup failed'); });
    try { await expect(processPurchase({ serviceId: 's', tenantId: 't' })).resolves.toEqual({ ticketId: 'stable-id' }); }
    finally { remove.mockRestore(); }
  });
});

describe('tickets use authenticated server writes', () => {
  it('retries an ambiguous transport failure with the SAME id; never writes tickets with SDK', async () => {
    callable.mockRejectedValueOnce(Object.assign(new Error('connection lost'), { code: 'functions/unavailable' }));
    expect(await createTicket({ tenantId: 'tenant', subject: 'test' } as never)).toBe('stable-id');
    expect(callable).toHaveBeenCalledTimes(2);
    expect(callable.mock.calls[0]).toEqual(callable.mock.calls[1]);
    expect(callable.mock.calls[0][0]).toBe('createTicket');
    expect(addDoc).not.toHaveBeenCalled();
  });

  it('does not retry validation/authorization failures', async () => {
    callable.mockRejectedValueOnce(Object.assign(new Error('denied'), { code: 'functions/permission-denied' }));
    await expect(createTicket({} as never)).rejects.toThrow('denied');
    expect(callable).toHaveBeenCalledTimes(1);
  });

  it('routes owner confirmation and admin resolution to server endpoints', async () => {
    await updateTicket('ticket', { status: 'closed', adminNotes: 'client copy' });
    expect(callable).toHaveBeenLastCalledWith('closeTicket', { ticketId: 'ticket' });
    await updateTicket('ticket', { status: 'resolved', adminNotes: 'answer' });
    expect(callable).toHaveBeenLastCalledWith('adminUpdateTicket', { ticketId: 'ticket', status: 'resolved', adminNotes: 'answer' });
    expect(updateDoc).not.toHaveBeenCalled();
  });

  it('preserves credential-update helper contract through the existing authorized endpoint', async () => {
    await updateTicket('ticket', { newCredentials: { email: 'new@example.test', password: 'new-password' } });
    expect(callable).toHaveBeenCalledTimes(1);
    expect(callable).toHaveBeenCalledWith('updateTicketCredentials', {
      ticketId: 'ticket', newEmail: 'new@example.test', newPassword: 'new-password',
      newProfileName: undefined, newProfilePin: undefined,
    });
    expect(updateDoc).not.toHaveBeenCalled();
  });
});

describe('legacy recharge adapters use the financial API', () => {
  it('whitelists request fields; server owns beneficiary/status/fees/receipts and replay id', async () => {
    callable.mockResolvedValue({ data: { rechargeId: 'server-id', alreadyPending: true } });
    expect(await createRechargeRequest({ tenantId: 'tenant', customerId: 'forged', userId: 'victim', amount: 10000,
      customerName: 'Test', customerPhone: '3001234567', status: 'approved', processedBy: 'root', feeQuote: {},
      idempotencyKey: 'stable-recharge-key' } as never)).toBe('server-id');
    expect(callable).toHaveBeenCalledExactlyOnceWith('createRechargeRequest', {
      tenantId: 'tenant', amount: 10000, customerName: 'Test', customerPhone: '3001234567', idempotencyKey: 'stable-recharge-key',
    });
    expect(addDoc).not.toHaveBeenCalled(); expect(updateDoc).not.toHaveBeenCalled(); expect(setDoc).not.toHaveBeenCalled();
  });
  it('approval/rejection delegate to settlement and ignore legacy adminId authority', async () => {
    await approveRecharge('r', 'forged-admin');
    expect(callable).toHaveBeenLastCalledWith('processRecharge', { rechargeId: 'r', action: 'approve' });
    await rejectRecharge('r', 'forged-admin', 'sin pago');
    expect(callable).toHaveBeenLastCalledWith('processRecharge', { rechargeId: 'r', action: 'reject', reason: 'sin pago' });
    expect(updateDoc).not.toHaveBeenCalled();
  });
  it('surfaces API denial without SDK fallback', async () => {
    callable.mockRejectedValue(new Error('denied'));
    await expect(approveRecharge('r', 'fake')).rejects.toThrow('denied');
    expect(updateDoc).not.toHaveBeenCalled();
  });
});

describe('user bootstrap uses awaited, bounded, recoverable calls', () => {
  it.each(['password signup', 'password login', 'Google login'])('%s waits for bootstrap', async (flow) => {
    let release!: (value: { data: unknown }) => void;
    callable.mockReturnValueOnce(new Promise((resolve) => { release = resolve; }));
    let finished = false;
    const operation = flow === 'password signup'
      ? register('test@example.test', 'password', 'Test', 'User', '3001234567', 'tenant')
      : flow === 'password login' ? login('test@example.test', 'password') : signInWithGoogle('tenant');
    const pending = operation.then(() => { finished = true; });
    await vi.waitFor(() => expect(callable).toHaveBeenCalledWith('onUsuarioCreado', expect.objectContaining({ customer: true, tenantId: 'tenant' })));
    expect(finished).toBe(false);
    release({ data: { success: true } });
    await pending;
  });

  it('bootstrap failure after confirmed signup does not fail signup or repeat customer/financial writes; later ensure recovers', async () => {
    callable.mockRejectedValueOnce(new Error('down')).mockRejectedValueOnce(new Error('still down'));
    expect((await register('test@example.test', 'password', 'Test', 'User', '3001234567', 'tenant')).uid).toBe('uid');
    expect(callable).toHaveBeenCalledTimes(2);
    expect(setDoc).not.toHaveBeenCalled();
    callable.mockResolvedValueOnce({ data: { success: true } });
    await ensureUserRecord('uid');
    expect(callable).toHaveBeenCalledTimes(3);
    expect(setDoc).not.toHaveBeenCalled();
  });

  it('signup passes profile/referral as hints, leaving tenant/balance/verification writes to the API', async () => {
    await register('test@example.test', 'password', 'Test', 'User', '3001234567', 'tenant', 'referrer');
    expect(callable).toHaveBeenCalledWith('onUsuarioCreado', {
      customer: true, tenantId: 'tenant', resellerId: 'referrer',
      profile: { firstName: 'Test', lastName: 'User', phone: '3001234567' },
    });
    expect(setDoc).not.toHaveBeenCalled();
    expect(updateDoc).not.toHaveBeenCalled();
  });

  it('ensure retries server bootstrap even when a users document already exists (membership backfill)', async () => {
    vi.mocked(getDoc).mockResolvedValue({ exists: () => true, data: () => ({ role: null }) } as never);
    await ensureUserRecord('uid');
    expect(callable).toHaveBeenCalledWith('onUsuarioCreado', { customer: true, tenantId: 'tenant' });
    expect(updateDoc).not.toHaveBeenCalled();
  });

  it('restored password session without tenant backfills through API and rereads actual balance instead of fabricating a bonus', async () => {
    const original = { firstName: 'Existing', balance: 4321, email: 'real@example.test' };
    vi.mocked(getDoc)
      .mockResolvedValueOnce({ exists: () => true, data: () => original } as never)
      .mockResolvedValueOnce({ exists: () => true, data: () => ({ ...original, tenantId: 'tenant' }) } as never);
    expect(await getCustomerData('uid')).toMatchObject({ uid: 'uid', balance: 4321, firstName: 'Existing' });
    expect(callable).toHaveBeenCalledWith('onUsuarioCreado', { customer: true, tenantId: 'tenant' });
    expect(setDoc).not.toHaveBeenCalled();
    expect(updateDoc).not.toHaveBeenCalled();
  });

  it.each([undefined, 'historical-mirror'])('historical profile with tenant %s survives typed pending membership without writing authority', async tenantId => {
    const original = { firstName: 'Historical', phone: '', balance: 4321, email: 'historical@example.test', tenantId };
    vi.mocked(getDoc).mockResolvedValue({ exists: () => true, data: () => original } as never);
    callable.mockRejectedValue(Object.assign(new Error('Revisión requerida'), {
      code: 'functions/failed-precondition', details: { code: 'MEMBRESIA_PENDIENTE' },
    }));
    expect(await getCustomerData('uid')).toMatchObject({ uid: 'uid', balance: 4321, firstName: 'Historical', membershipPending: true });
    expect(setDoc).not.toHaveBeenCalled();
    expect(updateDoc).not.toHaveBeenCalled();
  });
});
