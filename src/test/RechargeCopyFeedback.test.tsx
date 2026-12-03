import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { RechargeModal } from '../components/RechargeModal';
import { useAuthStore } from '../store/authStore';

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
  useNavigate: () => vi.fn(),
}));

vi.mock('../services/apiClient', () => ({
  customCallable: vi.fn().mockResolvedValue({ data: {} }),
}));

vi.mock('../store', () => ({
  useTenantStore: (selector: (state: unknown) => unknown) =>
    selector({ tenant: { id: 'tenant-test' }, userTenantId: null }),
}));

// Sin salida animada: AnimatePresence retiene el nodo DOM durante el exit,
// lo que vuelve frágil la aserción de ocultación con fake timers.
vi.mock('framer-motion', async () => {
  const React = await import('react');
  const strip = (props: Record<string, unknown>) => {
    const rest = { ...props };
    for (const key of ['initial', 'animate', 'exit', 'transition', 'whileHover', 'whileTap', 'layout', 'variants']) {
      delete rest[key];
    }
    return rest;
  };
  return {
    AnimatePresence: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
    motion: new Proxy(
      {},
      {
        get: (_target, tag: string) => (props: Record<string, unknown>) =>
          React.createElement(tag, strip(props) as React.HTMLAttributes<HTMLElement>),
      }
    ),
  };
});

const writeText = vi.fn().mockResolvedValue(undefined);

const passwordUser = {
  uid: 'u1',
  email: 'clara@test.com',
  providerData: [{ providerId: 'password' }],
} as never;

const allowedState = () => {
  useAuthStore.setState({
    user: passwordUser,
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

const reachTransferStep = () => {
  fireEvent.change(screen.getByPlaceholderText('10,000'), { target: { value: '25000' } });
  fireEvent.click(screen.getByRole('button', { name: /Transferencia BRE-B/ }));
};

const copyKeyButton = () => screen.getByTitle('Copiar clave');

beforeEach(() => {
  vi.clearAllMocks();
  allowedState();
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('RechargeModal — "Clave copiada" feedback auto-hide', () => {
  it('shows the toast on copy and auto-hides it after 3s (regression: direct setToast left it forever)', async () => {
    render(<RechargeModal onClose={vi.fn()} />);
    await waitFor(() => expect(screen.getByPlaceholderText('10,000')).toBeInTheDocument());
    reachTransferStep();

    vi.useFakeTimers();
    fireEvent.click(copyKeyButton());

    expect(writeText).toHaveBeenCalledWith('0035443571');
    expect(screen.getByText('Clave copiada')).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(2999);
    });
    expect(screen.getByText('Clave copiada')).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.queryByText('Clave copiada')).toBeNull();
  });

  it('re-clicking restarts the hide timer', async () => {
    render(<RechargeModal onClose={vi.fn()} />);
    await waitFor(() => expect(screen.getByPlaceholderText('10,000')).toBeInTheDocument());
    reachTransferStep();

    vi.useFakeTimers();
    fireEvent.click(copyKeyButton());
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });

    fireEvent.click(copyKeyButton());
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByText('Clave copiada')).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.queryByText('Clave copiada')).toBeNull();
  });
});
