import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { sdk } from './sdk-boundary';
import { auth, db, storage, logAnalyticsEvent } from '../../src/services/firebase';
import { register, SIGNUP_BONUS } from '../../src/services/auth';
import { customCallable, customAdminCallable } from '../../src/services/apiClient';
import { getServices, getServiceById, getWholesaleServices } from '../../src/services/firestore';
import { getAvailableServiceStock, getPurchaseCredentials, processPurchase, processBulkPurchase, processDiamondOrder } from '../../src/services/marketplace';
import { useAuthStore } from '../../src/store/authStore';
import { useTenantStore } from '../../src/store/tenantStore';
import Catalogo from '../../src/pages/reseller/CatalogoMayorista';
import Product from '../../src/pages/Product';
import PurchaseResult from '../../src/pages/customer/PurchaseResult';
import { WompiPaymentOption } from '../../src/components/WompiPaymentOption';
import { WompiSettings } from '../../src/components/admin/WompiSettings';
import { RechargeModal } from '../../src/components/RechargeModal';
import HistorialRecargas from '../../src/pages/recargas/HistorialRecargas';

const tenant = { id: 't1', name: 'Synthetic tenant', isActive: true };
const subscription = { tenantId: 't1', name: 'Synthetic subscription', price: 2000, wholesalePrice: 1500, category: 'pantallas', serviceType: 'subscription', active: true, images: [] };
const customer = { uid: 'client-A', email: 'client@example.invalid', firstName: 'Client', lastName: 'A', phone: 'synthetic', balance: 10000, createdAt: { toDate: () => new Date(0) } };
const user = (uid: string, claims = {}) => ({ uid, email: `${uid}@example.invalid`, emailVerified: true, providerData: [], getIdToken: vi.fn(async () => `token-${uid}`), getIdTokenResult: vi.fn(async () => ({ claims, token: `token-${uid}` })) });
const snapshot = (path: string, data: Record<string, unknown> | undefined) => ({ id: path.split('/').at(-1), exists: () => data !== undefined, data: () => data });
const defer = <T,>() => { let resolve!: (value: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { promise, resolve }; };
const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
const quote = { quoteHash: 'a'.repeat(64), feeQuote: { version: 1, currency: 'COP', baseAmount: 10000, processingFee: 0, totalAmount: 10000 } };
let stop: (() => void) | undefined;
let requests: Array<{ name: string; headers: Record<string, string>; data: Record<string, unknown> }>;
let reply: (name: string, data: Record<string, unknown>) => unknown;

async function sessions(panel = false) {
  sdk.documents.set('customers/client-A', customer);
  sdk.emit(auth, panel ? user('reseller-B', { role: 'reseller', tenantId: 't1' }) : user('client-A'));
  stop = await useAuthStore.getState().initialize();
  await waitFor(() => expect(useAuthStore.getState().initialized).toBe(true));
  // Customer session restoration now awaits server enrollment. Assert that
  // boundary before beginning each domain's transport assertions.
  if (!panel) {
    expect(requests).toEqual([expect.objectContaining({ name: 'onUsuarioCreado', headers: expect.objectContaining({ Authorization: 'Bearer token-client-A' }), data: { customer: true } })]);
    expect(sdk.writes).toHaveLength(0);
  }
  requests.length = 0;
}
function mount(node: React.ReactNode, path = '/') {
  const query = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={query}><MemoryRouter initialEntries={[path]}>{node}</MemoryRouter></QueryClientProvider>);
}
const product = () => mount(<Routes><Route path="/tienda/:slug/servicio/:id" element={<Product />} /><Route path="/tienda/:slug/compra-exitosa/:purchaseId" element={<PurchaseResult />} /></Routes>, '/tienda/t1/servicio/svc');
const purchase = () => mount(<Routes><Route path="/tienda/:slug/compra-exitosa/:purchaseId" element={<PurchaseResult />} /></Routes>, '/tienda/t1/compra-exitosa/purchased');

beforeEach(() => {
  stop = undefined;
  sdk.emit(auth, null);
  sdk.documents.clear(); sdk.reads.length = 0; sdk.writes.length = 0;
  sdk.documents.set('services/svc', subscription);
  sdk.documents.set('services/diamond', { ...subscription, name: 'Synthetic diamond', serviceType: 'diamond' });
  sdk.documents.set('resellers/reseller-B', { tenantId: 't1', balance: 10000, commissionPercent: 10 });
  sdk.documents.set('tenants/t1', tenant);
  sdk.getDoc.mockReset().mockImplementation(async ref => {
    sdk.reads.push(ref);
    return snapshot(ref.path, sdk.documents.get(ref.path));
  });
  sdk.getDocs.mockReset().mockImplementation(async ref => {
    sdk.reads.push(ref);
    return { docs: [...sdk.documents].filter(([path, data]) => path.startsWith(ref.path + '/') && path.split('/').length === ref.path.split('/').length + 1 && (ref.filters || []).every((f: { field: string; value: unknown }) => data[f.field] === f.value)).map(([path, data]) => snapshot(path, data)) };
  });
  sdk.logEvent.mockReset();
  useAuthStore.setState({ user: null, customer: null, role: null, userTenantId: null, initialized: false, loading: false, isAdmin: false });
  useTenantStore.setState({ tenant: tenant as import('../../src/types').Tenant, loading: false, error: null });
  requests = [];
  reply = name => name === 'getStockAvailability' ? { available: 3 } : name === 'getPurchaseCredentials' ? { credential: { email: 'assigned@example.invalid', password: 'synthetic-fixture' } } : { success: true };
  vi.stubGlobal('fetch', vi.fn(async (url, options) => {
    const name = String(url).split('/').at(-1)!;
    const data = JSON.parse(options.body).data;
    requests.push({ name, headers: options.headers, data });
    const result = await reply(name, data);
    return result instanceof Response ? result : new Response(JSON.stringify({ result }), { status: 200 });
  }));
});

describe('Wompi real import/session contracts / external boundaries only', () => {
  const reference = `wompi_${'a'.repeat(48)}`;
  const checkout = `https://checkout.wompi.co/p/?public-key=pub_test_SYNTHETIC&reference=${reference}&amount-in-cents=1000000&currency=COP&signature:integrity=${'a'.repeat(64)}`;
  it('admin config reads/saves with the panel token and never writes public tenant settings', async () => {
    await sessions();
    sdk.emit(auth, user('admin-B', { role: 'admin', tenantId: 't1' }));
    reply = () => ({ enabled: false, environment: 'test', publicKey: 'pub_test_SYNTHETIC' });
    mount(<WompiSettings tenantId="t1" />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Guardar Wompi' })).toBeEnabled());
    fireEvent.change(screen.getByLabelText('Llave privada'), { target: { value: 'prv_test_SYNTHETIC' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar Wompi' }));
    await screen.findByText(/Configuración guardada/);
    expect(requests.map(r => [r.name, r.headers.Authorization])).toEqual([
      ['getWompiConfig', 'Bearer token-admin-B'], ['saveWompiConfig', 'Bearer token-admin-B'],
    ]);
    expect(requests[1].data).toMatchObject({ tenantId: 't1', privateKey: 'prv_test_SYNTHETIC' });
    expect(screen.getByLabelText('Llave privada')).toHaveValue('');
    expect(sdk.writes).toHaveLength(0);
  });
  it('customer and reseller quotes use the current unified HTTP session after switching accounts', async () => {
    await sessions();
    reply = name => name === 'getWompiAvailability' ? { enabled: true, environment: 'test' } : quote;
    const first = mount(<WompiPaymentOption amount="10000" tenantId="t1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ver total' }));
    await screen.findByRole('button', { name: /Continuar a Wompi/ }); first.unmount();
    await act(async () => sdk.emit(auth, user('reseller-B', { role: 'reseller', tenantId: 't1' })));
    mount(<WompiPaymentOption amount="10000" tenantId="t1" panel />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ver total' }));
    await screen.findByRole('button', { name: /Continuar a Wompi/ });
    expect(requests.map(r => r.headers.Authorization)).toEqual([
      'Bearer token-client-A', 'Bearer token-client-A', 'Bearer token-reseller-B', 'Bearer token-reseller-B',
    ]);
    expect(sdk.writes).toHaveLength(0);
    expect(useAuthStore.getState().customer).toBeNull();
  });
  it('customer claims cannot authorize secret panel configuration', async () => {
    sdk.emit(auth, user('client-A'));
    mount(<WompiSettings tenantId="t1" />);
    await screen.findByText('No se pudo consultar la configuración Wompi.');
    expect(requests).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Guardar Wompi' })).toBeDisabled();
  });
  it('failed Wompi HTTP availability is visible while the actual modal still opens QR/BRE-B', async () => {
    await sessions();
    sdk.documents.set('tenants/t1', { ...tenant, qrImage: '/synthetic-qr.png', brebKey: 'SYNTHETIC-BREB' });
    reply = () => new Response('{}', { status: 503 });
    mount(<RechargeModal onClose={() => {}} />);
    await screen.findByText(/No se pudo consultar Wompi/);
    expect(screen.queryByRole('button', { name: 'Ver total' })).toBeNull();
    fireEvent.change(screen.getByPlaceholderText('10,000'), { target: { value: '10000' } });
    fireEvent.click(screen.getByRole('button', { name: /Transferencia BRE-B/ }));
    expect(await screen.findByAltText('QR de pago')).toHaveAttribute('src', '/synthetic-qr.png');
    expect(screen.getByText('SYNTHETIC-BREB')).toBeInTheDocument();
  });
  it('tenant switches request the exact selected tenant and discard the old enabled result', async () => {
    sdk.emit(auth, user('client-A'));
    const pending = defer<unknown>(); reply = (_name, data) => data.tenantId === 't1' ? pending.promise : { enabled: false };
    const view = mount(<WompiPaymentOption amount="10000" tenantId="t1" />);
    await waitFor(() => expect(requests).toHaveLength(1));
    view.rerender(<WompiPaymentOption amount="10000" tenantId="t2" />);
    await waitFor(() => expect(requests).toHaveLength(2));
    await act(async () => pending.resolve({ enabled: true, environment: 'prod' }));
    expect(requests.map(r => r.data.tenantId)).toEqual(['t1', 't2']);
    expect(screen.queryByRole('button')).toBeNull();
  });
  it('real reseller history and resume use the current panel token without sending browser amounts', async () => {
    await sessions(true);
    reply = name => name === 'getRechargeHistory' ? { success: true, recharges: [{ id: reference, userId: 'reseller-B', tenantId: 't1', provider: 'wompi', amount: 10000, status: 'pending', customerName: 'Synthetic', createdAt: null }] }
      : name === 'getWompiAvailability' ? { enabled: true, environment: 'prod' } : { checkoutUrl: checkout };
    mount(<HistorialRecargas />);
    await screen.findByText('Synthetic');
    expect(requests.filter(r => r.name === 'getRechargeHistory').map(r => r.headers.Authorization)).toEqual(['Bearer token-reseller-B']);
    expect(requests.every(r => r.headers.Authorization === 'Bearer token-reseller-B')).toBe(true);
    expect(requests[0].data).toEqual({});
    fireEvent.click(await screen.findByRole('button', { name: 'Retomar pago Wompi' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Consultar estado del pago' }));
    await settle();
    expect(requests.find(r => r.name === 'createWompiCheckout')).toMatchObject({ headers: { Authorization: 'Bearer token-reseller-B' }, data: { tenantId: 't1', rechargeId: reference } });
    expect(requests.find(r => r.name === 'createWompiCheckout')?.data).not.toHaveProperty('amount');
    expect(requests.filter(r => r.name === 'createWompiCheckout')).toHaveLength(1);
    expect(requests.filter(r => r.name === 'reconcileWompiPayment').every(r => r.data.rechargeId === reference && !Object.hasOwn(r.data, 'amount'))).toBe(true);
    expect(document.querySelector('script[src*="wompi"]')).toBeNull();
    expect(sdk.writes).toHaveLength(0);
    const historyCount = requests.filter(r => r.name === 'getRechargeHistory').length;
    fireEvent(document, new Event('visibilitychange'));
    // The history and the prepared-payment control both reconcile on return.
    await waitFor(() => expect(requests.filter(r => r.name === 'getRechargeHistory')).toHaveLength(historyCount + 2));
    expect(requests.every(r => r.headers.Authorization === 'Bearer token-reseller-B')).toBe(true);
    expect(requests.at(-1)?.headers.Authorization).toBe('Bearer token-reseller-B');
  });
  it('logout during quote response cannot expose the old private quote', async () => {
    sdk.emit(auth, user('client-A')); const pending = defer<unknown>();
    reply = name => name === 'getWompiAvailability' ? { enabled: true } : pending.promise;
    mount(<WompiPaymentOption amount="10000" tenantId="t1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ver total' }));
    await waitFor(() => expect(requests).toHaveLength(2)); sdk.emit(auth, null);
    await act(async () => pending.resolve(quote));
    await waitFor(() => expect(requests).toHaveLength(2));
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByRole('button', { name: /Continuar a Wompi/ })).toBeNull();
  });
  it('amount edits discard late real HTTP checkout responses without changing balance', async () => {
    await sessions(); const pending = defer<unknown>();
    reply = name => name === 'getWompiAvailability' ? { enabled: true } : pending.promise;
    const view = mount(<WompiPaymentOption amount="10000" tenantId="t1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ver total' }));
    await waitFor(() => expect(requests).toHaveLength(2));
    view.rerender(<WompiPaymentOption amount="20000" tenantId="t1" />);
    await act(async () => pending.resolve(quote));
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByRole('button', { name: /Continuar a Wompi/ })).toBeNull();
    expect(useAuthStore.getState().customer?.balance).toBe(10000);
    expect(sdk.writes).toHaveLength(0);
  });
});
afterEach(async () => { cleanup(); stop?.(); await useAuthStore.getState().logout(); vi.unstubAllGlobals(); });

describe('Real frontend contracts / external SDK and HTTP boundaries only', () => {
  it('shares one Firebase app and session across Firestore and Storage', () => {
    expect(db.app).toBe(auth.app);
    expect(storage.app).toBe(auth.app);
    expect(sdk.sessions.size).toBe(1);
  });
  it('delegates signup bonus and customer creation to authenticated server bootstrap', async () => {
    await register('new@example.invalid', 'synthetic-only', 'New', 'Client', 'fixture', 't1');
    expect(SIGNUP_BONUS).toBe(1000);
    expect(sdk.writes).toHaveLength(0);
    expect(requests).toEqual([expect.objectContaining({ name: 'onUsuarioCreado', headers: expect.objectContaining({ Authorization: 'Bearer token-registered' }), data: { customer: true, tenantId: 't1', profile: { firstName: 'New', lastName: 'Client', phone: 'fixture' } } })]);
  });
  it('forwards analytics to the supported external SDK', async () => {
    await Promise.resolve();
    logAnalyticsEvent('purchase', { value: 2000 });
    expect(sdk.logEvent).toHaveBeenCalledWith(expect.objectContaining({ app: auth.app }), 'purchase', { value: 2000 });
  });
  it('analytics SDK failure does not break a purchase callback', () => {
    sdk.logEvent.mockImplementation(() => { throw Error('external SDK failure'); });
    expect(() => logAnalyticsEvent('purchase')).not.toThrow();
  });
  it('projects real service discriminators and excludes diamonds from wholesale', async () => {
    const all = await getServices('t1');
    expect(all.find(s => s.id === 'diamond')?.serviceType).toBe('diamond');
    sdk.documents.set('services/other', { ...subscription, tenantId: 't2' });
    expect((await getWholesaleServices('t1', db)).map(s => s.id)).toEqual(['svc']);
    expect(sdk.reads.at(-1)).toMatchObject({ db, filters: [{ field: 'tenantId', value: 't1' }] });
  });
  it('propagates wholesale SDK errors rather than fabricating empty stock', async () => {
    sdk.getDocs.mockRejectedValueOnce(Error('permission-denied'));
    await expect(getWholesaleServices('t1', db)).rejects.toThrow('permission-denied');
  });
  it('keeps tenant ownership on individual service lookup', async () => {
    expect((await getServiceById('diamond', 't1'))?.serviceType).toBe('diamond');
    expect(await getServiceById('diamond', 'other-tenant')).toBeNull();
  });
  it('sends purchases, bulk calls and recovery with the session current at each invocation', async () => {
    await sessions();
    await processPurchase({ serviceId: 'svc', tenantId: 't1' });
    sdk.emit(auth, user('reseller-B', { role: 'reseller', tenantId: 't1' }));
    await processBulkPurchase({ serviceId: 'svc', tenantId: 't1', quantity: 1 });
    sdk.emit(auth, user('client-A'));
    await getPurchaseCredentials('purchased');
    expect(requests.filter(r => r.name !== 'onUsuarioCreado').map(r => [r.name, r.headers.Authorization])).toEqual([
      ['processPurchase', 'Bearer token-client-A'], ['processBulkPurchase', 'Bearer token-reseller-B'], ['getPurchaseCredentials', 'Bearer token-client-A'],
    ]);
    expect(requests.filter(r => r.name === 'onUsuarioCreado')).toEqual([expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer token-client-A' }), data: { customer: true } })]);
  });
  it('public stock works without a session and never sends an admin token', async () => {
    sdk.emit(auth, user('admin-B', { role: 'admin' }));
    expect(await getAvailableServiceStock('svc', 't1')).toBe(3);
    expect(requests[0]).toMatchObject({ name: 'getStockAvailability', data: { serviceId: 'svc', tenantId: 't1' } });
    expect(requests[0].headers.Authorization).toBeUndefined();
  });
  it('rejects private credential recovery without a session before HTTP', async () => {
    await expect(getPurchaseCredentials('purchased')).rejects.toMatchObject({ code: 'functions/unauthenticated' });
    expect(requests).toHaveLength(0);
  });
  it('does not trust a store panel role over current signed client claims', async () => {
    sdk.emit(auth, user('client-A'));
    useAuthStore.setState({ role: 'admin', isAdmin: true, userTenantId: 't1' });
    await expect(customAdminCallable('getWompiConfig', { tenantId: 't1' })).rejects.toMatchObject({ code: 'functions/permission-denied' });
    expect(requests).toHaveLength(0);
  });
  it('surfaces token refresh failure as authentication, not anonymous HTTP', async () => {
    const client = user('client-A'); client.getIdToken.mockRejectedValueOnce(Error('expired'));
    sdk.emit(auth, client);
    await expect(getPurchaseCredentials('purchased')).rejects.toMatchObject({ code: 'functions/unauthenticated' });
    expect(requests).toHaveLength(0);
  });
  it('rejects an empty token before fetching', async () => {
    const client = user('client-A'); client.getIdToken.mockResolvedValueOnce(''); sdk.emit(auth, client);
    await expect(customCallable('processPurchase', {})).rejects.toMatchObject({ code: 'functions/unauthenticated' });
    expect(requests).toHaveLength(0);
  });
  it('rejects a token resolved after a client identity transition', async () => {
    const token = defer<string>(); const client = user('client-A'); client.getIdToken.mockReturnValueOnce(token.promise);
    sdk.emit(auth, client);
    const pending = getPurchaseCredentials('purchased');
    await waitFor(() => expect(client.getIdToken).toHaveBeenCalled());
    sdk.emit(auth, user('client-C')); token.resolve('token-client-A');
    await expect(pending).rejects.toMatchObject({ code: 'functions/unauthenticated' });
    expect(requests).toHaveLength(0);
  });
  it('does not return private data from a response after logout', async () => {
    const response = defer<unknown>(); sdk.emit(auth, user('client-A')); reply = () => response.promise;
    const pending = getPurchaseCredentials('purchased');
    await waitFor(() => expect(requests).toHaveLength(1));
    sdk.emit(auth, null); response.resolve({ credential: { email: 'assigned@example.invalid', password: 'synthetic' } });
    await expect(pending).rejects.toMatchObject({ code: 'functions/unauthenticated' });
  });
  it('admin processing uses the admin token and observes refreshed SDK tokens on each call', async () => {
    await sessions();
    const admin = user('admin-B', { role: 'admin', tenantId: 't1' });
    sdk.emit(auth, admin);
    await processDiamondOrder({ orderId: 'order', action: 'confirm' });
    admin.getIdToken.mockResolvedValueOnce('refreshed-admin-B');
    await processDiamondOrder({ orderId: 'order', action: 'reject', reason: 'Synthetic reason' });
    expect(requests.map(r => r.headers.Authorization)).toEqual(['Bearer token-admin-B', 'Bearer refreshed-admin-B']);
    expect(auth.currentUser?.uid).toBe('admin-B');
  });
  it('rejects a pending panel token after switching the unified session', async () => {
    const token = defer<{ token: string; claims: Record<string, string> }>(); const admin = user('admin-B'); admin.getIdTokenResult.mockReturnValueOnce(token.promise);
    sdk.emit(auth, admin);
    const pending = customAdminCallable('getWompiConfig', { tenantId: 't1' });
    await waitFor(() => expect(admin.getIdTokenResult).toHaveBeenCalled());
    sdk.emit(auth, user('admin-D')); token.resolve({ token: 'token-admin-B', claims: { role: 'admin' } });
    await expect(pending).rejects.toMatchObject({ code: 'functions/unauthenticated' });
    expect(requests).toHaveLength(0);
    expect(auth.currentUser?.uid).toBe('admin-D');
  });
  it.each([false, true])('rejects a private response body after switching session, including same UID (panel=%s)', async panel => {
    const body = defer<unknown>();
    sdk.emit(auth, user('admin-B', { role: 'admin' }));
    reply = () => new Response('{}');
    vi.mocked(fetch).mockImplementationOnce(async () => {
      requests.push({ name: 'private', headers: {}, data: {} });
      return { ok: true, json: () => body.promise } as Response;
    });
    const pending = (panel ? customAdminCallable : customCallable)('getWompiConfig');
    await waitFor(() => expect(requests).toHaveLength(1));
    sdk.emit(auth, user('admin-B', { role: 'admin' }));
    body.resolve({ result: { privateKey: 'synthetic-secret' } });
    await expect(pending).rejects.toMatchObject({ code: 'functions/unauthenticated' });
  });
  it('waits for the SDK persisted session before a private request', async () => {
    const ready = defer<void>();
    const original = auth.authStateReady;
    auth.authStateReady = () => ready.promise;
    try {
      const pending = getPurchaseCredentials('purchased');
      await Promise.resolve(); expect(requests).toHaveLength(0);
      sdk.emit(auth, user('persisted-client')); ready.resolve();
      await pending;
      expect(requests[0].headers.Authorization).toBe('Bearer token-persisted-client');
    } finally { auth.authStateReady = original; }
  });
  it('preserves server permission errors and permits a subsequent valid retry', async () => {
    sdk.emit(auth, user('client-A'));
    reply = () => new Response(JSON.stringify({ error: { code: 'permission-denied', message: 'Compra ajena' } }), { status: 403 });
    await expect(getPurchaseCredentials('purchased')).rejects.toMatchObject({ code: 'functions/permission-denied', message: 'Compra ajena' });
    reply = () => ({ credential: { email: 'assigned@example.invalid', password: 'synthetic' } });
    expect((await getPurchaseCredentials('purchased')).email).toBe('assigned@example.invalid');
  });
  it('clears customer data when switching to panel and clears the unified session on logout', async () => {
    await sessions();
    expect(useAuthStore.getState()).toMatchObject({ user: { uid: 'client-A' }, customer: { uid: 'client-A' }, role: 'client' });
    sdk.emit(auth, user('reseller-B', { role: 'reseller', tenantId: 't1' }));
    await waitFor(() => expect(useAuthStore.getState().role).toBe('reseller'));
    expect(useAuthStore.getState()).toMatchObject({ customer: null, userTenantId: 't1' });
    sdk.emit(auth, null);
    await waitFor(() => expect(useAuthStore.getState().role).toBeNull());
    expect(useAuthStore.getState().customer).toBeNull();
    expect(useAuthStore.getState().userTenantId).toBeNull();
    expect(auth.currentUser).toBeNull();
  });
  it('discards stale client role/customer resolution after switching identity', async () => {
    const old = defer<ReturnType<typeof snapshot>>();
    sdk.getDoc.mockImplementation(async ref => ref.path === 'users/client-A' ? old.promise : snapshot(ref.path, sdk.documents.get(ref.path)));
    sdk.documents.set('customers/client-C', { ...customer, uid: 'client-C' });
    sdk.emit(auth, user('client-A')); stop = await useAuthStore.getState().initialize();
    await waitFor(() => expect(sdk.getDoc).toHaveBeenCalledWith(expect.objectContaining({ path: 'users/client-A' })));
    sdk.emit(auth, user('client-C'));
    await waitFor(() => expect(useAuthStore.getState().customer?.uid).toBe('client-C'));
    old.resolve(snapshot('users/client-A', undefined));
    await settle();
    expect(useAuthStore.getState().customer?.uid).toBe('client-C');
  });
  it('unsubscribes auth/realtime listeners and ignores pending callbacks', async () => {
    const old = defer<ReturnType<typeof snapshot>>(); sdk.getDoc.mockReturnValueOnce(old.promise);
    sdk.emit(auth, user('client-A')); stop = await useAuthStore.getState().initialize(); stop?.(); stop = undefined;
    old.resolve(snapshot('users/client-A', { role: 'admin', tenantId: 'old' }));
    await settle();
    expect([...sdk.listeners.values()].every(set => set.size === 0)).toBe(true);
    expect(sdk.snapshots.size).toBe(0);
    expect(useAuthStore.getState().role).toBeNull();
  });
  it('discards a pending customer document after switching to a different tenant panel session', async () => {
    const old = defer<ReturnType<typeof snapshot>>();
    sdk.getDoc.mockImplementation(async ref => ref.path === 'customers/client-A' ? old.promise : snapshot(ref.path, sdk.documents.get(ref.path)));
    sdk.emit(auth, user('client-A')); stop = await useAuthStore.getState().initialize();
    await waitFor(() => expect(useAuthStore.getState().role).toBe('client'));
    sdk.emit(auth, user('admin-C', { role: 'admin', tenantId: 't2' }));
    await waitFor(() => expect(useAuthStore.getState().userTenantId).toBe('t2'));
    old.resolve(snapshot('customers/client-A', customer));
    await settle();
    expect(useAuthStore.getState()).toMatchObject({ user: { uid: 'admin-C' }, role: 'admin', userTenantId: 't2', customer: null });
    expect(sdk.snapshots.size).toBe(0);
  });
  it('detaches realtime on logout and ignores an already queued customer callback', async () => {
    await sessions();
    const listener = [...sdk.snapshots][0];
    expect(listener.ref.path).toBe('customers/client-A');
    sdk.emit(auth, null);
    listener.callback(snapshot('customers/client-A', customer));
    await settle();
    expect(sdk.snapshots.size).toBe(0);
    expect(useAuthStore.getState().customer).toBeNull();
  });
  it('discards customer refresh data after switching identity', async () => {
    await sessions();
    const remote = defer<ReturnType<typeof snapshot>>(); sdk.getDoc.mockReturnValueOnce(remote.promise);
    const pending = useAuthStore.getState().refreshCustomer();
    sdk.documents.set('customers/client-C', { ...customer, uid: 'client-C' });
    sdk.emit(auth, user('client-C'));
    await waitFor(() => expect(useAuthStore.getState().customer?.uid).toBe('client-C'));
    remote.resolve(snapshot('customers/client-A', { ...customer, balance: 99999 })); await pending;
    expect(useAuthStore.getState().customer).toMatchObject({ uid: 'client-C', balance: 10000 });
  });
  it('patches absolute balance idempotently without another credit/debit write', async () => {
    await sessions();
    useAuthStore.getState().patchBalance(8000);
    const patched = useAuthStore.getState().customer;
    useAuthStore.getState().patchBalance(8000); useAuthStore.getState().patchBalance(NaN);
    expect(useAuthStore.getState().customer).toBe(patched);
    expect(patched?.balance).toBe(8000); expect(sdk.writes).toHaveLength(0);
  });
  it('does not overwrite a purchase balance with a refresh started before the callback', async () => {
    await sessions();
    const remote = defer<ReturnType<typeof snapshot>>(); sdk.getDoc.mockReturnValueOnce(remote.promise);
    const refreshing = useAuthStore.getState().refreshCustomer();
    useAuthStore.getState().patchBalance(8000);
    remote.resolve(snapshot('customers/client-A', { ...customer, balance: 12000 })); await refreshing;
    expect(useAuthStore.getState().customer?.balance).toBe(8000);
    await useAuthStore.getState().refreshCustomer();
    expect(useAuthStore.getState().customer?.balance).toBe(10000);
  });
  it('renders the real catalog and buys through the panel HTTP session', async () => {
    await sessions(true);
    reply = name => name === 'getStockAvailability' ? { available: 3 } : { success: true, newBalance: 8500, purchaseId: 'bulk', serviceName: subscription.name, quantity: 1, credentials: [{ email: 'assigned@example.invalid', password: 'synthetic' }] };
    mount(<Catalogo />);
    fireEvent.change(await screen.findByPlaceholderText('Buscar servicio por nombre, categoría...'), { target: { value: 'Synthetic subscription' } });
    expect(await screen.findByText('Stock: 3')).toBeInTheDocument();
    expect(screen.queryByText('Synthetic diamond')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '$1,500' }));
    fireEvent.change(await screen.findByPlaceholderText('Ej: María García'), { target: { value: 'Synthetic buyer' } });
    fireEvent.click(screen.getByRole('button', { name: 'Comprar' }));
    expect(await screen.findByText('Compra Exitosa')).toBeInTheDocument();
    expect(requests.find(r => r.name === 'processBulkPurchase')?.headers.Authorization).toBe('Bearer token-reseller-B');
    expect(sdk.reads.find(r => r.path === 'resellers/reseller-B')?.db).toBe(db);
  });
  it('catalog unknown availability is an error and can recover on a new visit', async () => {
    await sessions(true); reply = () => new Response('{}', { status: 503 });
    const view = mount(<Catalogo />);
    expect(await screen.findByText('Error al cargar el catálogo')).toBeInTheDocument();
    expect(screen.queryByText('Stock: 0')).not.toBeInTheDocument(); view.unmount();
    reply = () => ({ available: 2 }); mount(<Catalogo />);
    fireEvent.change(await screen.findByPlaceholderText('Buscar servicio por nombre, categoría...'), { target: { value: 'Synthetic subscription' } });
    expect(await screen.findByText('Stock: 2')).toBeInTheDocument();
  });
  it('Product disables purchase when the real HTTP stock request fails', async () => {
    await sessions(); reply = () => new Response('{}', { status: 503 }); product();
    expect(await screen.findByRole('status')).toHaveTextContent('No se pudo verificar la disponibilidad');
    expect(screen.getByRole('button', { name: /comprar con saldo/i })).toBeDisabled();
    expect(screen.queryByText('Disponible por encargo')).not.toBeInTheDocument();
  });
  it('Product purchase callback sets the server balance once and renders real credentials', async () => {
    await sessions();
    reply = name => name === 'getStockAvailability' ? { available: 2 } : { success: true, newBalance: 8000, purchaseId: 'purchased', account: { serviceName: subscription.name, credential: { email: 'assigned@example.invalid', password: 'synthetic' } } };
    product();
    fireEvent.click(await screen.findByRole('button', { name: /comprar con saldo/i }));
    fireEvent.click(await screen.findByRole('button', { name: /confirmar compra/i }));
    expect(await screen.findByText('assigned@example.invalid')).toBeInTheDocument();
    expect(useAuthStore.getState().customer?.balance).toBe(8000);
    expect(requests.find(r => r.name === 'processPurchase')?.headers.Authorization).toBe('Bearer token-client-A');
    expect(sdk.writes).toHaveLength(0);
  });
  it('refreshing PurchaseResult recovers only the purchased credential through real HTTP', async () => {
    await sessions(); sdk.documents.set('purchases/purchased', { accountId: 'assigned', serviceId: 'svc', serviceName: subscription.name });
    purchase();
    expect(await screen.findByText('assigned@example.invalid')).toBeInTheDocument();
    expect(requests).toEqual([expect.objectContaining({ name: 'getPurchaseCredentials', data: { purchaseId: 'purchased' }, headers: expect.objectContaining({ Authorization: 'Bearer token-client-A' }) })]);
    expect(sdk.reads.some(r => r.path.includes('/accounts'))).toBe(false);
  });
  it('failed credential recovery shows the real error state and recovers on revisit', async () => {
    await sessions(); sdk.documents.set('purchases/purchased', { accountId: 'assigned', serviceId: 'svc' });
    reply = () => new Response('{}', { status: 403 }); const view = purchase();
    expect(await screen.findByText('No se encontraron datos de la compra.')).toBeInTheDocument();
    expect(screen.queryByText('assigned@example.invalid')).not.toBeInTheDocument(); view.unmount();
    reply = () => ({ credential: { email: 'assigned@example.invalid', password: 'synthetic' } }); purchase();
    expect(await screen.findByText('assigned@example.invalid')).toBeInTheDocument();
  });
});
