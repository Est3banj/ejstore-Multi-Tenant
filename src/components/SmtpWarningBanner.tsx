import { Link } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { useSmtpConfig } from '../hooks/useQueries';

/**
 * Amber onboarding banner: el tenant NO tiene SMTP de notificaciones configurado.
 * Sólo admins/superadmins CON tenant scope (superadmin sin tenantId → query
 * deshabilitada → sin banner). Resellers/customers nunca montan AdminLayout,
 * pero el gate de rol es defensa en profundidad.
 */
const SmtpWarningBanner = (): JSX.Element | null => {
  const { isAdmin, role, userTenantId } = useAuthStore();
  const { data, isLoading, isError } = useSmtpConfig();

  const hasRole = role === 'admin' || role === 'superadmin';
  const hasTenantScope = !!userTenantId;
  const enabled = isAdmin && hasRole && hasTenantScope;

  if (!enabled || isLoading) return null;

  const configured = !isError && !!data && !!data.host;
  if (configured) return null;

  return (
    <div
      data-testid="smtp-warning-banner"
      role="status"
      className="mx-4 md:mx-6 mt-4 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200"
    >
      ⚠️ Tu tienda no tiene correo de notificaciones configurado — los clientes no recibirán notificaciones.{' '}
      <Link to="/admin/settings" className="font-semibold underline hover:text-amber-100">
        Configuralo en Configuración SMTP.
      </Link>
    </div>
  );
};

export default SmtpWarningBanner;
