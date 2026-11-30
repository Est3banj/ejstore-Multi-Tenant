import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { sdk } from '../../tests/security-frontend/sdk-boundary';
import { auth } from '../services/firebase';
import type { User } from 'firebase/auth';
import { useAuthStore } from '../store/authStore';
import { useTenantStore } from '../store/tenantStore';
import BatchImportModal from '../components/admin/BatchImportModal';
import Clientes from '../pages/admin/Clientes';
import AdminResellers from '../pages/admin/AdminResellers';
import Recharges from '../pages/admin/Recharges';
import { executeServerSpin, notifyPrizeWon } from '../hooks/useRoulette';
import { createReseller, loadResellerBalance, updateTicketCredentials,
  getEmailConfig, checkEmailStatus, saveEmailConfig, testEmailConnection } from '../services/marketplace';

vi.unmock('../services/firebase');
vi.unmock('../services/auth');
vi.unmock('../utils/tenantUrl');
vi.unmock('../components/RechargeModal');

let requests: Array<{ name: string; headers: Record<string, string>; data: Record<string, unknown> }>;
const admin = { uid: 'admin-B', email: 'admin@example.invalid', getIdToken: vi.fn(async () => 'token-admin-B'),
  getIdTokenResult: vi.fn(async () => ({ token: 'token-admin-B', claims: { role: 'admin', tenantId: 'b' } })) };
const customer = { uid: 'client-A', getIdToken: vi.fn(async () => 'token-client-A'),
  getIdTokenResult: vi.fn(async () => ({ token: 'token-client-A', claims: { role: 'client' } })) };
const snap = (id: string, data: Record<string, unknown>) => ({ id, exists: () => true, data: () => data });
beforeEach(() => {
  sdk.emit(auth, admin);
  useAuthStore.setState({ user: admin as unknown as User, role: 'admin', userTenantId: 'b', initialized: true, loading: false });
  useTenantStore.setState({ tenant: { id: 'b', name: 'Synthetic tenant', isActive: true } as NonNullable<ReturnType<typeof useTenantStore.getState>['tenant']>, loading: false });
  sdk.writes.length = 0; sdk.reads.length = 0;
  sdk.getDoc.mockReset().mockResolvedValue({ exists: () => false });
  sdk.getDocs.mockReset().mockImplementation(async ref => {
    sdk.reads.push(ref);
    return { docs: ref.path === 'customers' ? [snap('target', { firstName: 'Synthetic', balance: 10, tenantId: 'b' })]
      : ref.path === 'recharges' ? [snap('qr', { customerName: 'QR fixture', userId: 'target', amount: 1000, tenantId: 'b', status: 'pending' }),
        snap('wompi_fixture', { customerName: 'Provider fixture', userId: 'target', provider: 'wompi', amount: 1000, tenantId: 'b', status: 'pending' })]
        : ref.path === 'resellers' ? [snap('reseller-target', { name: 'Synthetic reseller', email: 'synthetic@example.invalid', balance: 10, tenantId: 'b' })] : [] };
  });
  requests = [];
  sessionStorage.clear();
  vi.stubGlobal('alert', vi.fn());
  vi.stubGlobal('fetch', vi.fn(async (url, options) => {
    const name = String(url).split('/').at(-1)!;
    requests.push({ name, headers: options.headers, data: JSON.parse(options.body).data });
    return new Response(JSON.stringify({ result: { success: true, accountsCreated: 1, profilesCreated: 1, failed: [],
      prize: { id: 'fixture', name: 'Fixture', type: 'credit' }, newBalance: 10, spinType: 'paid', transactionId: 'spin-fixture' } }), { status: 200 });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
function mount(node: React.ReactNode) {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>);
}

it('batch import uses the actual panel HTTP adapter with the current signed admin token', async () => {
  mount(<BatchImportModal isOpen onClose={() => {}} serviceId="s" tenantId="b" />);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'fixture@example.invalid:FICTIONAL' } });
  fireEvent.click(screen.getByRole('button', { name: 'Parsear' }));
  fireEvent.click(screen.getByRole('button', { name: /Importar 1 cuentas/ }));
  await waitFor(() => expect(requests).toHaveLength(1));
  expect(requests[0]).toMatchObject({ name: 'createAccountWithProfiles', headers: { Authorization: 'Bearer token-admin-B' }, data: { tenantId: 'b', serviceId: 's' } });
  expect(sdk.writes).toHaveLength(0);
});

it('customer balance action uses the current signed admin session', async () => {
  mount(<Clientes />);
  fireEvent.click((await screen.findAllByRole('button', { name: 'Cargar Saldo' }))[0]);
  fireEvent.change(screen.getByPlaceholderText('Ej: 10000'), { target: { value: '1000' } });
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar Recarga' }));
  await waitFor(() => expect(requests).toHaveLength(1));
  expect(requests[0]).toMatchObject({ name: 'loadCustomerBalance', headers: { Authorization: 'Bearer token-admin-B' }, data: { customerId: 'target', amount: 1000 } });
  expect(requests[0].data.requestId).toMatch(/^[a-zA-Z0-9_-]{16,128}$/);
  expect(sdk.writes).toHaveLength(0);
});

it('ambiguous load failure reuses persisted requestId on retry and remount, success clears it', async () => {
  const transport = vi.mocked(fetch);
  transport.mockImplementationOnce(async (_url, options) => {
    requests.push({ name: 'loadCustomerBalance', headers: options!.headers, data: JSON.parse(options!.body as string).data });
    throw new Error('response lost after commit');
  });
  const openAndSubmit = async () => {
    fireEvent.click((await screen.findAllByRole('button', { name: 'Cargar Saldo' }))[0]);
    fireEvent.change(screen.getByPlaceholderText('Ej: 10000'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar Recarga' }));
  };
  const view = mount(<Clientes />);
  await openAndSubmit();
  await waitFor(() => expect(vi.mocked(alert)).toHaveBeenCalled());
  const original = requests[0].data.requestId;
  view.unmount();
  mount(<Clientes />);
  await openAndSubmit();
  await waitFor(() => expect(requests).toHaveLength(2));
  expect(requests[1].data.requestId).toBe(original);
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Confirmar Recarga' })).toBeNull());
  await openAndSubmit();
  await waitFor(() => expect(requests).toHaveLength(3));
  expect(requests[2].data.requestId).not.toBe(original);
  expect(sdk.writes).toHaveLength(0);
});

it('QR actions stay on panel HTTP while Wompi exposes no manual approval', async () => {
  mount(<Recharges />);
  await screen.findByText('Provider fixture');
  expect(screen.getAllByTitle('Aprobar')).toHaveLength(1);
  expect(screen.getAllByTitle('Re-verificar pago')).toHaveLength(1);
  fireEvent.click(screen.getByTitle('Aprobar'));
  await waitFor(() => expect(requests).toHaveLength(1));
  expect(requests[0]).toMatchObject({ name: 'processRecharge', headers: { Authorization: 'Bearer token-admin-B' }, data: { rechargeId: 'qr', action: 'approve' } });
  await waitFor(() => expect(screen.getByTitle('Re-verificar pago')).toBeEnabled());
  fireEvent.click(screen.getByTitle('Re-verificar pago'));
  await waitFor(() => expect(requests).toHaveLength(2));
  expect(requests[1]).toMatchObject({ name: 'checkRechargePayment', headers: { Authorization: 'Bearer token-admin-B' }, data: { rechargeId: 'qr' } });
  expect(sdk.writes).toHaveLength(0);
});

it('reseller load keeps the request across ambiguous response/remount and uses server balance, success starts a new intent', async () => {
  vi.mocked(fetch).mockImplementationOnce(async (_url, options) => {
    requests.push({ name: 'loadResellerBalance', headers: options!.headers, data: JSON.parse(options!.body as string).data });
    throw new Error('response lost after commit');
  });
  const openAndSubmit = async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Cargar Saldo' }));
    fireEvent.change(screen.getByPlaceholderText('1,000'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cargar $1,000' }));
  };
  const view = mount(<AdminResellers />); await openAndSubmit();
  await screen.findByText('No se pudo conectar con el servidor. Intentá de nuevo.');
  const original = requests[0].data.requestId;
  expect(original).toMatch(/^[a-zA-Z0-9_-]{16,128}$/);
  expect(requests[0]).toMatchObject({ name: 'loadResellerBalance', headers: { Authorization: 'Bearer token-admin-B' }, data: { resellerId: 'reseller-target', amount: 1000, tenantId: 'b' } });
  view.unmount(); mount(<AdminResellers />); await openAndSubmit();
  await screen.findByText(/Saldo cargado correctamente. Nuevo saldo: \$10/);
  expect(requests[1].data.requestId).toBe(original);
  expect(sessionStorage.length).toBe(0);
  await openAndSubmit();
  await waitFor(() => expect(requests).toHaveLength(3));
  expect(requests[2].data.requestId).not.toBe(original);
  expect(sdk.writes).toHaveLength(0);
});

it('reseller load excludes overlapping submits and storage cleanup failure cannot relabel confirmed credit', async () => {
  let resolve!: (response: Response) => void;
  vi.mocked(fetch).mockImplementationOnce(async (_url, options) => {
    requests.push({ name: 'loadResellerBalance', headers: options!.headers, data: JSON.parse(options!.body as string).data });
    return new Promise<Response>(done => { resolve = done; });
  });
  mount(<AdminResellers />);
  fireEvent.click(await screen.findByRole('button', { name: 'Cargar Saldo' }));
  fireEvent.change(screen.getByPlaceholderText('1,000'), { target: { value: '1000' } });
  const submit = screen.getByRole('button', { name: 'Cargar $1,000' });
  fireEvent.click(submit); fireEvent.click(submit);
  await waitFor(() => expect(requests).toHaveLength(1));
  const remove = vi.spyOn(Storage.prototype, 'removeItem').mockImplementationOnce(() => { throw new Error('storage unavailable'); });
  try {
    resolve(new Response(JSON.stringify({ result: { success: true, newBalance: 9876, transactionId: 'confirmed' } }), { status: 200 }));
    await screen.findByText(/Saldo cargado correctamente. Nuevo saldo: \$9[,.]876/);
    expect(screen.queryByText('storage unavailable')).toBeNull();
    expect(requests).toHaveLength(1); expect(sdk.writes).toHaveLength(0);
  } finally { remove.mockRestore(); }
});

it.each(['999', '1000.5', '9007199254740992'])('reseller UI rejects unsafe/nonwhole amount %s before HTTP', async amount => {
  mount(<AdminResellers />);
  fireEvent.click(await screen.findByRole('button', { name: 'Cargar Saldo' }));
  fireEvent.change(screen.getByPlaceholderText('1,000'), { target: { value: amount } });
  fireEvent.click(screen.getByRole('button', { name: /^Cargar \$/ }));
  await screen.findByText(/Monto inválido/); expect(requests).toHaveLength(0); expect(sdk.writes).toHaveLength(0);
});

it.each([
  { label: 'expired', session: null, message: 'Debe iniciar sesión' },
  { label: 'client-only', session: customer, message: 'Esta operación requiere una sesión de panel' },
])('$label current session cannot send batch writes despite the stale admin store', async ({ session, message }) => {
  sdk.emit(auth, session);
  mount(<BatchImportModal isOpen onClose={() => {}} serviceId="s" tenantId="b" />);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'fixture@example.invalid:FICTIONAL' } });
  fireEvent.click(screen.getByRole('button', { name: 'Parsear' }));
  fireEvent.click(screen.getByRole('button', { name: /Importar 1 cuentas/ }));
  await screen.findByText(message);
  expect(requests).toHaveLength(0);
});

it('roulette adapters use only the customer session through the existing HTTP routes', async () => {
  sdk.emit(auth, customer);
  useAuthStore.setState({ user: customer as unknown as User, role: 'client', userTenantId: null });
  await executeServerSpin('b');
  expect(await notifyPrizeWon('spin-fixture')).toBe(true);
  expect(requests.map(r => [r.name, r.headers.Authorization, r.data])).toEqual([
    ['processSpin', 'Bearer token-client-A', { tenantId: 'b' }],
    ['notifyPrizeWon', 'Bearer token-client-A', { transactionId: 'spin-fixture' }],
  ]);
  expect(sdk.writes).toHaveLength(0);
});

it('legacy admin helpers already own panel transport and accept business data without a Functions argument', async () => {
  await createReseller({ email: 'fixture@example.invalid', password: 'FICTIONAL1', name: 'Fixture', phone: 'synthetic' });
  await loadResellerBalance({ resellerId: 'target', amount: 1000, requestId: 'adapter-reseller-request' });
  await updateTicketCredentials({ ticketId: 'ticket' });
  await getEmailConfig('b', 'imap');
  await checkEmailStatus('b', 'imap');
  await saveEmailConfig({ tenantId: 'b', email: 'fixture@example.invalid', password: 'FICTIONAL1', host: 'mail.example.invalid', port: 993, docId: 'imap' });
  await testEmailConnection({ email: 'fixture@example.invalid', password: 'FICTIONAL1', host: 'mail.example.invalid', port: 993 });
  expect(requests.map(r => r.name)).toEqual(['createReseller', 'loadResellerBalance', 'updateTicketCredentials', 'getEmailConfig', 'checkEmailStatus', 'saveEmailConfig', 'testEmailConnection']);
  expect(requests.every(r => r.headers.Authorization === 'Bearer token-admin-B')).toBe(true);
  expect(sdk.writes).toHaveLength(0);
});
