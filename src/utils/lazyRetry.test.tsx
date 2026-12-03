import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Suspense } from 'react';
import {
  loadWithRetry,
  lazyWithRetry,
  CHUNK_RELOAD_GUARD_KEY,
} from './lazyRetry';

const setStoredGuard = (ts: number) => {
  sessionStorage.setItem(CHUNK_RELOAD_GUARD_KEY, String(ts));
};

beforeEach(() => {
  sessionStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('loadWithRetry', () => {
  it('retry-then-success: llama al import dos veces y resuelve el módulo', async () => {
    const factory = vi
      .fn()
      .mockRejectedValueOnce(new Error('transient network'))
      .mockResolvedValueOnce({ default: 'component-ok' });

    const mod = await loadWithRetry(factory, { retryDelayMs: 1 });

    expect(factory).toHaveBeenCalledTimes(2);
    expect(mod.default).toBe('component-ok');
  });

  it('un import exitoso limpia el guard de recarga', async () => {
    setStoredGuard(Date.now());

    const factory = vi.fn().mockResolvedValue({ default: 'ok' });
    await loadWithRetry(factory, { retryDelayMs: 1 });

    expect(sessionStorage.getItem(CHUNK_RELOAD_GUARD_KEY)).toBeNull();
  });

  it('retry-fallido: recarga exactamente una vez, setea el guard y no settlea', async () => {
    const reload = vi.fn();
    const factory = vi.fn().mockRejectedValue(new Error('chunk 404'));

    const pending = loadWithRetry(factory, { retryDelayMs: 1, reload });

    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(factory).toHaveBeenCalledTimes(2);

    const guardTs = Number(sessionStorage.getItem(CHUNK_RELOAD_GUARD_KEY));
    expect(Number.isFinite(guardTs)).toBe(true);
    expect(Date.now() - guardTs).toBeGreaterThanOrEqual(0);

    // La promesa queda colgada (Suspense fallback) hasta que el reload aterrice.
    const outcome = await Promise.race([
      pending.then(
        () => 'settled' as const,
        () => 'rejected' as const
      ),
      new Promise<'pending'>((resolve) => setTimeout(() => resolve('pending'), 25)),
    ]);
    expect(outcome).toBe('pending');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('segunda falla con guard fresco: re-lanza el error y NO recarga', async () => {
    setStoredGuard(Date.now());
    const reload = vi.fn();
    const factory = vi.fn().mockRejectedValue(new Error('chunk 404'));

    await expect(
      loadWithRetry(factory, { retryDelayMs: 1, reload })
    ).rejects.toThrow('chunk 404');

    expect(factory).toHaveBeenCalledTimes(2);
    expect(reload).not.toHaveBeenCalled();
  });

  it('guard expirado (>10 min): permite UN reload más (fake timers)', async () => {
    vi.useFakeTimers();
    setStoredGuard(Date.now() - 11 * 60 * 1000);

    const reload = vi.fn();
    const factory = vi.fn().mockRejectedValue(new Error('chunk 404'));

    const startedAt = Date.now();
    const pending = loadWithRetry(factory, { retryDelayMs: 600, reload });
    pending.catch(() => {});

    await vi.advanceTimersByTimeAsync(700);

    expect(factory).toHaveBeenCalledTimes(2);
    expect(reload).toHaveBeenCalledTimes(1);

    // El guard se refresca al fallar el reintento (t+600), dentro de la ventana.
    const guardTs = Number(sessionStorage.getItem(CHUNK_RELOAD_GUARD_KEY));
    expect(guardTs).toBeGreaterThanOrEqual(startedAt + 600);
    expect(guardTs).toBeLessThanOrEqual(Date.now());
  });

  it('sin guard previo y falla doble: setea guard con timestamp fresco', async () => {
    const before = Date.now();
    const reload = vi.fn();
    const factory = vi.fn().mockRejectedValue(new Error('chunk 404'));

    const pending = loadWithRetry(factory, { retryDelayMs: 1, reload });
    pending.catch(() => {});

    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));

    const guardTs = Number(sessionStorage.getItem(CHUNK_RELOAD_GUARD_KEY));
    expect(guardTs).toBeGreaterThanOrEqual(before);
  });
});

describe('lazyWithRetry', () => {
  it('retry-then-success a nivel componente: resuelve tras un fallo transitorio', async () => {
    const factory = vi
      .fn()
      .mockRejectedValueOnce(new Error('transient'))
      .mockResolvedValueOnce({ default: () => <div>chunk-ready</div> });

    const LazyChunk = lazyWithRetry(factory);

    render(
      <Suspense fallback={<div>loading-chunk</div>}>
        <LazyChunk />
      </Suspense>
    );

    expect(screen.getByText('loading-chunk')).toBeInTheDocument();
    await screen.findByText('chunk-ready');
    expect(factory).toHaveBeenCalledTimes(2);
    expect(sessionStorage.getItem(CHUNK_RELOAD_GUARD_KEY)).toBeNull();
  });
});
