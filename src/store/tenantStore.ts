import { create } from 'zustand';
import { detectTenantFromUrl, getTenantById } from '../services/tenant';
import { TENANT_DEFAULTS, type Tenant } from '../types';
import { useAuthStore } from './authStore';
import { allowsSessionTenant } from '../utils/storePaths';

type PublicServiceStatus = 'loading' | 'ready' | 'missing' | 'error';
interface PublicServiceState {
  current: { locationKey: string; pathname: string; tenantId: string; request: symbol; status: PublicServiceStatus } | null;
  begin: (locationKey: string, pathname: string, tenantId: string) => {
    settle: (status: PublicServiceStatus) => void;
    release: () => void;
  };
}

// Ephemeral public-page result, separate from tenant/auth loading. Never stores
// SDK payloads/errors. Navigation identity + request ownership fence late work
// and cleanup, including revisiting the same service URL or changing tenants.
export const usePublicServiceStore = create<PublicServiceState>((set, get) => ({
  current: null,
  begin: (locationKey, pathname, tenantId) => {
    const request = Symbol();
    set({ current: { locationKey, pathname, tenantId, request, status: 'loading' } });
    return {
      settle: status => {
        const current = get().current;
        if (current?.request === request) set({ current: { ...current, status } });
      },
      release: () => {
        if (get().current?.request === request) set({ current: null });
      },
    };
  },
}));

interface TenantState {
  tenant: Tenant | null;
  loading: boolean;
  error: string | null;
  
  // Actions
  initialize: () => Promise<void>;
  ready: () => Promise<void>;
  loadTenant: (tenantId: string) => Promise<void>;
  loadTenantFromAuth: (tenantId: string) => Promise<void>;
  selectTenant: (tenantId: string, userId: string) => Promise<boolean>;
  clearTenant: () => void;
}

let tenantInitPromise: Promise<void> | null = null;
// Secuencia de cargas: descarta resultados de fetches viejos que resuelven tarde
// (p. ej. back/forward rápidos entre ?v= de tiendas distintas).
let tenantLoadSeq = 0;
let pendingTenantId: string | null = null;

export const useTenantStore = create<TenantState>((set, get) => ({
  tenant: null,
  loading: true,
  error: null,

  initialize: () => {
    if (tenantInitPromise) {
      return tenantInitPromise;
    }

    tenantInitPromise = (async () => {
      const tryLoad = () => {
        // 1. Intentar desde la URL (?v= o ?tenant= o subdominio)
        const urlTenant = detectTenantFromUrl();
        if (urlTenant) {
          get().loadTenant(urlTenant);
          return true;
        }

        // 2. Intentar desde sesión (admin/reseller logueado)
        const state = useAuthStore.getState();
        if (allowsSessionTenant(window.location.pathname) && state.user && state.userTenantId && (state.role === 'admin' || state.role === 'superadmin' || state.role === 'reseller')) {
          get().loadTenant(state.userTenantId);
          return true;
        }

        return false;
      };

      // Intentar cargar ahora
      if (tryLoad()) return;

      if (useAuthStore.getState().initialized) {
        set({ tenant: null, error: null, loading: false });
        return;
      }
      // Si falló, esperar a que auth se inicialice y reintentar
      const unsub = useAuthStore.subscribe((s) => {
        if (s.initialized) {
          unsub();
          if (!tryLoad()) {
            // Sin tenant en URL ni sesión: estado válido para mostrar landing page (sin error)
            set({ tenant: null, error: null, loading: false });
          }
        }
      });
    })();

    return tenantInitPromise;
  },

  ready: () => tenantInitPromise ? Promise.resolve() : Promise.resolve(),

  // Cargar tenant desde auth (admin/reseller autenticados)
  loadTenantFromAuth: async (tenantId: string) => {
    // Precedencia: la URL (?v= / ?tenant= / subdominio) es la fuente de verdad.
    // Si hay tenant en URL, NO se toca el tenant cargado — antes este else
    // limpiaba el tenant y un admin/reseller con ?v= ajeno caía en Landing.
    if (tenantId && allowsSessionTenant(window.location.pathname) && !detectTenantFromUrl()) {
      await get().loadTenant(tenantId);
    }
  },

  loadTenant: async (tenantId) => {
    if (!tenantId) {
      set({ error: 'No tenant specified', loading: false });
      return;
    }

    // Ya es el tenant activo, o la misma carga está en vuelo: no duplicar fetch
    if (!get().loading && get().tenant?.id === tenantId) {
      return;
    }
    if (get().loading && pendingTenantId === tenantId) {
      return;
    }

    pendingTenantId = tenantId;
    const seq = ++tenantLoadSeq;
    set({ tenant: null, loading: true, error: null });

    try {
      const tenantData = await getTenantById(tenantId);

      if (seq !== tenantLoadSeq) return; // una carga más reciente ya ganó

      if (tenantData && tenantData.isActive !== false) {
        set({ tenant: { ...TENANT_DEFAULTS, ...tenantData }, loading: false });
      } else {
        set({ tenant: null, error: 'Tenant no encontrado', loading: false });
      }
    } catch {
      if (seq !== tenantLoadSeq) return;
      set({ error: 'Error cargando tenant', loading: false });
    } finally {
      if (seq === tenantLoadSeq) {
        pendingTenantId = null;
      }
    }
  },

  selectTenant: async (tenantId: string, userId: string) => {
    if (!tenantId) {
      set({ error: 'No tenant specified', loading: false });
      return false;
    }

    // Validate membership - check if user belongs to this tenant
    try {
      const { checkUserRole } = await import('../services/auth');
      const userData = await checkUserRole(userId);

      if (!userData || userData.tenantId !== tenantId) {
        set({ error: 'No tienes acceso a este tenant', loading: false });
        return false;
      }

      await get().loadTenant(tenantId);
      return true;
    } catch {
      set({ error: 'Error validando acceso al tenant', loading: false });
      return false;
    }
  },

  clearTenant: () => {
    // Invalida cargas en vuelo: un fetch tardío no debe resucitar el tenant
    tenantLoadSeq++;
    pendingTenantId = null;
    set({ tenant: null, error: null, loading: false });
  }
}));
