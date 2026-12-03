import { useTenantStore } from '../store/tenantStore';
import { detectTenantFromUrl } from '../services/tenant';
import { buildStorePath, isStorePath, storeRoute } from './storePaths';

// La URL manda también mientras el store todavía está cambiando de tienda.
export const currentTenantId = (): string | null => {
  return detectTenantFromUrl() || useTenantStore.getState().tenant?.id || null;
};

// Compatibility name: storefront callers now emit canonical paths.
// Sin tenant activo devuelve el path sin tocar (apex/marketing).
export const withTenantParam = (path: string): string => {
  const tenantId = currentTenantId();
  if (!tenantId) return path;

  const pathname = path.split(/[?#]/)[0];
  // Panel routes are not storefront paths. Keep their legacy tenant selector.
  if (!isStorePath(pathname) && !storeRoute(pathname)) {
    if (!/^\/r(?:\/|$)/.test(pathname)) return path;
    const url = new URL(path, window.location.origin);
    if (!url.searchParams.has('v') && !url.searchParams.has('tenant')) url.searchParams.set('v', tenantId);
    return `${url.pathname}${url.search}${url.hash}`;
  }
  return buildStorePath(tenantId, path);
};
