import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RechargeModal } from '../components/RechargeModal';
import { customCallable } from '../services/apiClient';

// Replace only identity/context and the HTTP boundary. The adapter, modal and
// Wompi child are real: a callable mock would hide envelope regressions.
const fixture = vi.hoisted(() => ({
  user: { uid: 'synthetic-owner', getIdToken: vi.fn(async () => 'synthetic-only'),
    getIdTokenResult: vi.fn(async () => ({ token: 'synthetic-only', claims: {} })) },
}));
vi.unmock('../components/RechargeModal');
vi.unmock('../services/apiClient');
vi.mock('../services/firebase', () => ({
  auth: { currentUser: fixture.user, authStateReady: async () => {} }, logAnalyticsEvent: vi.fn(),
}));
vi.mock('../store/authStore', () => ({ useAuthStore: () => ({
  user: fixture.user, role: 'client', customer: { phone: '3000000000', balance: 1200, membershipPending: false },
}) }));
vi.mock('../store', () => ({ useTenantStore: (select: (state: unknown) => unknown) => select({ tenant: { id: 'ej' } }) }));
vi.mock('../context/AppContext', () => ({ useApp: () => ({ settings: {} }) }));
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }));

const network = vi.fn();
let enabled = true;
beforeEach(() => {
  enabled = true;
  vi.clearAllMocks();
  vi.stubEnv('VITE_API_URL', '');
  vi.stubGlobal('fetch', network);
  network.mockImplementation(async (url: string) => {
    if (url === '/api/getWompiAvailability') return new Response(JSON.stringify({ result: { enabled, environment: 'prod' } }));
    if (url === '/api/getRechargeHistory') return new Response(JSON.stringify({ result: { recharges: [] } }));
    throw new Error(`Unexpected HTTP request: ${url}`);
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('Wompi availability through real HTTP adapter', () => {
  it('unwraps the exact browser response once', async () => {
    await expect(customCallable('getWompiAvailability', { tenantId: 'ej' })).resolves.toEqual({ data: { enabled: true, environment: 'prod' } });
    expect(fixture.user.getIdTokenResult).not.toHaveBeenCalled();
  });

  it('shows the method card from enabled:true even while the payment child is hidden', async () => {
    render(<RechargeModal onClose={() => {}} />);
    const wompi = await screen.findByRole('radio', { name: 'Wompi' });
    expect(wompi.closest('label')).toBeVisible();
    expect(screen.getByRole('radio', { name: /QR \/ BRE-B/ })).toBeChecked();
    fireEvent.click(wompi);
    expect(screen.getByRole('button', { name: 'Ver total' })).toBeVisible();
    fireEvent.change(screen.getByLabelText('2. Seleccioná el monto'), { target: { value: '10000' } });
    expect(screen.getByRole('radio', { name: 'Wompi' })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Ver total' })).toBeVisible();
    fireEvent.focus(window);
    fireEvent(document, new Event('visibilitychange'));
    expect(screen.queryByText('Prueba', { exact: true })).toBeNull();
    expect(fixture.user.getIdTokenResult).not.toHaveBeenCalled();
    expect(network.mock.calls.map(([url]) => url).sort()).toEqual(['/api/getRechargeHistory', '/api/getWompiAvailability']);
    expect(JSON.parse(network.mock.calls.find(([url]) => url === '/api/getWompiAvailability')![1].body)).toEqual({ data: { tenantId: 'ej' } });
  });

  it('recovers a stale disabled result on focus using the same HTTP envelope', async () => {
    enabled = false;
    render(<RechargeModal onClose={() => {}} />);
    await screen.findByRole('radio', { name: /QR \/ BRE-B/ });
    await waitFor(() => expect(screen.queryByText('Consultando otros métodos de pago…')).toBeNull());
    expect(screen.queryByRole('radio', { name: 'Wompi' })).toBeNull();
    enabled = true;
    await act(async () => { fireEvent.focus(window); });
    expect((await screen.findByRole('radio', { name: 'Wompi' })).closest('label')).toBeVisible();
    expect(network.mock.calls.filter(([url]) => url === '/api/getWompiAvailability')).toHaveLength(2);
  });
});
