import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useTenantStore, usePublicServiceStore } from '../store/tenantStore';
import { APP_ORIGIN } from '../utils/originGuard';
import { buildStorePath, storeRoute } from '../utils/storePaths';
import { detectTenantFromUrl } from '../services/tenant';

const LANDING_TITLE = 'EJ STREAM';
const LANDING_DESCRIPTION = 'Conocé EJ STREAM y explorá las tiendas de servicios digitales.';

// One owner for route metadata, including loading/error transitions. Do not use
// the visitor's Host, provider queries or private customer/payment data in SEO.
export default function PublicMetadata() {
  const { pathname, search, key } = useLocation();
  const { tenant, loading, error } = useTenantStore();
  const service = usePublicServiceStore(state => state.current);
  useEffect(() => {
    const route = storeRoute(pathname);
    const resolved = route?.slug && tenant?.id === route.slug && !loading && !error;
    const params = new URLSearchParams(search);
    const landing = pathname === '/' && !params.has('v') && !params.has('tenant') && !detectTenantFromUrl();
    let canonicalPath: string | null = null;
    const product = !!route && /^\/servicio\/[^/]+$/.test(route.path);
    const serviceReady = service?.locationKey === key && service.pathname === pathname
      && service.tenantId === route?.slug && service.status === 'ready';
    if (resolved && (route.path === '/' || (product && serviceReady))) {
      try { canonicalPath = buildStorePath(route.slug!, route.path); } catch { /* malformed URL: noindex */ }
    }
    const publicStore = canonicalPath !== null;
    const name = resolved ? tenant.name || 'Tienda' : '';
    document.title = resolved && (!product || serviceReady)
      ? `${route.path.startsWith('/servicio/') ? 'Servicio | ' : ''}${name} - Servicios Digitales`
      : route ? `${product ? 'Servicio' : 'Tienda'} no disponible | EJ STREAM` : LANDING_TITLE;
    const setMeta = (key: string, value: string) => {
      const nodes = Array.from(document.head.querySelectorAll<HTMLMetaElement>(`meta[name="${key}"]`));
      const node = nodes.shift() || document.head.appendChild(document.createElement('meta'));
      nodes.forEach(duplicate => duplicate.remove());
      node.name = key; node.content = value;
    };
    setMeta('description', resolved ? `Explorá el catálogo de servicios digitales de ${name}.` : LANDING_DESCRIPTION);
    setMeta('robots', landing || publicStore ? 'index, follow' : 'noindex, follow');
    document.head.querySelectorAll('link[rel="canonical"]').forEach(node => node.remove());
    if (landing || publicStore) {
      const canonical = document.createElement('link');
      canonical.rel = 'canonical';
      canonical.href = APP_ORIGIN + (canonicalPath || '/');
      document.head.appendChild(canonical);
    }
    return () => {
      document.head.querySelectorAll('link[rel="canonical"]').forEach(node => node.remove());
      document.title = LANDING_TITLE;
      setMeta('description', LANDING_DESCRIPTION);
      setMeta('robots', 'noindex, follow');
    };
  }, [pathname, search, key, tenant, loading, error, service]);
  return null;
}
