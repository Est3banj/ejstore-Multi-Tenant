import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { updateDoc } from 'firebase/firestore';
import { ProfileCompletionModal } from '../components/modals/ProfileCompletionModal';
import { useAuthStore } from '../store/authStore';
import * as authSvc from '../services/auth';

vi.mock('../services/auth', () => ({
  onAuthChange: vi.fn(),
  checkUserRole: vi.fn(),
  getCustomerData: vi.fn(),
  ensureUserRecord: vi.fn(),
  isMembershipPending: (error: { code?: string; details?: { code?: string } }) => error?.code === 'functions/failed-precondition' && error?.details?.code === 'MEMBRESIA_PENDIENTE',
  logout: vi.fn(),
}));

const ensureUserRecord = vi.mocked(authSvc.ensureUserRecord);

const baseCustomer = {
  uid: 'u1',
  email: 'ana@test.com',
  firstName: 'Ana',
  lastName: 'García',
  phone: '',
  balance: 1000,
  createdAt: new Date(),
};

const googleUser = {
  uid: 'u1',
  email: 'ana@test.com',
  providerData: [{ providerId: 'google.com' }],
} as never;

const fillValidPhone = () => {
  fireEvent.change(screen.getByLabelText(/Teléfono/), { target: { value: '+5491122334455' } });
};

beforeEach(() => {
  vi.clearAllMocks();
  useAuthStore.setState({
    user: googleUser,
    role: 'client',
    customer: { ...baseCustomer },
    requiresProfileCompletion: true,
  });
});

describe('ProfileCompletionModal (gated)', () => {
  it('renders prefilled-editable name fields and an empty required phone input', () => {
    render(<ProfileCompletionModal gated />);
    expect(screen.getByLabelText(/Teléfono/)).toHaveValue('');
    expect(screen.getByLabelText(/Nombre/)).toHaveValue('Ana');
    expect(screen.getByLabelText(/Apellido/)).toHaveValue('García');
  });

  it('shows no close button while gated', () => {
    render(<ProfileCompletionModal gated />);
    expect(screen.queryByLabelText('Cerrar')).toBeNull();
  });

  it('backdrop click does not dismiss the gated modal', () => {
    const onCompleted = vi.fn();
    render(<ProfileCompletionModal gated onCompleted={onCompleted} />);
    fireEvent.click(screen.getByTestId('profile-completion-backdrop'));
    expect(onCompleted).not.toHaveBeenCalled();
    expect(screen.getByTestId('profile-completion-modal')).toBeInTheDocument();
  });

  it('Escape does not dismiss the gated modal', () => {
    const onCompleted = vi.fn();
    render(<ProfileCompletionModal gated onCompleted={onCompleted} />);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onCompleted).not.toHaveBeenCalled();
    expect(screen.getByTestId('profile-completion-modal')).toBeInTheDocument();
  });

  it('blocks invalid phone client-side before any network call', async () => {
    render(<ProfileCompletionModal gated />);
    fireEvent.change(screen.getByLabelText(/Teléfono/), { target: { value: 'abc' } });
    fireEvent.click(screen.getByRole('button', { name: /Guardar y continuar/ }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Ingresa un teléfono válido'));
    expect(ensureUserRecord).not.toHaveBeenCalled();
    expect(vi.mocked(updateDoc)).not.toHaveBeenCalled();
  });

  it('awaits ensureUserRecord before issuing the customers write (bootstrap-then-write ordering)', async () => {
    let resolveBootstrap!: () => void;
    ensureUserRecord.mockReturnValue(new Promise<void>((resolve) => { resolveBootstrap = resolve; }));
    vi.mocked(updateDoc).mockResolvedValue(undefined as never);
    const onCompleted = vi.fn();

    render(<ProfileCompletionModal gated onCompleted={onCompleted} />);
    fillValidPhone();
    fireEvent.click(screen.getByRole('button', { name: /Guardar y continuar/ }));

    await waitFor(() => expect(ensureUserRecord).toHaveBeenCalledWith('u1'));
    expect(vi.mocked(updateDoc)).not.toHaveBeenCalled();
    expect(onCompleted).not.toHaveBeenCalled();

    resolveBootstrap();

    await waitFor(() => expect(vi.mocked(updateDoc)).toHaveBeenCalled());
    expect(vi.mocked(updateDoc).mock.invocationCallOrder[0])
      .toBeGreaterThan(ensureUserRecord.mock.invocationCallOrder[0]);
    await waitFor(() => expect(onCompleted).toHaveBeenCalled());
  });

  it('bootstrap failure surfaces a Spanish error and never writes customers/{uid}', async () => {
    ensureUserRecord.mockRejectedValue(new Error('No se pudo conectar con el servidor. Intentá de nuevo.'));
    render(<ProfileCompletionModal gated />);
    fillValidPhone();
    fireEvent.click(screen.getByRole('button', { name: /Guardar y continuar/ }));

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('No se pudo conectar con el servidor. Intentá de nuevo.')
    );
    expect(vi.mocked(updateDoc)).not.toHaveBeenCalled();
  });

  it('successful completion writes phone and updates the store without reload', async () => {
    ensureUserRecord.mockResolvedValue(undefined as never);
    vi.mocked(updateDoc).mockResolvedValue(undefined as never);
    const onCompleted = vi.fn();

    render(<ProfileCompletionModal gated onCompleted={onCompleted} />);
    fillValidPhone();
    fireEvent.click(screen.getByRole('button', { name: /Guardar y continuar/ }));

    await waitFor(() => expect(vi.mocked(updateDoc)).toHaveBeenCalled());
    await waitFor(() => expect(onCompleted).toHaveBeenCalled());
    expect(useAuthStore.getState().customer?.phone).toBe('+5491122334455');
    expect(useAuthStore.getState().requiresProfileCompletion).toBe(false);
  });

  it('historical pending membership can save contact only without changing balance or privileges', async () => {
    useAuthStore.setState({ customer: { ...baseCustomer, membershipPending: true } });
    ensureUserRecord.mockRejectedValue(Object.assign(new Error('Membresía pendiente'), {
      code: 'functions/failed-precondition', details: { code: 'MEMBRESIA_PENDIENTE' },
    }));
    vi.mocked(updateDoc).mockResolvedValue(undefined as never);
    const onCompleted = vi.fn();
    render(<ProfileCompletionModal gated onCompleted={onCompleted} />);
    expect(screen.getByRole('status')).toHaveTextContent('revisión de soporte');
    fillValidPhone();
    fireEvent.click(screen.getByRole('button', { name: /Guardar y continuar/ }));
    await waitFor(() => expect(onCompleted).toHaveBeenCalled());
    expect(vi.mocked(updateDoc).mock.calls[0][1]).toEqual({ phone: '+5491122334455', firstName: 'Ana', lastName: 'García' });
    expect(useAuthStore.getState().customer).toMatchObject({ balance: 1000, membershipPending: true, phone: '+5491122334455' });
  });
});
