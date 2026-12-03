import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { INACTIVITY_LIMIT_MS } from '../utils/constants';
import { withTenantParam } from '../utils/tenantUrl';

// Eventos de actividad del usuario. 'scroll' no burbujea → capture: true
// para que los scrolls de cualquier elemento interno también cuenten.
const ACTIVITY_EVENTS = ['mousedown', 'keydown', 'touchstart', 'scroll'] as const;

// Cierre de sesión automático tras INACTIVITY_LIMIT_MS sin actividad.
// Sólo corre con sesión abierta (browse público sin login no tiene timer).
// El destino del navigate refleja el logout explícito de cada surface:
// ruta de panel (/admin, panel /r con sesión reseller) → /login (igual que
// AdminLayout/ResellerLayout), surface de cliente → / preservando ?v=
// (igual que UserMenu). La ruta se lee ANTES del logout porque al cerrar
// sesión ProtectedRoute/ResellerProtectedRoute ya navegan solos.
export const useInactivityLogout = (): void => {
  const user = useAuthStore((state) => state.user);
  const navigate = useNavigate();
  const location = useLocation();
  // Refs para no meter navigate/location en deps del effect: si su
  // identidad cambiara (o cambia la ruta), el effect se re-ejecutaría y
  // REINICIARÍA el timer en cada render — el logout por inactividad nunca
  // dispararía.
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  const locationRef = useRef(location);
  locationRef.current = location;

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!user) {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    const resetTimer = () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(handleTimeout, INACTIVITY_LIMIT_MS);
    };

    const handleTimeout = () => {
      timerRef.current = null;
      void (async () => {
        const state = useAuthStore.getState();
        // Sesión ya cerrada por otra vía entre el tick y acá: no navegar.
        if (!state.user) return;

        // Captura ANTES del logout: con la sesión tirada, ProtectedRoute ya
        // habría reescrito la ruta y no sabríamos desde dónde salimos.
        const pathname = locationRef.current.pathname;
        // /r/<token> es un share link público: un cliente logueado mirándolo
        // no está en el panel reseller → sólo el rol reseller cuenta como panel.
        const onPanelRoute =
          pathname.startsWith('/admin') ||
          (pathname.startsWith('/r') && state.role === 'reseller');

        try {
          await state.logout();
        } catch (error) {
          // Logout falló (p. ej. red): el usuario sigue logueado → rearmar
          // el timer para reintentar en el próximo ciclo, no perder el guard.
          console.error('Inactivity logout failed:', error);
          resetTimer();
          return;
        }

        navigateRef.current(onPanelRoute ? '/login' : withTenantParam('/'));
      })();
    };

    const handleVisibility = () => {
      // Sólo al volver a la pestaña cuenta como actividad: volver de otra
      // app es "el usuario regresó". Al ocultarse NO se resetea (el timer
      // sigue corriendo en background — browsers lo tientan a ~1/min, fino
      // para un límite de 30 min).
      if (document.visibilityState === 'visible') resetTimer();
    };

    resetTimer();
    ACTIVITY_EVENTS.forEach((event) => {
      window.addEventListener(event, resetTimer, { capture: true, passive: true });
    });
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      ACTIVITY_EVENTS.forEach((event) => {
        window.removeEventListener(event, resetTimer, { capture: true });
      });
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [user]);
};
