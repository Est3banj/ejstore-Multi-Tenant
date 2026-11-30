import { describe, it, expect, afterEach } from 'vitest';
import { detectTenantFromUrl, tenantSubdomainFromHostname } from './tenant';

describe('tenantSubdomainFromHostname — detección por hostname (pura)', () => {
  it('subdominio de tienda → slug del tenant', () => {
    expect(tenantSubdomainFromHostname('mitienda.ejstreaming.shop')).toBe('mitienda');
    expect(tenantSubdomainFromHostname('store-abc.ejstreaming.shop')).toBe('store-abc');
  });

  it("excluye 'admin' — admin.ejstreaming.shop NO es un tenant (origin del panel)", () => {
    // Sin esta exclusión el panel admin intentaría cargar una tienda 'admin'
    // inexistente cada vez que se visita admin.ejstreaming.shop.
    expect(tenantSubdomainFromHostname('admin.ejstreaming.shop')).toBeNull();
  });

  it("excluye 'www' y 'ejstore-web' (comportamiento previo)", () => {
    expect(tenantSubdomainFromHostname('www.ejstreaming.shop')).toBeNull();
    expect(tenantSubdomainFromHostname('ejstore-web.web.app')).toBeNull();
  });

  it('apex (2 partes) y localhost → null', () => {
    expect(tenantSubdomainFromHostname('ejstreaming.shop')).toBeNull();
    expect(tenantSubdomainFromHostname('localhost')).toBeNull();
    expect(tenantSubdomainFromHostname('127.0.0.1')).toBeNull();
  });
});

describe('detectTenantFromUrl — precedencia de params sobre hostname', () => {
  const originalUrl = window.location.href;

  afterEach(() => {
    window.history.pushState({}, '', originalUrl);
  });

  it('?v= gana sobre el hostname (aunque sea el host admin)', () => {
    window.history.pushState({}, '', '/admin/dashboard?v=StoreA');
    expect(detectTenantFromUrl()).toBe('StoreA');
  });

  it('?tenant= gana sobre el hostname', () => {
    window.history.pushState({}, '', '/?tenant=StoreB');
    expect(detectTenantFromUrl()).toBe('StoreB');
  });

  it('sin params, en localhost → null (no hay subdominio que leer)', () => {
    window.history.pushState({}, '', '/mis-servicios');
    expect(detectTenantFromUrl()).toBeNull();
  });
});
