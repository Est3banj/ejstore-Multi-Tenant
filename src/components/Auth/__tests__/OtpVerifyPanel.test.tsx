import { StrictMode } from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import OtpVerifyPanel from '../OtpVerifyPanel';
import { useAuth } from '../../../hooks/useAuth';

vi.mock('../../../hooks/useAuth', () => ({
  useAuth: vi.fn(),
}));

vi.mock('../../../store/authStore', () => ({
  useAuthStore: (selector: (s: unknown) => unknown) =>
    selector({ user: { email: 'cliente@test.com' } }),
}));

const mockedUseAuth = vi.mocked(useAuth);

const sendOtp = vi.fn();
const verifyOtp = vi.fn();

const waitForInputsEnabled = async () => {
  await waitFor(() => expect(screen.getByTestId('otp-input-0')).toBeEnabled());
};

const enterCode = (code: string) => {
  for (let i = 0; i < code.length; i++) {
    fireEvent.change(screen.getByTestId(`otp-input-${i}`), { target: { value: code[i] } });
  }
};

describe('OtpVerifyPanel', () => {
  beforeEach(() => {
    sessionStorage.clear();
    sendOtp.mockReset();
    verifyOtp.mockReset();
    mockedUseAuth.mockReset();
    mockedUseAuth.mockReturnValue({ sendOtp, verifyOtp } as never);
  });

  it('auto-sends exactly one code on mount (StrictMode guard) and shows the account email', async () => {
    sendOtp.mockResolvedValue({ success: true, cooldownSeconds: 0 });

    render(
      <StrictMode>
        <OtpVerifyPanel onVerified={vi.fn()} />
      </StrictMode>
    );

    await waitFor(() => expect(sendOtp).toHaveBeenCalledTimes(1));
    expect(screen.getByText('cliente@test.com')).toBeInTheDocument();
    await waitForInputsEnabled();
  });

  it('auto-send failure surfaces a Spanish error', async () => {
    const err = Object.assign(new Error('No se pudo enviar el código. Intenta de nuevo.'), {
      code: 'functions/internal',
    });
    sendOtp.mockRejectedValue(err);

    render(<OtpVerifyPanel onVerified={vi.fn()} />);

    expect(await screen.findByText('No se pudo enviar el código. Intenta de nuevo.')).toBeVisible();
    expect(screen.queryByText(/Enviamos un código/)).toBeNull();
  });

  it('rate-limit auto-send resumes the cooldown from the server message', async () => {
    const err = Object.assign(new Error('Esperá 45s antes de pedir otro código.'), {
      code: 'functions/resource-exhausted',
    });
    sendOtp.mockRejectedValue(err);

    render(<OtpVerifyPanel onVerified={vi.fn()} />);

    expect(await screen.findByText('Esperá 45s antes de pedir otro código.')).toBeVisible();
    expect(
      await screen.findByRole('button', { name: /Reenviar código \((44|45)s\)/ })
    ).toBeDisabled();
  });

  it('complete code → verifyOtp called with the code → onVerified', async () => {
    sendOtp.mockResolvedValue({ success: true, cooldownSeconds: 0 });
    verifyOtp.mockResolvedValue({ success: true });
    const onVerified = vi.fn();

    render(<OtpVerifyPanel onVerified={onVerified} />);
    await waitFor(() => expect(sendOtp).toHaveBeenCalledTimes(1));
    await waitForInputsEnabled();

    enterCode('123456');

    await waitFor(() => expect(verifyOtp).toHaveBeenCalledWith('123456'));
    await waitFor(() => expect(onVerified).toHaveBeenCalledTimes(1));
  });

  it('wrong code → Spanish error, onVerified NOT called, code cleared on lockout-style errors', async () => {
    sendOtp.mockResolvedValue({ success: true, cooldownSeconds: 0 });
    verifyOtp.mockRejectedValue(
      Object.assign(new Error('Código incorrecto. Revisa e intenta de nuevo.'), {
        code: 'functions/invalid-argument',
      })
    );
    const onVerified = vi.fn();

    render(<OtpVerifyPanel onVerified={onVerified} />);
    await waitFor(() => expect(sendOtp).toHaveBeenCalledTimes(1));
    await waitForInputsEnabled();

    enterCode('999999');

    expect(await screen.findByText('Código incorrecto. Revisa e intenta de nuevo.')).toBeVisible();
    expect(onVerified).not.toHaveBeenCalled();

    verifyOtp.mockRejectedValue(
      Object.assign(new Error('El código expiró. Solicita uno nuevo.'), {
        code: 'functions/deadline-exceeded',
      })
    );
    enterCode('888888');
    await waitFor(() =>
      expect(screen.getByText('El código expiró. Solicita uno nuevo.')).toBeVisible()
    );
    await waitFor(() =>
      expect((screen.getByTestId('otp-input-0') as HTMLInputElement).value).toBe('')
    );
  });

  it('resend button triggers sendOtp again and clears the code', async () => {
    sendOtp.mockResolvedValue({ success: true, cooldownSeconds: 1 });
    verifyOtp.mockResolvedValue({ success: true });

    render(<OtpVerifyPanel onVerified={vi.fn()} />);
    await waitFor(() => expect(sendOtp).toHaveBeenCalledTimes(1));
    await waitForInputsEnabled();

    enterCode('123456');
    await waitFor(() => expect(verifyOtp).toHaveBeenCalledTimes(1));

    const resend = screen.getByRole('button', { name: /Reenviar código \(\d+s\)/ });
    expect(resend).toBeDisabled();
    await waitFor(() => expect(screen.getByRole('button', { name: /Reenviar código$/ })).toBeEnabled(), {
      timeout: 4000,
    });
    fireEvent.click(screen.getByRole('button', { name: /Reenviar código$/ }));
    await waitFor(() => expect(sendOtp).toHaveBeenCalledTimes(2));
    expect((screen.getByTestId('otp-input-0') as HTMLInputElement).value).toBe('');
  });
});
