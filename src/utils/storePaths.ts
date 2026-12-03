// URL context is public navigation, NEVER an authorization/membership decision.
export const validTenantSlug = (value: string): boolean => /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(value);

export function storeRoute(pathname: string): { slug: string | null; path: string } | null {
  if (!/^\/tienda(?:\/|$)/.test(pathname)) return null;
  const [, , encoded = '', ...rest] = pathname.split('/');
  try {
    const slug = decodeURIComponent(encoded);
    return { slug: validTenantSlug(slug) ? slug : null, path: `/${rest.join('/')}` };
  } catch { return { slug: null, path: '/' }; }
}

export const isStorePath = (pathname: string): boolean =>
  pathname === '/' || /^\/(?:servicio\/[^/]+|compra-exitosa\/[^/]+|mis-servicios|historial-recargas)\/?$/.test(pathname);

export const allowsSessionTenant = (pathname: string): boolean =>
  pathname === '/login' || /^\/(?:admin|r)(?:\/|$)/.test(pathname);

export function buildStorePath(tenantId: string, path = '/'): string {
  if (!validTenantSlug(tenantId)) throw new Error('Identificador de tienda inválido');
  // Reject URL normalization tricks, cross-origin targets and traversal outright.
  const pathOnly = path.split(/[?#]/)[0];
  if (!path.startsWith('/') || pathOnly.includes('\\') || Array.from(pathOnly).some(char => char.charCodeAt(0) <= 32) || path.startsWith('//') || /%2f|%5c|%2e/i.test(pathOnly)) {
    throw new Error('Ruta de tienda inválida');
  }
  const url = new URL(path, 'https://store.invalid');
  const route = storeRoute(url.pathname);
  const suffix = route ? route.path : url.pathname;
  if (!isStorePath(suffix) || pathOnly.split('/').some(part => part === '..' || part === '.')) throw new Error('Ruta de tienda inválida');
  url.searchParams.delete('v');
  url.searchParams.delete('tenant');
  return `/tienda/${encodeURIComponent(tenantId)}${suffix === '/' ? '' : suffix}${url.search}${url.hash}`;
}

export function legacyStoreRedirect(pathname: string, search: string, hash: string, tenantId: string | null): string | null {
  const route = storeRoute(pathname);
  if (route && !isStorePath(route.path)) return null;
  if (!tenantId || !validTenantSlug(tenantId) || (!route && !isStorePath(pathname)) || (route && !route.slug)) return null;
  let target: string;
  try { target = buildStorePath(tenantId, `${pathname}${search}${hash}`); } catch { return null; }
  return target === `${pathname}${search}${hash}` ? null : target;
}

export function storeLoginReturn(tenantId: string, search: string): string {
  const requested = new URLSearchParams(search).get('returnTo');
  if (requested) {
    const route = storeRoute(requested.split(/[?#]/)[0]);
    if (route?.slug === tenantId) {
      try { return buildStorePath(tenantId, requested); } catch { /* invalid target: store home */ }
    }
  }
  return buildStorePath(tenantId);
}
