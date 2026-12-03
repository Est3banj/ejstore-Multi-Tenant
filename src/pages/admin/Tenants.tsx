import { useState, useEffect } from 'react';
import { collection, getDocs, doc, query, orderBy, updateDoc } from 'firebase/firestore';
import { db } from '../../services/firebase';
import { customCallable } from '../../services/apiClient';
import { Plus, ExternalLink, Loader2, Star, Search, Store, X, Loader } from 'lucide-react';
import { motion } from 'framer-motion';
import { buildStorePath } from '../../utils/storePaths';
import { APP_ORIGIN } from '../../utils/originGuard';

interface Tenant {
  id: string;
  name: string;
  subdomain: string;
  logoUrl?: string;
  primaryColor?: string;
  whatsappNumber?: string;
  contactEmail?: string;
  isFeatured?: boolean;
}

const SUBDOMAIN_RE = /^[a-z0-9-]+$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const storefrontUrl = (id: string) => APP_ORIGIN + buildStorePath(id);

const emptyTenantForm = () => ({
  name: '',
  subdomain: '',
  primaryColor: '#E50914',
  whatsappNumber: '',
  contactEmail: '',
});

const validateTenantForm = (form: ReturnType<typeof emptyTenantForm>): string | null => {
  const name = form.name.trim();
  const subdomain = form.subdomain.trim();
  if (!name) return 'El nombre es requerido';
  if (!subdomain) return 'El subdomain es requerido';
  if (subdomain.length < 3) return 'El subdomain debe tener al menos 3 caracteres';
  if (!SUBDOMAIN_RE.test(subdomain)) {
    return 'El subdomain solo puede contener letras minúsculas, números y guiones';
  }
  if (subdomain.startsWith('-') || subdomain.endsWith('-')) {
    return 'El subdomain no puede empezar ni terminar con guion';
  }
  const contactEmail = form.contactEmail.trim();
  if (contactEmail && !EMAIL_RE.test(contactEmail)) {
    return 'El formato del email de contacto no es válido';
  }
  return null;
};

const tenantErrorMessage = (err: unknown): string => {
  const code = (err as { code?: string })?.code?.replace(/^functions\//, '') || '';
  const message = (err as { message?: string })?.message || '';
  if (code === 'already-exists') return 'Ese subdomain ya existe';
  if (code === 'permission-denied') return 'Solo el superadmin puede crear tiendas';
  if (code === 'invalid-argument') return message || 'Datos inválidos';
  return message || 'Error al crear la tienda';
};

const Tenants = (): JSX.Element => {
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [togglingIds, setTogglingIds] = useState<string[]>([]);
  const [searchTerm, setSearchTerm] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [form, setForm] = useState(emptyTenantForm());

  const showToast = (type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4000);
  };

  useEffect(() => {
    loadTenants();
  }, []);

  const loadTenants = async () => {
    try {
      setLoading(true);
      const q = query(collection(db, 'tenants'), orderBy('name'));
      const snapshot = await getDocs(q);
      
      const data: Tenant[] = [];
      snapshot.forEach((doc) => {
        data.push({ id: doc.id, ...doc.data() } as Tenant);
      });
      
      setTenants(data);
    } catch (err) {
      console.error('Error loading tenants:', err);
      setError('Error al cargar tiendas');
    } finally {
      setLoading(false);
    }
  };

  const openTenant = (tenantId: string) => {
    window.open(storefrontUrl(tenantId), '_blank', 'noopener,noreferrer');
  };

  const openCreate = () => {
    setFormError(null);
    setForm(emptyTenantForm());
    setCreateOpen(true);
  };

  const handleCreate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const validationError = validateTenantForm(form);
    if (validationError) {
      setFormError(validationError);
      return;
    }
    setFormError(null);
    setCreating(true);
    const payload = {
      name: form.name.trim(),
      subdomain: form.subdomain.trim(),
      primaryColor: form.primaryColor,
      whatsappNumber: form.whatsappNumber.trim(),
      contactEmail: form.contactEmail.trim(),
    };
    try {
      await customCallable('createTenant', payload);
      setTenants((prev) => [...prev, { id: payload.subdomain, ...payload, isFeatured: false }]);
      setCreateOpen(false);
      setForm(emptyTenantForm());
      showToast('success', `Tienda creada. URL: ${storefrontUrl(payload.subdomain)}`);
    } catch (err) {
      setFormError(tenantErrorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  const toggleFeatured = async (tenantId: string) => {
    const tenant = tenants.find(t => t.id === tenantId);
    if (!tenant) return;

    const newVal = !tenant.isFeatured;

    setTenants(prev => prev.map(t =>
      t.id === tenantId ? { ...t, isFeatured: newVal } : t
    ));
    setTogglingIds(prev => [...prev, tenantId]);

    try {
      await updateDoc(doc(db, 'tenants', tenantId), { isFeatured: newVal });
    } catch (err) {
      console.error('Error toggling featured:', err);
      setTenants(prev => prev.map(t =>
        t.id === tenantId ? { ...t, isFeatured: !newVal } : t
      ));
      setError('Error al actualizar tienda destacada');
    } finally {
      setTogglingIds(prev => prev.filter(id => id !== tenantId));
    }
  };

  const filteredTenants = tenants.filter(t => {
    if (!searchTerm.trim()) return true;
    const q = searchTerm.toLowerCase().trim();
    return (
      t.name.toLowerCase().includes(q) ||
      t.subdomain.toLowerCase().includes(q) ||
      (t.whatsappNumber || '').replace(/[\s+]/g, '').includes(q.replace(/[\s+]/g, '')) ||
      (t.contactEmail || '').toLowerCase().includes(q) ||
      t.id.toLowerCase().includes(q) ||
      (t.isFeatured && 'destacada'.includes(q))
    );
  });

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="animate-spin text-primary-500" size={40} />
      </div>
    );
  }

  return (
    <div className="p-8">
      {toast && (
        <div
          className={`fixed top-4 right-4 z-50 px-4 py-3 rounded-lg shadow-lg flex items-center gap-2 text-sm ${
            toast.type === 'success' ? 'bg-green-600 text-white' : 'bg-red-600 text-white'
          }`}
        >
          {toast.message}
        </div>
      )}

      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8">
        <h1 className="text-4xl font-bold gradient-text">Gestión de Tiendas</h1>
        <button
          onClick={openCreate}
          className="btn-primary flex items-center space-x-2 shrink-0"
        >
          <Plus size={20} />
          <span>Nueva Tienda</span>
        </button>
      </div>

      {error && (
        <div className="mb-4 p-4 bg-red-500/20 border border-red-500 text-red-400 rounded-lg flex items-center justify-between">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="text-red-400 hover:text-red-300">✕</button>
        </div>
      )}

      {/* Buscador */}
      <div className="relative mb-6 max-w-md">
        <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30" />
        <input
          type="text"
          value={searchTerm}
          onChange={e => setSearchTerm(e.target.value)}
          placeholder="Buscar tienda por nombre, subdominio, teléfono..."
          className="w-full pl-10 pr-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder-white/30 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent transition-all"
        />
        {searchTerm && (
          <button
            onClick={() => setSearchTerm('')}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-white/30 hover:text-white/50"
          >
            ✕
          </button>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-64">
          <Loader2 className="animate-spin text-primary-500" size={40} />
        </div>
      ) : filteredTenants.length === 0 ? (
        <div className="text-center py-12 text-white/50">
          {searchTerm ? (
            <>
              <Search size={40} className="mx-auto mb-4 opacity-30" />
              <p>No se encontraron tiendas para &quot;<span className="text-white/70">{searchTerm}</span>&quot;</p>
              <button onClick={() => setSearchTerm('')} className="text-primary-400 hover:text-primary-300 text-sm mt-2">
                Limpiar búsqueda
              </button>
            </>
          ) : (
            <>
              <Store size={40} className="mx-auto mb-4 opacity-30" />
              <p>No hay tiendas creadas</p>
              <p className="text-sm mt-1">Crea la primera con el botón «Nueva Tienda»</p>
            </>
          )}
        </div>
      ) : (
        <>
          <div className="text-sm text-white/40 mb-4">
            {filteredTenants.length} de {tenants.length} tiendas
            {searchTerm && ` (filtradas)`}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredTenants.map((tenant) => (
              <motion.div
                key={tenant.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="glass rounded-xl overflow-hidden group"
              >
                {/* Header con logo */}
                <div 
                  className="h-36 flex items-center justify-center relative overflow-hidden"
                  style={{ background: `linear-gradient(135deg, ${tenant.primaryColor || '#6366f1'}25, ${tenant.primaryColor || '#6366f1'}08)` }}
                >
                  {tenant.logoUrl ? (
                    <img
                      src={tenant.logoUrl}
                      alt={tenant.name}
                      className="w-20 h-20 object-contain rounded-xl drop-shadow-lg"
                    />
                  ) : (
                    <div className="w-20 h-20 rounded-xl flex items-center justify-center" style={{ background: `${tenant.primaryColor || '#6366f1'}30` }}>
                      <span className="text-4xl font-bold" style={{ color: tenant.primaryColor || '#6366f1' }}>
                        {tenant.name.charAt(0).toUpperCase()}
                      </span>
                    </div>
                  )}
                  {/* Badge destacado */}
                  {tenant.isFeatured && (
                    <div className="absolute top-3 right-3 px-2 py-1 bg-amber-500/20 border border-amber-500/30 rounded-full text-amber-400 text-xs font-medium flex items-center gap-1">
                      <Star size={12} className="fill-amber-400" />
                      Destacada
                    </div>
                  )}
                </div>

                {/* Body */}
                <div className="p-5">
                  <h3 className="text-xl font-bold text-white mb-1 truncate">{tenant.name}</h3>
                  <p className="text-primary-400 text-sm mb-3 font-mono">/{tenant.subdomain}</p>

                  <div className="space-y-1.5 mb-4">
                    {tenant.whatsappNumber && (
                      <p className="text-white/60 text-sm flex items-center gap-2">
                        <span className="text-white/30">📱</span>
                        {tenant.whatsappNumber}
                      </p>
                    )}
                    {tenant.contactEmail && (
                      <p className="text-white/60 text-sm flex items-center gap-2 truncate">
                        <span className="text-white/30">✉️</span>
                        {tenant.contactEmail}
                      </p>
                    )}
                    {tenant.id && (
                      <p className="text-white/30 text-xs flex items-center gap-2 font-mono truncate">
                        <span className="text-white/20">ID:</span>
                        {tenant.id}
                      </p>
                    )}
                  </div>

                  {/* Acciones */}
                  <div className="flex items-center justify-between pt-3 border-t border-white/10">
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => toggleFeatured(tenant.id)}
                        disabled={togglingIds.includes(tenant.id)}
                        className={`p-2 rounded-lg transition-colors ${
                          tenant.isFeatured
                            ? 'text-amber-400 hover:text-amber-300 hover:bg-amber-500/10'
                            : 'text-white/30 hover:text-amber-400 hover:bg-amber-500/10'
                        }`}
                        title={tenant.isFeatured ? 'Quitar destacado' : 'Destacar tienda'}
                      >
                        <Star
                          size={18}
                          className={tenant.isFeatured ? 'fill-amber-400' : ''}
                        />
                      </button>
                      <button
                        onClick={() => openTenant(tenant.id)}
                        className="flex items-center gap-1.5 px-3 py-2 text-sm text-primary-400 hover:text-primary-300 hover:bg-primary-500/10 rounded-lg transition-colors"
                      >
                        <ExternalLink size={16} />
                        Ver tienda
                      </button>
                    </div>
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        </>
      )}

      {/* Create Tenant Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4"
          onClick={() => !creating && setCreateOpen(false)}
        >
          <div
            className="glass-dark rounded-xl w-full max-w-md p-6 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-lg font-bold text-white">Nueva Tienda</h2>
              <button
                onClick={() => setCreateOpen(false)}
                disabled={creating}
                aria-label="Cerrar"
                className="text-white/50 hover:text-white p-1 disabled:opacity-50"
              >
                <X size={20} />
              </button>
            </div>

            {formError && (
              <div
                role="alert"
                className="mb-4 p-3 bg-red-500/20 border border-red-500 text-red-400 rounded-lg text-sm"
              >
                {formError}
              </div>
            )}

            <form onSubmit={handleCreate} noValidate className="space-y-4">
              <div>
                <label htmlFor="tenant-name" className="block text-sm text-white/60 mb-1">Nombre *</label>
                <input
                  id="tenant-name"
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  className="input-field"
                  placeholder="Nombre de la tienda"
                />
              </div>
              <div>
                <label htmlFor="tenant-subdomain" className="block text-sm text-white/60 mb-1">Subdomain *</label>
                <input
                  id="tenant-subdomain"
                  type="text"
                  value={form.subdomain}
                  onChange={(e) => setForm((f) => ({ ...f, subdomain: e.target.value }))}
                  className="input-field font-mono"
                  placeholder="mi-tienda"
                  autoComplete="off"
                />
                <p className="text-white/40 text-xs mt-1">
                  {form.subdomain.trim()
                    ? `La tienda quedará disponible en ${APP_ORIGIN}/tienda/${encodeURIComponent(form.subdomain.trim())}`
                    : 'Mínimo 3 caracteres: letras minúsculas, números y guiones'}
                </p>
              </div>
              <div>
                <label htmlFor="tenant-color" className="block text-sm text-white/60 mb-1">Color primario</label>
                <input
                  id="tenant-color"
                  type="color"
                  value={form.primaryColor}
                  onChange={(e) => setForm((f) => ({ ...f, primaryColor: e.target.value }))}
                  className="mt-1 w-full h-10 rounded-lg bg-white/5 border border-white/10 cursor-pointer"
                />
              </div>
              <div>
                <label htmlFor="tenant-whatsapp" className="block text-sm text-white/60 mb-1">WhatsApp (opcional)</label>
                <input
                  id="tenant-whatsapp"
                  type="text"
                  value={form.whatsappNumber}
                  onChange={(e) => setForm((f) => ({ ...f, whatsappNumber: e.target.value }))}
                  className="input-field"
                  placeholder="+57 300 000 0000"
                />
              </div>
              <div>
                <label htmlFor="tenant-contact-email" className="block text-sm text-white/60 mb-1">Email de contacto (opcional)</label>
                <input
                  id="tenant-contact-email"
                  type="email"
                  value={form.contactEmail}
                  onChange={(e) => setForm((f) => ({ ...f, contactEmail: e.target.value }))}
                  className="input-field"
                  placeholder="contacto@ejemplo.com"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  disabled={creating}
                  className="flex-1 px-4 py-2 bg-white/10 hover:bg-white/20 text-white rounded-lg transition-colors text-sm disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="flex-1 px-4 py-2 bg-primary-500 hover:bg-primary-600 text-white rounded-lg transition-colors text-sm disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {creating ? <Loader className="w-4 h-4 animate-spin" /> : <Plus size={16} />}
                  {creating ? 'Creando...' : 'Crear'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Tenants;
