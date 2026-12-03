import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AdminOriginGuard, CustomerOriginGuard } from '../components/OriginGuards';
import {
  adminPanelRedirectTarget,
  customerSurfaceRedirectTarget,
} from '../utils/originGuard';

// La lógica de targets vive testeada a fondo en originGuard.test.ts (pura).
// Acá se testea el glue del componente: target null → renderiza children
// (localhost/dev, el caso real de esta suite); target non-null → no pinta
// NADA del surface en el origin equivocado (el replace lo dispara el browser).
vi.mock('../utils/originGuard', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../utils/originGuard')>();
  return {
    ...actual,
    adminPanelRedirectTarget: vi.fn(actual.adminPanelRedirectTarget),
    customerSurfaceRedirectTarget: vi.fn(actual.customerSurfaceRedirectTarget),
  };
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe('OriginGuards en dev (localhost)', () => {
  it('AdminOriginGuard renderiza children sin redirigir', () => {
    render(
      <AdminOriginGuard>
        <div>admin-ui</div>
      </AdminOriginGuard>
    );
    expect(screen.getByText('admin-ui')).toBeInTheDocument();
    // Evaluó el target con la location real (localhost → null → children)
    expect(adminPanelRedirectTarget).toHaveBeenCalledWith(
      window.location.hostname,
      window.location.pathname,
      window.location.search
    );
  });

  it('CustomerOriginGuard renderiza children sin redirigir', () => {
    render(
      <CustomerOriginGuard>
        <div>store-ui</div>
      </CustomerOriginGuard>
    );
    expect(screen.getByText('store-ui')).toBeInTheDocument();
    expect(customerSurfaceRedirectTarget).toHaveBeenCalledWith(
      window.location.hostname,
      window.location.pathname,
      window.location.search
    );
  });
});

describe('OriginGuards con target de redirect (origin equivocado)', () => {
  it.each(['https://evil.invalid/', 'http://ejstreaming.shop/', 'https://user:pass@ejstreaming.shop/', 'https://ejstreaming.shop.evil.invalid/'])('rejects a customer target outside the exact HTTPS origin: %s', (target) => {
    vi.mocked(customerSurfaceRedirectTarget).mockReturnValueOnce(target);
    render(<CustomerOriginGuard><div>store-ui</div></CustomerOriginGuard>);
    expect(screen.getByText('store-ui')).toBeInTheDocument();
  });

  it.each(['https://evil.invalid/admin', 'http://admin.ejstreaming.shop/admin', 'https://user:pass@admin.ejstreaming.shop/admin'])('rejects an admin target outside the exact HTTPS origin: %s', (target) => {
    vi.mocked(adminPanelRedirectTarget).mockReturnValueOnce(target);
    render(<AdminOriginGuard><div>admin-ui</div></AdminOriginGuard>);
    expect(screen.getByText('admin-ui')).toBeInTheDocument();
  });
  it('AdminOriginGuard con target → no renderiza children (se va al origin admin)', () => {
    vi.mocked(adminPanelRedirectTarget).mockReturnValueOnce(
      'https://admin.ejstreaming.shop/admin/dashboard'
    );

    render(
      <AdminOriginGuard>
        <div>admin-ui</div>
      </AdminOriginGuard>
    );

    // window.location.replace no navega en jsdom, pero el guard YA no pinta
    // nada del surface en el origin equivocado.
    expect(screen.queryByText('admin-ui')).toBeNull();
    expect(adminPanelRedirectTarget).toHaveBeenCalledWith(
      window.location.hostname,
      window.location.pathname,
      window.location.search
    );
  });

  it('CustomerOriginGuard con target → no renderiza children (se va al apex)', () => {
    vi.mocked(customerSurfaceRedirectTarget).mockReturnValueOnce(
      'https://ejstreaming.shop/mis-servicios'
    );

    render(
      <CustomerOriginGuard>
        <div>store-ui</div>
      </CustomerOriginGuard>
    );

    expect(screen.queryByText('store-ui')).toBeNull();
    expect(customerSurfaceRedirectTarget).toHaveBeenCalledWith(
      window.location.hostname,
      window.location.pathname,
      window.location.search
    );
  });
});
