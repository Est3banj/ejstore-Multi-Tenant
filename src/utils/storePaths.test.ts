import { describe, expect, it } from 'vitest';
import { buildStorePath, legacyStoreRedirect, storeLoginReturn, storeRoute } from './storePaths';
import { detectTenantFromUrl } from '../services/tenant';

describe('store paths and untrusted legacy URLs', () => {
  it('path wins over conflicting selectors; v wins over tenant', () => {
    window.history.replaceState({}, '', '/tienda/%65j/servicio/netflix?v=other&tenant=third');
    expect(detectTenantFromUrl()).toBe('ej');
    window.history.replaceState({}, '', '/?v=ej&tenant=other');
    expect(detectTenantFromUrl()).toBe('ej');
    window.history.replaceState({}, '', '/?tenant=other');
    expect(detectTenantFromUrl()).toBe('other');
  });
  it.each(['%2Fetc', '%252fetc', '%00', '%5cfoo', '%E0%A4%A', ''])('rejects malformed slug %s without query fallback', slug => {
    window.history.replaceState({}, '', `/tienda/${slug}?v=ej`);
    expect(storeRoute(window.location.pathname)?.slug).toBeNull();
    expect(detectTenantFromUrl()).toBeNull();
  });
  it.each(['..', '%2e%2e'])('rejects raw dot slug %s before browser URL normalization', slug => {
    expect(storeRoute(`/tienda/${slug}`)?.slug).toBeNull();
    expect(() => buildStorePath('ej', `/tienda/${slug}`)).toThrow();
  });
  it.each(['/', '/servicio/netflix', '/mis-servicios', '/historial-recargas', '/compra-exitosa/p1'])('legacy %s retains payment, filter, notification and hash data', path => {
    const target = legacyStoreRedirect(path, '?v=ej&tenant=wrong&id=TX_1&wompi_ref=R1&status=APPROVED&recarga=1&filter=a%26b', '#detalle', 'ej')!;
    const url = new URL(target, 'https://ejstreaming.shop');
    expect(url.pathname).toBe(`/tienda/ej${path === '/' ? '' : path}`);
    expect([...url.searchParams]).toEqual([['id', 'TX_1'], ['wompi_ref', 'R1'], ['status', 'APPROVED'], ['recarga', '1'], ['filter', 'a&b']]);
    expect(url.hash).toBe('#detalle');
    expect(legacyStoreRedirect(url.pathname, url.search, url.hash, 'ej')).toBeNull();
  });
  it.each(['/admin/dashboard', '/r/dashboard', '/r/ABC', '/api/getTenant', '/login'])('does not rewrite independent route %s', path => {
    expect(legacyStoreRedirect(path, '?v=ej', '', 'ej')).toBeNull();
  });
  it.each(['//evil.invalid', '/\\evil.invalid', '/../../admin', '/%2e%2e/admin', 'https://evil.invalid', '/servicio/a%2fb'])('rejects target injection %s', path => {
    expect(() => buildStorePath('ej', path)).toThrow();
  });
  it('login return retains same-store payment context and rejects external/foreign-store returns', () => {
    const target = '/tienda/ej/historial-recargas?wompi_ref=R1&id=T1#pago';
    expect(storeLoginReturn('ej', `?returnTo=${encodeURIComponent(target)}`)).toBe(target);
    for (const value of ['https://evil.invalid', '//evil.invalid', '/tienda/other/mis-servicios', '/tienda/ej/../../admin']) {
      expect(storeLoginReturn('ej', `?returnTo=${encodeURIComponent(value)}`)).toBe('/tienda/ej');
    }
  });
});
