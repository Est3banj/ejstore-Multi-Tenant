import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import HistorialRecargas from '../pages/recargas/HistorialRecargas';

const fixture = vi.hoisted(() => ({
  tenant: { id: 'synthetic-store', whatsappNumber: '' },
  auth: { user: { uid: 'synthetic-user' }, role: 'client', initialized: true, loading: false },
}));
vi.mock('../store/tenantStore', () => ({ useTenantStore: (selector: (state: typeof fixture) => unknown) => selector(fixture) }));
vi.mock('../store/authStore', () => ({ useAuthStore: () => fixture.auth }));
vi.mock('../services/apiClient', () => ({ customCallable: vi.fn(), customAdminCallable: vi.fn() }));
vi.mock('../services/marketplace', () => ({
  getRechargeHistory: vi.fn(async () => ({ success: true, recharges: [{ id: 'synthetic-recharge', userId: 'synthetic-user', tenantId: 'synthetic-store', status: 'pending', amount: 10000, customerName: 'Synthetic customer', customerPhone: '573111111111', createdAt: null, processedAt: null }] })),
  checkRechargePayment: vi.fn(async () => ({ found: false, message: 'No se encontró el pago.' })),
}));

afterEach(() => vi.restoreAllMocks());

describe('recharge support destination', () => {
  it.each(['', '+57 300 000 0000'])('uses only the store contact, never the customer phone or a sample fallback (%s)', async phone => {
    fixture.tenant.whatsappNumber = phone;
    window.history.replaceState({}, '', '/historial-recargas');
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    render(<HistorialRecargas />);
    fireEvent.click(await screen.findByRole('button', { name: 'Verificar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Buscar pago' }));
    const contact = await screen.findByRole('button', { name: phone ? 'Contactar por WhatsApp' : 'WhatsApp no disponible' });
    fireEvent.click(contact);
    if (phone) {
      expect(open).toHaveBeenCalledWith(expect.stringMatching(/^https:\/\/wa\.me\/573000000000\?text=/), '_blank');
    } else {
      expect(contact).toBeDisabled();
      expect(open).not.toHaveBeenCalled();
    }
  });
});
