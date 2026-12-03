import type { ReactNode } from 'react';
import {
  ADMIN_ORIGIN,
  APP_ORIGIN,
  adminPanelRedirectTarget,
  customerSurfaceRedirectTarget,
} from '../utils/originGuard';

interface OriginGuardProps {
  children: ReactNode;
}

// Redirect de origin COMPLETO (window.location.replace, no navigate de
// react-router): no hay estado de este árbol que preservar y el cambio de
// origin invalida igual toda la sesión en memoria. Se evalúa en render (no
// en useEffect) para que no pinte ni un frame del surface en el origin
// equivocado. Devuelve null mientras el browser se larga a la nueva URL.
//
// En dev (localhost) y dominios default de Hosting los targets son null →
// renderiza children normal, cero impacto en el flujo actual.

export const AdminOriginGuard = ({ children }: OriginGuardProps): JSX.Element | null => {
  const { hostname, pathname, search } = window.location;
  const target = adminPanelRedirectTarget(hostname, pathname, search);
  const redirect = target ? new URL(target) : null;
  if (redirect?.origin === ADMIN_ORIGIN && !redirect.username && !redirect.password) {
    window.location.replace(redirect.href);
    return null;
  }
  return <>{children}</>;
};

export const CustomerOriginGuard = ({ children }: OriginGuardProps): JSX.Element | null => {
  const { hostname, pathname, search } = window.location;
  const target = customerSurfaceRedirectTarget(hostname, pathname, search);
  const redirect = target ? new URL(target) : null;
  if (redirect?.origin === APP_ORIGIN && !redirect.username && !redirect.password) {
    window.location.replace(redirect.href);
    return null;
  }
  return <>{children}</>;
};
