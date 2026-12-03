import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { RechargeModal } from '../components/RechargeModal';
import HistorialRecargas from '../pages/recargas/HistorialRecargas';
import { useAuthStore } from '../store/authStore';
import * as marketplace from '../services/marketplace';
import { customCallable } from '../services/apiClient';

const { navigateMock } = vi.hoisted(() => ({ navigateMock: vi.fn() }));

vi.mock('../services/auth', () => ({
  onAuthChange: vi.fn(),
  checkUserRole: vi.fn(),
  getCustomerData: vi.fn(),
  ensureUserRecord: vi.fn(),
  logout: vi.fn(),
}));

vi.mock('../context/AppContext', () => ({
  useApp: () => ({
    settings: {
      primaryColor: '#E50914',
      whatsappNumber: '3100000000',
      brebKey: '0035443571',
      brebBankName: 'TEST',
    },
  }),
}));

vi.mock('react-router-dom', () => ({
  useNavigate: () => navigateMock,
}));

vi.mock('../services/apiClient', () => ({
  customCallable: vi.fn(),
}));

vi.mock('../services/marketplace', () => ({
  getRechargeHistory: vi.fn(),
  checkRechargePayment: vi.fn(),
}));

vi.mock('../store', () => ({
  useTenantStore: (selector: (state: unknown) => unknown) =>
    selector({ tenant: { id: 'tenant-test' }, userTenantId: null }),
}));
vi.mock('../store/tenantStore', () => ({
  useTenantStore: (selector: (state: unknown) => unknown) => selector({ tenant: { id: 'tenant-test' } }),
}));

const mockedCallable = vi.mocked(customCallable);

const passwordUser = {
  uid: 'u1',
  email: 'clara@test.com',
  providerData: [{ providerId: 'password' }],
} as never;

const allowedState = () => {
  useAuthStore.setState({
    user: passwordUser,
    initialized: true,
    loading: false,
    role: 'client',
    customer: {
      uid: 'u1',
      email: 'clara@test.com',
      firstName: 'Clara',
      lastName: 'López',
      phone: '+573001112233',
      balance: 5000,
      createdAt: new Date(),
    },
    requiresProfileCompletion: false,
    manualProfileCompletionOpen: false,
  });
};

const pendingRecharge = {
  id: 'r-pending-1',
  userId: 'u1',
  customerName: 'Clara',
  amount: 25000,
  status: 'pending',
  tenantId: 'tenant-test',
  createdAt: new Date().toISOString(),
  processedAt: null,
};

const historyWith = (recharges: unknown[]) => {
  mockedCallable.mockImplementation(async (name: string) => {
    if (name === 'getRechargeHistory') {
      return { data: { success: true, recharges } } as never;
    }
    return { data: {} } as never;
  });
};

const reachTransferStep = () => {
  fireEvent.change(screen.getByPlaceholderText('10,000'), { target: { value: '25000' } });
  fireEvent.click(screen.getByRole('button', { name: /Transferencia BRE-B/ }));
  fireEvent.change(screen.getByPlaceholderText('Ej: Juan Perez'), { target: { value: 'Juan Perez' } });
};

const setVisibility = (state: DocumentVisibilityState) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  document.dispatchEvent(new Event('visibilitychange'));
};

beforeEach(() => {
  vi.clearAllMocks();
  allowedState();
  historyWith([]);
});

afterEach(() => {
  vi.useRealTimers();
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
});

describe('RechargeModal — pending visibility on open (L3)', () => {
  it('shows the pending view (form unreachable) when the user already has a pending recharge', async () => {
    historyWith([pendingRecharge]);
    render(<RechargeModal onClose={vi.fn()} />);

    const view = await screen.findByTestId('recharge-pending-view');
    expect(view).toHaveTextContent('Recarga en proceso');
    expect(view).toHaveTextContent('$25,000 COP');
    expect(screen.queryByPlaceholderText('10,000')).toBeNull();
    expect(screen.queryByRole('button', { name: /Transferencia BRE-B/ })).toBeNull();
  });

  it('does not block on another user pending in the shared history', async () => {
    historyWith([{ ...pendingRecharge, userId: 'someone-else' }]);
    render(<RechargeModal onClose={vi.fn()} />);

    await waitFor(() => expect(screen.getByPlaceholderText('10,000')).toBeInTheDocument());
    expect(screen.queryByTestId('recharge-pending-view')).toBeNull();
  });

  it('re-runs the pending check on visibilitychange while the form is open', async () => {
    historyWith([]);
    render(<RechargeModal onClose={vi.fn()} />);
    await waitFor(() => expect(screen.getByPlaceholderText('10,000')).toBeInTheDocument());

    historyWith([pendingRecharge]);
    setVisibility('hidden');
    setVisibility('visible');

    await screen.findByTestId('recharge-pending-view');
    expect(screen.queryByPlaceholderText('10,000')).toBeNull();
  });
});

describe('RechargeModal — idempotency key (L2)', () => {
  it('cancels the initial payment poll as well as the interval on unmount', async () => {
    mockedCallable.mockImplementation(async (name: string) => ({ data: name === 'getRechargeHistory'
      ? { success: true, recharges: [] }
      : name === 'createRechargeRequest' ? { success: true, rechargeId: 'r-cleanup' } : {} }) as never);
    const view = render(<RechargeModal onClose={vi.fn()} />);
    await screen.findByPlaceholderText('10,000');
    reachTransferStep();
    vi.useFakeTimers();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Ya realicé la transferencia/ })); });
    expect(screen.getByRole('status', { name: 'Verificando pago' })).toBeInTheDocument();
    view.unmount();
    await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
    expect(mockedCallable.mock.calls.filter(([name]) => name === 'checkRechargePayment')).toHaveLength(0);
    expect(mockedCallable.mock.calls.filter(([name]) => name === 'createRechargeRequest')).toHaveLength(1);
  });

  it('keeps the same idempotencyKey across double submit and disables the button in-flight', async () => {
    let rejectFirst: (e: Error) => void = () => {};
    const firstCall = new Promise((_, reject) => {
      rejectFirst = reject;
    });
    const createPayloads: Array<Record<string, unknown>> = [];
    mockedCallable.mockImplementation(async (name: string, data?: unknown) => {
      if (name === 'getRechargeHistory') {
        return { data: { success: true, recharges: [] } } as never;
      }
      if (name === 'createRechargeRequest') {
        createPayloads.push((data ?? {}) as Record<string, unknown>);
        if (createPayloads.length === 1) return firstCall as never;
        return { data: { success: true, rechargeId: 'r-2' } } as never;
      }
      return { data: {} } as never;
    });

    render(<RechargeModal onClose={vi.fn()} />);
    await waitFor(() => expect(screen.getByPlaceholderText('10,000')).toBeInTheDocument());
    reachTransferStep();

    const submitBtn = screen.getByRole('button', { name: /Ya realicé la transferencia/ });
    fireEvent.click(submitBtn);

    await waitFor(() => expect(submitBtn).toBeDisabled());
    rejectFirst(new Error('Error al procesar la solicitud. Intenta de nuevo.'));
    await waitFor(() => expect(createPayloads.length).toBe(1));

    fireEvent.click(submitBtn);
    await waitFor(() => expect(createPayloads.length).toBe(2));

    expect(createPayloads[0].idempotencyKey).toBeTruthy();
    expect(createPayloads[1].idempotencyKey).toBe(createPayloads[0].idempotencyKey);
  });

  it('renders the pending view when the server answers alreadyPending (not an error)', async () => {
    mockedCallable.mockImplementation(async (name: string) => {
      if (name === 'getRechargeHistory') {
        return { data: { success: true, recharges: [] } } as never;
      }
      if (name === 'createRechargeRequest') {
        return {
          data: {
            success: true,
            alreadyPending: true,
            rechargeId: 'r-1',
            status: 'pending',
            amount: 25000,
            createdAt: new Date().toISOString(),
          },
        } as never;
      }
      return { data: {} } as never;
    });

    render(<RechargeModal onClose={vi.fn()} />);
    await waitFor(() => expect(screen.getByPlaceholderText('10,000')).toBeInTheDocument());
    reachTransferStep();
    fireEvent.click(screen.getByRole('button', { name: /Ya realicé la transferencia/ }));

    const view = await screen.findByTestId('recharge-pending-view');
    expect(view).toHaveTextContent('Recarga en proceso');
    expect(screen.queryByText(/Error al procesar/)).toBeNull();
    expect(screen.queryByPlaceholderText('10,000')).toBeNull();
  });
});

describe('HistorialRecargas — visibility refetch (L3)', () => {
  it('refetches history when the tab becomes visible and stops after unmount', async () => {
    vi.mocked(marketplace.getRechargeHistory).mockResolvedValue({ success: true, recharges: [] });
    const { unmount } = render(<HistorialRecargas />);
    await waitFor(() => expect(marketplace.getRechargeHistory).toHaveBeenCalledTimes(1));

    setVisibility('hidden');
    setVisibility('visible');
    await waitFor(() => expect(marketplace.getRechargeHistory).toHaveBeenCalledTimes(2));

    unmount();
    setVisibility('hidden');
    setVisibility('visible');
    expect(marketplace.getRechargeHistory).toHaveBeenCalledTimes(2);
  });
});
