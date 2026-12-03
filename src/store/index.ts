import { type ReactNode } from 'react';
import { useAuthStore } from './authStore';
import { useTenantStore } from './tenantStore';
import { detectTenantFromUrl } from '../services/tenant';
import { useEffect, type ReactElement } from 'react';

// Combined tenant ID — precedencia: URL (?v / ?tenant / subdominio) > tenant
// resuelto en el store > tenant de la sesión (admin/reseller sin URL).
// La URL manda aunque el store todavía tenga la tienda anterior a medio cambiar.
export const useEffectiveTenantId = () => {
  const tenant = useTenantStore((state) => state.tenant);
  const userTenantId = useAuthStore((state) => state.userTenantId);

  return detectTenantFromUrl() || tenant?.id || userTenantId;
};

// Store provider component that initializes everything
interface StoreProviderProps {
  children: ReactNode;
}

export const StoreProvider = ({ children }: StoreProviderProps): ReactElement => {
  const initializeAuth = useAuthStore((state) => state.initialize);
  const initializeTenant = useTenantStore((state) => state.initialize);

  useEffect(() => {
    let unsubscribeAuth: (() => void) | undefined;
    let disposed = false;

    const init = async () => {
      const authUnsub = await initializeAuth();
      if (disposed) {
        authUnsub?.();
        return;
      }
      unsubscribeAuth = authUnsub;
      await initializeTenant();
    };

    void init().catch(() => {
      // Do not log SDK errors: they can contain session or provider details.
      console.error('Store initialization failed');
    });

    return () => {
      disposed = true;
      if (unsubscribeAuth) unsubscribeAuth();
    };
  }, [initializeAuth, initializeTenant]);

  return children as ReactElement;
};

// Re-export hooks for convenience
export { useAuthStore, useTenantStore };
export { useMarketplaceStore } from './marketplaceStore';
