// Origenes canónicos de la app.
//
// Raíz del fix de sesión pisada: Firebase Auth guarda una sola slot de
// localStorage POR ORIGIN. Con web + panel admin en ejstreaming.shop, un
// login en la web mataba la sesión del admin (y viceversa). El panel admin
// vive en su propio origin (admin.ejstreaming.shop) y estos guards mandan
// cada surface a su origin.
//
// Sólo matchean hostnames del dominio de producción (ejstreaming.shop):
// localhost, *.web.app y *.firebaseapp.com quedan intactos (dev + dominios
// default de Hosting siguen sirviendo ambas surfaces como hasta hoy).

export const APP_ORIGIN = 'https://ejstreaming.shop';
export const ADMIN_ORIGIN = 'https://admin.ejstreaming.shop';

const APP_DOMAIN = 'ejstreaming.shop';
const ADMIN_HOST = `admin.${APP_DOMAIN}`;
const hasURLWhitespace = (value: string): boolean =>
  [...value].some(char => char.charCodeAt(0) <= 32 || char.charCodeAt(0) === 127);

// Assign URL components separately: a return path can never become an authority.
// Reject non-browser-shaped inputs rather than interpreting a second URL.
const canonicalTarget = (origin: typeof APP_ORIGIN | typeof ADMIN_ORIGIN, pathname: string, search: string): string | null => {
  if (!pathname.startsWith('/') || pathname.startsWith('//') || /[\\?#]/.test(pathname) || hasURLWhitespace(pathname)) return null;
  if ((search !== '' && !search.startsWith('?')) || search.includes('#') || hasURLWhitespace(search)) return null;
  const target = new URL(origin);
  target.pathname = pathname;
  target.search = search;
  return target.href;
};

// ejstreaming.shop o cualquier subdominio (mitienda., www., admin., …)
export const isAppHostname = (hostname: string): boolean =>
  hostname === APP_DOMAIN || hostname.endsWith(`.${APP_DOMAIN}`);

export const isAdminHostname = (hostname: string): boolean =>
  hostname === ADMIN_HOST;

// Rutas /admin servidas desde un origin de cliente (apex, www, tenant
// subdomain) → reescribe al origin admin preservando path y query.
// null = no redirigir (localhost/dev, hosting default, o ya en admin.).
export const adminPanelRedirectTarget = (
  hostname: string,
  pathname: string,
  search: string
): string | null => {
  if (!pathname.startsWith('/admin')) return null;
  if (!isAppHostname(hostname) || isAdminHostname(hostname)) return null;
  return canonicalTarget(ADMIN_ORIGIN, pathname, search);
};

// Surface de cliente servida desde el origin admin → vuelta al apex
// preservando path y query (?v= incluido).
export const customerSurfaceRedirectTarget = (
  hostname: string,
  pathname: string,
  search: string
): string | null => {
  if (!isAdminHostname(hostname)) return null;
  return canonicalTarget(APP_ORIGIN, pathname, search);
};
