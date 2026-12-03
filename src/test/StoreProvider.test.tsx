import { render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StoreProvider } from '../store';

const mocks = vi.hoisted(() => ({ auth: vi.fn(), tenant: vi.fn() }));
vi.mock('../store/authStore', () => ({
  useAuthStore: (select: (state: unknown) => unknown) => select({ initialize: mocks.auth }),
}));
vi.mock('../store/tenantStore', () => ({
  useTenantStore: (select: (state: unknown) => unknown) => select({ initialize: mocks.tenant }),
}));
vi.mock('../services/tenant', () => ({ detectTenantFromUrl: vi.fn() }));
vi.mock('../store/marketplaceStore', () => ({ useMarketplaceStore: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.tenant.mockResolvedValue(undefined);
});

describe('StoreProvider initialization lifecycle', () => {
  it('initializes tenant after auth and releases the subscription on unmount', async () => {
    const unsubscribe = vi.fn();
    mocks.auth.mockResolvedValue(unsubscribe);
    const view = render(<StoreProvider><div>app</div></StoreProvider>);
    await waitFor(() => expect(mocks.tenant).toHaveBeenCalledTimes(1));
    expect(unsubscribe).not.toHaveBeenCalled();
    view.unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('releases late auth initialization without starting tenant after unmount', async () => {
    let finish!: (unsubscribe: () => void) => void;
    mocks.auth.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    const unsubscribe = vi.fn();
    const view = render(<StoreProvider><div>app</div></StoreProvider>);
    view.unmount();
    finish(unsubscribe);
    await waitFor(() => expect(unsubscribe).toHaveBeenCalledTimes(1));
    expect(mocks.tenant).not.toHaveBeenCalled();
  });

  it.each(['auth', 'tenant'] as const)('handles %s rejection without exposing SDK error details', async (stage) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.auth.mockResolvedValue(vi.fn());
    mocks[stage].mockRejectedValue(new Error('synthetic private SDK details'));
    const view = render(<StoreProvider><div>app</div></StoreProvider>);
    await waitFor(() => expect(log).toHaveBeenCalledWith('Store initialization failed'));
    expect(log).toHaveBeenCalledTimes(1);
    if (stage === 'auth') expect(mocks.tenant).not.toHaveBeenCalled();
    view.unmount();
    log.mockRestore();
  });
});
