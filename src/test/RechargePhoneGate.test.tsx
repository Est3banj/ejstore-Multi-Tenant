import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { updateDoc } from 'firebase/firestore';
import { RechargeModal } from '../components/RechargeModal';
import ProfileCompletionHost from '../components/ProfileCompletionHost';
import { useAuthStore } from '../store/authStore';
import * as authSvc from '../services/auth';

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

vi.mock('../services/apiClient', () => {
  const callable = vi.fn().mockResolvedValue({ data: { enabled: false } });
  return { customCallable: callable, customAdminCallable: callable };
});

vi.mock('../store', () => ({
  useTenantStore: (selector: (state: unknown) => unknown) =>
    selector({ tenant: { id: 'tenant-test' }, userTenantId: null }),
}));

const ensureUserRecord = vi.mocked(authSvc.ensureUserRecord);

const passwordUser = {
  uid: 'u1',
  email: 'clara@test.com',
  providerData: [{ providerId: 'password' }],
} as never;

const baseCustomer = {
  uid: 'u1',
  email: 'clara@test.com',
  firstName: 'Clara',
  lastName: 'López',
  phone: '+573001112233',
  balance: 5000,
  createdAt: new Date(),
};

const blockedState = () => {
  useAuthStore.setState({
    user: passwordUser,
    role: 'client',
    customer: { ...baseCustomer, phone: '' },
    requiresProfileCompletion: false,
    manualProfileCompletionOpen: false,
  });
};

const allowedState = () => {
  useAuthStore.setState({
    user: passwordUser,
    role: 'client',
    customer: { ...baseCustomer },
    requiresProfileCompletion: false,
    manualProfileCompletionOpen: false,
  });
};

const reachTransferStep = () => {
  fireEvent.change(screen.getByPlaceholderText('10,000'), { target: { value: '25000' } });
  fireEvent.click(screen.getByRole('button', { name: /Transferencia BRE-B/ }));
};

beforeEach(() => {
  vi.clearAllMocks();
  blockedState();
});

describe('RechargeModal — phone gate (client)', () => {
  it('blocks the module with banner + CTA when phone is empty (form not reachable)', () => {
    render(<RechargeModal onClose={vi.fn()} />);

    expect(screen.getByTestId('recharge-phone-gate')).toBeInTheDocument();
    expect(
      screen.getByText('Configurá tu número en tu perfil para poder recargar.')
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Configurar mi teléfono/ })).toBeInTheDocument();

    expect(screen.queryByPlaceholderText('10,000')).toBeNull();
    expect(screen.queryByRole('button', { name: /Transferencia BRE-B/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Hablar con asesor/ })).toBeNull();
  });

  it('treats a whitespace-only phone as missing', () => {
    useAuthStore.setState({
      customer: { ...baseCustomer, phone: '   ' },
    });
    render(<RechargeModal onClose={vi.fn()} />);
    expect(screen.getByTestId('recharge-phone-gate')).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('10,000')).toBeNull();
  });

  it('renders the full recharge form when phone is set (happy path)', async () => {
    allowedState();
    render(<RechargeModal onClose={vi.fn()} />);

    // L3: el form espera al check de pending del open (customCallable sin
    // configurar resuelve vacío → sin pending → formulario).
    await waitFor(() => expect(screen.getByPlaceholderText('10,000')).toBeInTheDocument());
    expect(screen.queryByTestId('recharge-phone-gate')).toBeNull();
    expect(screen.getByRole('button', { name: /Transferencia BRE-B/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Hablar con asesor/ })).toBeInTheDocument();
  });

  it('client transfer step has no phone input (profile is the single source of truth)', async () => {
    allowedState();
    render(<RechargeModal onClose={vi.fn()} />);

    await waitFor(() => expect(screen.getByPlaceholderText('10,000')).toBeInTheDocument());
    reachTransferStep();

    expect(screen.getByText('Datos para transferir')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Ej: Juan Perez')).toBeInTheDocument();
    expect(screen.queryByLabelText(/Tu teléfono/)).toBeNull();
  });

  it('opens the profile-completion modal (manual mode) from the banner CTA', () => {
    render(
      <>
        <ProfileCompletionHost />
        <RechargeModal onClose={vi.fn()} />
      </>
    );

    expect(screen.queryByTestId('profile-completion-modal')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Configurar mi teléfono/ }));

    expect(screen.getByTestId('profile-completion-modal')).toBeInTheDocument();
    expect(screen.getByLabelText(/Teléfono/)).toBeInTheDocument();
  });

  it('saving the phone from the manual modal lifts the gate and reveals the form', async () => {
    ensureUserRecord.mockResolvedValue(undefined as never);
    vi.mocked(updateDoc).mockResolvedValue(undefined as never);

    render(
      <>
        <ProfileCompletionHost />
        <RechargeModal onClose={vi.fn()} />
      </>
    );

    fireEvent.click(screen.getByRole('button', { name: /Configurar mi teléfono/ }));
    fireEvent.change(screen.getByLabelText(/Teléfono/), { target: { value: '+573009998877' } });
    fireEvent.click(screen.getByRole('button', { name: /Guardar y continuar/ }));

    await waitFor(() => expect(vi.mocked(updateDoc)).toHaveBeenCalled());
    expect(useAuthStore.getState().customer?.phone).toBe('+573009998877');

    await waitFor(() => expect(screen.getByPlaceholderText('10,000')).toBeInTheDocument());
    expect(screen.queryByTestId('recharge-phone-gate')).toBeNull();
    expect(screen.queryByTestId('profile-completion-modal')).toBeNull();
  });
});

describe('RechargeModal — reseller path (no customer profile, intentional split)', () => {
  it('is not gated and keeps the inline phone input in the transfer step', async () => {
    useAuthStore.setState({
      user: passwordUser,
      role: 'reseller',
      customer: null,
      requiresProfileCompletion: false,
      manualProfileCompletionOpen: false,
    });

    render(<RechargeModal onClose={vi.fn()} />);

    await waitFor(() => expect(screen.queryByTestId('recharge-phone-gate')).toBeNull());
    await waitFor(() => expect(screen.getByPlaceholderText('10,000')).toBeInTheDocument());

    reachTransferStep();

    expect(screen.getByLabelText(/Tu teléfono/)).toBeInTheDocument();
  });
});
