import { describe, it, expect } from 'vitest';
import {
  APP_ORIGIN,
  ADMIN_ORIGIN,
  isAppHostname,
  isAdminHostname,
  adminPanelRedirectTarget,
  customerSurfaceRedirectTarget,
} from './originGuard';

describe('isAppHostname / isAdminHostname', () => {
  it('matchea apex y subdominios del dominio de producción', () => {
    expect(isAppHostname('ejstreaming.shop')).toBe(true);
    expect(isAppHostname('www.ejstreaming.shop')).toBe(true);
    expect(isAppHostname('mitienda.ejstreaming.shop')).toBe(true);
    expect(isAppHostname('admin.ejstreaming.shop')).toBe(true);
  });

  it('NO matchea dev ni dominios default de Hosting', () => {
    expect(isAppHostname('localhost')).toBe(false);
    expect(isAppHostname('127.0.0.1')).toBe(false);
    expect(isAppHostname('ejstore-web.web.app')).toBe(false);
    expect(isAppHostname('ejstore-web.firebaseapp.com')).toBe(false);
    // Dominio parecido pero ajeno
    expect(isAppHostname('evilejstreaming.shop')).toBe(false);
    expect(isAppHostname('ejstreaming.shop.evil.com')).toBe(false);
  });

  it('isAdminHostname sólo el host admin exacto', () => {
    expect(isAdminHostname('admin.ejstreaming.shop')).toBe(true);
    expect(isAdminHostname('ejstreaming.shop')).toBe(false);
    expect(isAdminHostname('www.ejstreaming.shop')).toBe(false);
    expect(isAdminHostname('mitienda.ejstreaming.shop')).toBe(false);
    // Subdominio "admin" de otro dominio no cuenta
    expect(isAdminHostname('admin.otro.shop')).toBe(false);
    // Prefijo falso
    expect(isAdminHostname('adminx.ejstreaming.shop')).toBe(false);
  });
});

describe('adminPanelRedirectTarget — rutas /admin fuera del origin admin', () => {
  it('apex → admin subdomain preservando path y query', () => {
    expect(
      adminPanelRedirectTarget('ejstreaming.shop', '/admin/dashboard', '?v=StoreA')
    ).toBe('https://admin.ejstreaming.shop/admin/dashboard?v=StoreA');
  });

  it('www y subdominio de tienda también redirigen', () => {
    expect(adminPanelRedirectTarget('www.ejstreaming.shop', '/admin/clientes', '')).toBe(
      'https://admin.ejstreaming.shop/admin/clientes'
    );
    expect(adminPanelRedirectTarget('mitienda.ejstreaming.shop', '/admin', '')).toBe(
      'https://admin.ejstreaming.shop/admin'
    );
  });

  it('ya en el origin admin → null (no loop)', () => {
    expect(
      adminPanelRedirectTarget('admin.ejstreaming.shop', '/admin/dashboard', '')
    ).toBeNull();
  });

  it('localhost y hosting default → null (dev sin redirect)', () => {
    expect(adminPanelRedirectTarget('localhost', '/admin/dashboard', '')).toBeNull();
    expect(adminPanelRedirectTarget('127.0.0.1', '/admin/dashboard', '')).toBeNull();
    expect(adminPanelRedirectTarget('ejstore-web.web.app', '/admin/dashboard', '')).toBeNull();
  });

  it('path que no es /admin → null', () => {
    expect(adminPanelRedirectTarget('ejstreaming.shop', '/mis-servicios', '')).toBeNull();
    expect(adminPanelRedirectTarget('ejstreaming.shop', '/login', '')).toBeNull();
  });
});

describe('customerSurfaceRedirectTarget — surface cliente desde el origin admin', () => {
  it('admin origin → apex preservando path y query', () => {
    expect(
      customerSurfaceRedirectTarget('admin.ejstreaming.shop', '/mis-servicios', '?v=StoreA')
    ).toBe('https://ejstreaming.shop/mis-servicios?v=StoreA');
    expect(customerSurfaceRedirectTarget('admin.ejstreaming.shop', '/', '')).toBe(
      'https://ejstreaming.shop/'
    );
  });

  it('cualquier otro origin → null', () => {
    expect(customerSurfaceRedirectTarget('ejstreaming.shop', '/', '')).toBeNull();
    expect(customerSurfaceRedirectTarget('www.ejstreaming.shop', '/', '')).toBeNull();
    expect(customerSurfaceRedirectTarget('mitienda.ejstreaming.shop', '/', '')).toBeNull();
    expect(customerSurfaceRedirectTarget('localhost', '/', '')).toBeNull();
    expect(customerSurfaceRedirectTarget('ejstore-web.web.app', '/', '')).toBeNull();
  });
});

describe('constantes de origin', () => {
  it('los dos origins canónicos', () => {
    expect(APP_ORIGIN).toBe('https://ejstreaming.shop');
    expect(ADMIN_ORIGIN).toBe('https://admin.ejstreaming.shop');
  });
});

describe('canonical redirect boundary', () => {
  it.each(['//evil.invalid/a', '/\\evil.invalid', 'https://evil.invalid/', 'javascript:alert(1)', '/a\n', '/a?next=x', '/a#x'])('rejects malformed customer path %j', (path) => {
    expect(customerSurfaceRedirectTarget('admin.ejstreaming.shop', path, '')).toBeNull();
  });

  it.each(['https://evil.invalid', '#fragment', '?a=1\r\n', '?a=1#fragment'])('rejects malformed query %j', (query) => {
    expect(adminPanelRedirectTarget('ejstreaming.shop', '/admin', query)).toBeNull();
    expect(customerSurfaceRedirectTarget('admin.ejstreaming.shop', '/', query)).toBeNull();
  });

  it('preserves tenant, encoded return path and financial reference exactly', () => {
    const query = '?v=StoreA&reference=order%2F42&transaction_id=tx-1&return=%2Fcheckout%3Fa%3D1&next=https%3A%2F%2Fevil.invalid';
    expect(adminPanelRedirectTarget('ejstreaming.shop', '/admin/orders', query)).toBe(`${ADMIN_ORIGIN}/admin/orders${query}`);
    expect(customerSurfaceRedirectTarget('admin.ejstreaming.shop', '/checkout/%2Fcomplete', query)).toBe(`${APP_ORIGIN}/checkout/%2Fcomplete${query}`);
  });

  it.each(['ejstreaming.shop.evil.invalid', 'evil-ejstreaming.shop', 'ejstreaming.shop@evil.invalid', 'https://ejstreaming.shop'])('rejects malicious source hostname %j', (host) => {
    expect(adminPanelRedirectTarget(host, '/admin', '')).toBeNull();
    expect(customerSurfaceRedirectTarget(host, '/', '')).toBeNull();
  });
});
