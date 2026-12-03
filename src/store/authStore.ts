import { create } from 'zustand';
import { onAuthChange, checkUserRole, getCustomerData, ensureUserRecord } from '../services/auth';
import { subscribeCustomerDoc } from '../services/customerRealtime';
import type { User as FirebaseUser } from 'firebase/auth';
import type { CustomerUser } from '../services/auth';

interface AuthState {
  user: FirebaseUser | null;
  userTenantId: string | null;
  customer: CustomerUser | null;
  isAdmin: boolean;
  role: 'admin' | 'superadmin' | 'reseller' | 'client' | null;
  loading: boolean;
  initialized: boolean;
  emailVerified: boolean;
  requiresProfileCompletion: boolean;
  manualProfileCompletionOpen: boolean;

  initialize: () => Promise<(() => void) | undefined>;
  ready: () => Promise<void>;
  setUserTenantId: (tenantId: string | null) => void;
  setCustomer: (customer: CustomerUser | null) => void;
  patchBalance: (balance: number) => void;
  logout: () => Promise<void>;
  refreshCustomer: () => Promise<void>;
  refreshVerification: () => Promise<void>;
  openProfileCompletion: () => void;
  closeProfileCompletion: () => void;
}

export const computeProfileRequirement = (
  user: FirebaseUser | null,
  role: AuthState['role'],
  customer: CustomerUser | null
): boolean =>
  role === 'client' &&
  !!customer &&
  !customer.phone &&
  !!user?.providerData?.some((p) => p.providerId === 'google.com');

let initPromise: Promise<(() => void) | undefined> | null = null;
let sessionRevision = 0;
let balanceRevision = 0;

// Listener realtime de customers/{uid} — un único attach por sesión de cliente.
// Módulo-level a propósito: el ciclo de vida lo manda auth (login/logout),
// no el montaje de un componente (evita leaks entre rutas).
let customerUnsubscribe: (() => void) | null = null;
let customerListenerUid: string | null = null;
let customerVisibilityHandler: (() => void) | null = null;

// Comparación campo a campo ANTES de setear: un snapshot con los mismos datos
// (o un refresh idéntico) no debe disparar re-renders en Header/UserMenu/Product.
// createdAt se ignora: es metadata derivada (puede ser new Date() por snapshot).
export const sameCustomerFields = (a: CustomerUser, b: CustomerUser): boolean =>
  a.uid === b.uid &&
  a.email === b.email &&
  a.firstName === b.firstName &&
  a.lastName === b.lastName &&
  a.phone === b.phone &&
  a.balance === b.balance &&
  a.membershipPending === b.membershipPending;

const detachCustomerRealtime = () => {
  if (customerUnsubscribe) {
    try {
      customerUnsubscribe();
    } catch {
      /* unsubscribe ya invalidado */
    }
    customerUnsubscribe = null;
  }
  customerListenerUid = null;
  if (customerVisibilityHandler) {
    document.removeEventListener('visibilitychange', customerVisibilityHandler);
    customerVisibilityHandler = null;
  }
};

const attachCustomerRealtime = (
  uid: string,
  get: () => AuthState,
  set: (partial: Partial<AuthState>) => void
) => {
  if (customerListenerUid === uid && customerUnsubscribe) return;
  detachCustomerRealtime();
  try {
    customerUnsubscribe = subscribeCustomerDoc(uid, (remote) => {
      const { user, role, customer } = get();
      // Sesión vieja (logout / cambio de usuario / rol no-cliente): ignorar.
      if (!user || user.uid !== uid || role !== 'client') return;
      if (customer && sameCustomerFields(customer, remote)) return;
      set({
        customer: { ...remote, membershipPending: customer?.membershipPending },
        requiresProfileCompletion: computeProfileRequirement(user, role, remote),
      });
    });
    customerListenerUid = uid;
    // Safety net de pestaña: si el snapshot se perdió (socket dormido,
    // throttling del browser), al volver a la pestaña hay UN getDoc barato.
    customerVisibilityHandler = () => {
      if (document.visibilityState !== 'visible') return;
      void get().refreshCustomer();
    };
    document.addEventListener('visibilitychange', customerVisibilityHandler);
  } catch (error) {
    console.warn('No se pudo adjuntar el listener de saldo en tiempo real:', error);
    customerUnsubscribe = null;
    customerListenerUid = null;
  }
};

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  userTenantId: null,
  customer: null,
  isAdmin: false,
  role: null,
  loading: false,
  initialized: false,
  emailVerified: false,
  requiresProfileCompletion: false,
  manualProfileCompletionOpen: false,

  initialize: () => {
    if (initPromise) {
      return initPromise;
    }

    initPromise = (async () => {
      let active = true;
      const unsubscribe = onAuthChange(async (currentUser) => {
        const revision = ++sessionRevision;
        const valid = () => active && revision === sessionRevision;
        // Cualquier cambio de sesión (login, logout, cambio de usuario) baja
        // el listener anterior antes de resolver el rol: cero leaks, cero
        // escrituras de una sesión vieja.
        detachCustomerRealtime();
        set({ user: currentUser, customer: null, role: null, userTenantId: null, isAdmin: false, requiresProfileCompletion: false, loading: true, emailVerified: currentUser?.emailVerified || false });

        if (currentUser) {
          // Read custom claims from ID token (most reliable source)
          let role: string | null = null;
          let tenantId: string | null = null;

          try {
            const idTokenResult = await currentUser.getIdTokenResult();
            role = idTokenResult.claims.role as string || null;
            tenantId = idTokenResult.claims.tenantId as string || null;
          } catch (e) {
            console.warn('Error reading custom claims:', e);
          }
          if (!valid()) return;

          // Fallback to Firestore if custom claims not available
          if (!role) {
            const userData = await checkUserRole(currentUser.uid);
            if (!valid()) return;
            role = userData?.role as string | null;
            tenantId = userData?.tenantId as string || null;
          }

          const isAdminUser = role === 'admin' || role === 'superadmin';

          if (isAdminUser) {
            set({
              userTenantId: tenantId,
              isAdmin: true,
              role: role as 'admin' | 'superadmin',
              customer: null,
              requiresProfileCompletion: false
            });
            if (tenantId) {
              const { useTenantStore } = await import('./tenantStore');
              if (!valid()) return;
              useTenantStore.getState().loadTenantFromAuth(tenantId);
            }
          } else if (role === 'reseller') {
            set({
              userTenantId: tenantId,
              isAdmin: false,
              role: 'reseller',
              customer: null,
              requiresProfileCompletion: false,
            });
            if (tenantId) {
              const { useTenantStore } = await import('./tenantStore');
              if (!valid()) return;
              useTenantStore.getState().loadTenantFromAuth(tenantId);
            }
          } else {
            // Client role
            set({ userTenantId: null, isAdmin: false, role: 'client' });
            const isGoogleUser = currentUser.providerData.some((p) => p.providerId === 'google.com');
            if (isGoogleUser) {
              try {
                await ensureUserRecord(currentUser.uid);
              } catch (e) {
                console.warn('users/{uid} bootstrap failed:', e);
              }
            }
            if (!valid()) return;
            const customerData = await getCustomerData(currentUser.uid, currentUser.email || '');
            if (!valid()) return;
            set({
              customer: customerData,
              requiresProfileCompletion: computeProfileRequirement(currentUser, 'client', customerData),
            });
            // Sólo donde existe sesión de CUSTOMER (doc customers/{uid} leído).
            // Resellers/admin no tienen ese doc: jamás se adjunta.
            if (customerData) {
              attachCustomerRealtime(currentUser.uid, get, set);
            }
          }
        } else {
          set({ user: null, userTenantId: null, isAdmin: false, role: null, customer: null, emailVerified: false, requiresProfileCompletion: false });
        }

        set({ loading: false, initialized: true });
      });

      return () => {
        active = false;
        sessionRevision++;
        initPromise = null;
        unsubscribe();
        // Teardown del provider (unmount de la app): baja también el listener
        // realtime para que no quede un snapshot colgado de una sesión muerta.
        detachCustomerRealtime();
      };
    })();

    return initPromise;
  },

  ready: () => initPromise ? Promise.resolve() : Promise.resolve(),

  setUserTenantId: (tenantId) => {
    set({ userTenantId: tenantId });
  },

  setCustomer: (customer) => {
    const { user, role } = get();
    set({
      customer,
      requiresProfileCompletion: computeProfileRequirement(user, role, customer),
    });
  },

  // Patch inmediato tras una mutación que controlamos (compra con saldo /
  // diamantes): no espera al siguiente snapshot. Mismo guard que el listener:
  // un valor idéntico no re-renderiza.
  patchBalance: (balance) => {
    const { customer } = get();
    if (!customer || !Number.isFinite(balance)) return;
    balanceRevision++;
    if (customer.balance === balance) return;
    set({ customer: { ...customer, balance } });
  },

  refreshCustomer: async () => {
    const { user, role, customer } = get();
    const revision = sessionRevision;
    const balanceVersion = balanceRevision;
    if (user && role === 'client') {
      const customerData = await getCustomerData(user.uid);
      if (revision !== sessionRevision || get().user !== user || get().role !== 'client' || balanceVersion !== balanceRevision) return;
      // Lectura fallida → no pisar el customer en memoria con null.
      if (!customerData) return;
      // Mismos campos → no setear (evita re-render en cada foco de pestaña).
      if (customer && sameCustomerFields(customer, customerData)) return;
      set({
        customer: customerData,
        requiresProfileCompletion: computeProfileRequirement(user, role, customerData),
      });
    }
  },

  refreshVerification: async () => {
    const { user } = get();
    if (!user) return;
    try {
      await user.reload();
      await user.getIdToken(true);
      set({ emailVerified: user.emailVerified });
    } catch (e) {
      console.warn('Error refreshing email verification:', e);
    }
  },

  openProfileCompletion: () => {
    set({ manualProfileCompletionOpen: true });
  },

  closeProfileCompletion: () => {
    set({ manualProfileCompletionOpen: false });
  },

  logout: async () => {
    sessionRevision++;
    // Baja el listener realtime ANTES de tirar la sesión: unsubscribe
    // determinista (no depende del tick de onAuthStateChanged).
    detachCustomerRealtime();
    const { logout: authLogout } = await import('../services/auth');
    await authLogout();

    localStorage.removeItem('ejstore_roulette_data');
    localStorage.removeItem('roulette_dont_ask');

    set({ user: null, userTenantId: null, customer: null, isAdmin: false, role: null, emailVerified: false, requiresProfileCompletion: false, manualProfileCompletionOpen: false });
    initPromise = null;

    // El tenant de la sesión no sobrevive al logout, salvo que la URL lo pida
    // (?v= / subdominio): sin eso, un admin/reseller logout queda en la tienda
    // "principal" en memoria (el "queda guardado" del bug report).
    const { useTenantStore } = await import('./tenantStore');
    const { detectTenantFromUrl } = await import('../services/tenant');
    if (!detectTenantFromUrl()) {
      useTenantStore.getState().clearTenant();
    }
  }
}));
