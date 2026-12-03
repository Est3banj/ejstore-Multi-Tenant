import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CooldownButton from '../CooldownButton';

const STORAGE_KEY = 'ejstore_otp_cooldown_until';

describe('CooldownButton', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it('idle: enabled, shows the label and calls onClick', async () => {
    const onClick = vi.fn(async () => {});
    render(<CooldownButton onClick={onClick} />);
    const button = screen.getByRole('button', { name: /Reenviar código/ });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    await waitFor(() => expect(onClick).toHaveBeenCalledTimes(1));
  });

  it('starts a 60s cooldown after a successful send (label + sessionStorage)', async () => {
    const onClick = vi.fn(async () => {});
    render(<CooldownButton onClick={onClick} />);
    fireEvent.click(screen.getByRole('button', { name: /Reenviar código/ }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Reenviar código \(60s\)/ })).toBeDisabled();
    });
    const stored = Number(sessionStorage.getItem(STORAGE_KEY));
    expect(stored).toBeGreaterThan(Date.now());
  });

  it('blocked during cooldown: further clicks never reach onClick', async () => {
    const onClick = vi.fn(async () => {});
    render(<CooldownButton onClick={onClick} />);
    fireEvent.click(screen.getByRole('button', { name: /Reenviar código/ }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Reenviar código \(60s\)/ })).toBeDisabled()
    );

    fireEvent.click(screen.getByRole('button', { name: /Reenviar código \(60s\)/ }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('honors cooldownUntil prop (auto-send del panel inicia el cooldown)', () => {
    const onClick = vi.fn();
    render(<CooldownButton onClick={onClick} cooldownUntil={Date.now() + 45000} />);
    const button = screen.getByRole('button', { name: /Reenviar código \((44|45)s\)/ });
    expect(button).toBeDisabled();
  });

  it('restores a pending cooldown from sessionStorage on mount', () => {
    sessionStorage.setItem(STORAGE_KEY, String(Date.now() + 30000));
    const onClick = vi.fn();
    render(<CooldownButton onClick={onClick} />);
    expect(screen.getByRole('button', { name: /Reenviar código \((29|30)s\)/ })).toBeDisabled();
    expect(onClick).not.toHaveBeenCalled();
  });

  it('rate-limit (resource-exhausted) starts the cooldown even on failure', async () => {
    const onClick = vi.fn(async () => {
      const err = new Error('Esperá 60s antes de pedir otro código.') as Error & {
        code?: string;
      };
      err.code = 'functions/resource-exhausted';
      throw err;
    });
    render(<CooldownButton onClick={onClick} />);
    fireEvent.click(screen.getByRole('button', { name: /Reenviar código/ }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Reenviar código \(60s\)/ })).toBeDisabled();
    });
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('non-rate-limit errors do NOT start a cooldown (button stays usable)', async () => {
    const onClick = vi.fn(async () => {
      const err = new Error('boom') as Error & { code?: string };
      err.code = 'functions/internal';
      throw err;
    });
    render(<CooldownButton onClick={onClick} />);
    fireEvent.click(screen.getByRole('button', { name: /Reenviar código/ }));

    await waitFor(() => expect(onClick).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('button', { name: /Reenviar código/ })).toBeEnabled();
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('loading disables the button and shows the sending copy', () => {
    render(<CooldownButton onClick={vi.fn()} loading />);
    expect(screen.getByRole('button', { name: /Enviando código/ })).toBeDisabled();
  });
});
