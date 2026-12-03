import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LandingPage from '../pages/LandingPage';
import NoTenantPage from '../components/NoTenantPage';
import { getTenantById } from '../services/tenant';

vi.mock('../services/tenant', () => ({ getFeaturedTenants: vi.fn(async () => []), getTenantById: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('production contact and missing-store copy', () => {
  it('does not suggest sample store URLs on an invalid link', () => {
    render(<NoTenantPage />);
    expect(screen.queryByText(/micromercado|mitienda|Prueba alguna/)).toBeNull();
    expect(screen.getByRole('link', { name: 'Volver al inicio' })).toHaveAttribute('href', '/');
  });

  it.each([false, true])('only offers configured contact destinations (configured: %s)', async configured => {
    vi.mocked(getTenantById).mockResolvedValue(configured ? { id: 'ej', name: 'Synthetic store', whatsappNumber: '+57 300 000 0000' } : null);
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const { container } = render(<LandingPage />);
    await waitFor(() => expect(getTenantById).toHaveBeenCalledWith('ej'));
    fireEvent.click(within(container.querySelector('#planes')!).getByRole('button', { name: 'Quiero mi tienda' }));
    fireEvent.change(screen.getByPlaceholderText('Ej: Juan Pérez'), { target: { value: 'Synthetic customer' } });
    fireEvent.change(screen.getByPlaceholderText('ejemplo@correo.com'), { target: { value: 'customer@example.invalid' } });
    const whatsapp = screen.getByRole('button', { name: 'Enviar por WhatsApp' });
    expect(screen.getByRole('button', { name: 'Enviar por Correo' })).toBeDisabled();
    if (configured) {
      expect(whatsapp).toBeEnabled();
      fireEvent.click(whatsapp);
      expect(open).toHaveBeenCalledWith(expect.stringMatching(/^https:\/\/wa\.me\/573000000000\?text=/), '_blank');
    } else {
      expect(whatsapp).toBeDisabled();
      fireEvent.click(whatsapp);
      expect(open).not.toHaveBeenCalled();
      expect(screen.getByText(/Los canales de contacto no están disponibles/)).toBeInTheDocument();
    }
    expect(screen.queryByText('Video próximamente')).toBeNull();
  });
});
