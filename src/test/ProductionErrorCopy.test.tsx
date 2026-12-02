import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import RouteFallback from '../components/RouteFallback';
import ErrorBoundary from '../components/ErrorBoundary';
import { captureException } from '../services/sentry';

vi.mock('../services/sentry', () => ({ captureException: vi.fn() }));
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }));
vi.mock('../utils/tenantUrl', () => ({ withTenantParam: (path: string) => path }));

const diagnostic = 'INTERNAL: /private/server/merchant.js:42';

describe('production error copy', () => {
  beforeEach(() => {
    vi.stubEnv('DEV', false);
    vi.mocked(captureException).mockReset();
    vi.spyOn(window, 'alert').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('keeps route recovery available without exposing the error message or stack', () => {
    const retry = vi.fn();
    render(<RouteFallback error={new Error(diagnostic)} resetError={retry} />);
    expect(screen.queryByText(/Detalles técnicos|Código de error|INTERNAL|private\/server/)).toBeNull();
    expect(screen.queryByText(/equipo ha sido notificado/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(retry).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'Volver al inicio' })).toBeVisible();
  });

  it.each(['', 'synthetic-event-id'])('reports only the telemetry outcome known to the app (%s)', eventId => {
    vi.mocked(captureException).mockReturnValue(eventId);
    const error = new Error(diagnostic);
    render(<RouteFallback error={error} resetError={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Reportar error' }));
    expect(captureException).toHaveBeenCalledWith(error, expect.any(Object));
    expect(window.alert).toHaveBeenCalledWith(eventId ? 'Reporte registrado. Gracias por ayudarnos a mejorar.' : 'No pudimos registrar el reporte. Intentá de nuevo más tarde.');
  });

  it('also protects the default boundary when no custom fallback is provided', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const BrokenContent = (): never => { throw new Error(diagnostic); };
    render(<ErrorBoundary><BrokenContent /></ErrorBoundary>);
    expect(screen.getByText('No pudimos cargar este contenido. Intentá de nuevo.')).toBeVisible();
    expect(screen.queryByText(diagnostic)).toBeNull();
  });
});
