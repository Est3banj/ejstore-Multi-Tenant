import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { sdk } from '../../tests/security-frontend/sdk-boundary';
import { auth } from '../services/firebase';
import { useAuthStore } from '../store/authStore';
import { useTenantStore } from '../store/tenantStore';
import { isCapabilityUrl } from '../services/analyticsPrivacy';
import PublicAccountEntry from '../components/PublicAccountEntry';
import App from '../App';
import type { User } from 'firebase/auth';
import type { CustomerUser } from '../services/auth';

// These tests run with external SDK/network boundaries, not src export mocks.
vi.unmock('../services/firebase');
vi.unmock('../services/auth');
vi.unmock('../utils/tenantUrl');
vi.unmock('../components/RechargeModal');

const token = 'a'.repeat(64);
let fetcher: ReturnType<typeof vi.fn>;
const response = () => new Response(JSON.stringify({ result: {
  success: true,
  account: { serviceName: 'Assigned service B', status: 'active', createdAt: null,
    expiresAt: '2099-01-01T00:00:00Z', credential: { email: 'assigned@example.invalid', password: 'OWN-FIXTURE', profileName: 'Own profile', profilePin: 'OWN-PIN', smtp: 'NEVER-SHOW' } },
  lastEmail: { code: 'FAKE-OLD-CODE', bodyText: 'FAKE-OLD-EMAIL', from: 'FAKE-OLD-SENDER' },
} }), { status: 200 });

beforeEach(() => {
  sdk.emit(auth, null);
  sdk.reads.length = 0; sdk.writes.length = 0; sdk.logEvent.mockClear();
  sdk.getDoc.mockReset().mockImplementation(async ref => { sdk.reads.push(ref); return { exists: () => false }; });
  sdk.getDocs.mockReset().mockImplementation(async ref => { sdk.reads.push(ref); return { docs: [] }; });
  useAuthStore.setState({ user: null, customer: null, initialized: false, loading: true, role: null, userTenantId: null });
  useTenantStore.setState({ tenant: null, loading: true, error: null });
  fetcher = vi.fn(async () => response());
  vi.stubGlobal('fetch', fetcher);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.history.replaceState({}, '', '/'); });

function app(path: string) {
  window.history.replaceState({}, '', path);
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><App /></QueryClientProvider>);
}

it.each([`/r/${token}`, `/cuenta/${token}`, `/?token=${token}`])('actual App opens %s without auth, tenant bootstrap or private reads', async path => {
  app(path);
  expect(await screen.findByLabelText('Token')).toHaveValue(token);
  fireEvent.click(screen.getByRole('button', { name: /^Consultar$/i }));
  await screen.findByText('OWN-FIXTURE');
  expect(screen.getByText('OWN-PIN')).toBeInTheDocument();
  expect(screen.getByText('Consulta de códigos por correo no disponible.')).toBeInTheDocument();
  for (const hidden of ['NEVER-SHOW', 'FAKE-OLD-CODE', 'FAKE-OLD-EMAIL', 'FAKE-OLD-SENDER']) expect(screen.queryByText(hidden)).toBeNull();
  const [url, options] = fetcher.mock.calls[0] as [string, { body: string; headers: Record<string, string> }];
  expect(url).toMatch(/\/api\/getPublicAccount$/);
  expect(JSON.parse(options.body)).toEqual({ data: { token } });
  expect(options.headers.Authorization).toBeUndefined();
  expect(sdk.reads).toEqual([]); expect(sdk.writes).toEqual([]);
  expect(useAuthStore.getState().initialized).toBe(false);
  expect(sdk.logEvent).not.toHaveBeenCalled();
  expect(document.querySelector('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer');
});

it('another signed tenant session and wrong URL hints neither authorize nor change the capability scope', async () => {
  const user = { uid: 'client-A', getIdToken: vi.fn(async () => { throw new Error('expired identity must not block public capability'); }) };
  sdk.emit(auth, user);
  const customer = { balance: 4321 };
  const tenant = { id: 'tenant-A', name: 'Tenant A' };
  useAuthStore.setState({ user: user as unknown as User, customer: customer as CustomerUser, userTenantId: 'tenant-A' });
  useTenantStore.setState({ tenant, loading: true });
  app(`/r/${token}?v=wrong-merchant&tenant=another`);
  fireEvent.click(await screen.findByRole('button', { name: /^Consultar$/i }));
  await screen.findByText('Assigned service B');
  expect(user.getIdToken).not.toHaveBeenCalled();
  expect(auth.currentUser).toBe(user);
  expect(useAuthStore.getState().customer).toBe(customer);
  expect(useAuthStore.getState().userTenantId).toBe('tenant-A');
  expect(useTenantStore.getState().tenant).toBe(tenant);
  expect(JSON.parse((fetcher.mock.calls[0] as [string, { body: string }])[1].body)).toEqual({ data: { token } });
  expect(sdk.reads).toEqual([]);
});

it.each(['short', token])('generic invalid/expired result for %s contains no account data or bootstrap fallback', async value => {
  fetcher.mockImplementation(async () => new Response(JSON.stringify({ error: { code: 'not-found', message: 'Link no disponible' } }), { status: 404 }));
  app(`/r/${value}?v=wrong-merchant`);
  fireEvent.click(await screen.findByRole('button', { name: /^Consultar$/i }));
  await screen.findByText('Link no disponible');
  expect(screen.queryByText('OWN-FIXTURE')).toBeNull();
  expect(sdk.reads).toEqual([]); expect(sdk.writes).toEqual([]);
});

it('changing the capability discards an in-flight response from the previous token', async () => {
  let finish!: (value: Response) => void;
  fetcher.mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve; }));
  app(`/r/${token}`);
  fireEvent.click(await screen.findByRole('button', { name: /^Consultar$/i }));
  await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
  const next = 'b'.repeat(64);
  await act(async () => { window.history.pushState({}, '', `/r/${next}`); window.dispatchEvent(new PopStateEvent('popstate')); });
  await waitFor(() => expect(screen.getByLabelText('Token')).toHaveValue(next));
  await act(async () => finish(response()));
  expect(screen.queryByText('OWN-FIXTURE')).toBeNull();
});

it.each(['/r/mis-clientes', '/r/dashboard', '/admin/clientes?token=not-a-public-entry', '/mis-servicios', '/login'])('keeps the private/ordinary route %s outside the capability entry', path => {
  render(<MemoryRouter initialEntries={[path]}><PublicAccountEntry><div>Existing private router</div></PublicAccountEntry></MemoryRouter>);
  expect(screen.getByText('Existing private router')).toBeInTheDocument();
  expect(screen.queryByLabelText('Token')).toBeNull();
});

it('real App still protects the admin route without tenant/auth despite a token query', async () => {
  useTenantStore.setState({ loading: false });
  app(`/admin/clientes?token=${token}`);
  await waitFor(() => expect(window.location.pathname).toBe('/login'));
  expect(screen.queryByLabelText('Token')).toBeNull();
  expect(fetcher.mock.calls.some(([url]) => String(url).includes('getPublicAccount'))).toBe(false);
});

it.each([`/cuenta/${token}`, `/%63uenta/${token}`, `/#/cuenta/${token}`])('analytics capability classification includes legacy path %s', path => {
  expect(isCapabilityUrl(path)).toBe(true);
});
