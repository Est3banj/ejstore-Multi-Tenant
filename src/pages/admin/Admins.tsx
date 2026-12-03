import { useState, useEffect } from 'react';
import { collection, getDocs, query, orderBy, where } from 'firebase/firestore';
import { db } from '../../services/firebase';
import { customCallable } from '../../services/apiClient';
import { useAuthStore } from '../../store/authStore';
import { Crown, Shield, Search, Users, Calendar, UserPlus, X, Loader, Eye, EyeOff, Percent } from 'lucide-react';
import { motion } from 'framer-motion';
import type { Timestamp } from 'firebase/firestore';

interface AppUser {
  uid: string;
  email: string;
  tenantId: string;
  role: 'admin' | 'superadmin' | 'reseller';
  createdAt?: Timestamp | Date | string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const emptyAdminForm = () => ({ email: '', password: '', role: 'admin', tenantId: '' });

const validateAdminForm = (form: ReturnType<typeof emptyAdminForm>): string | null => {
  const email = form.email.trim();
  if (!email) return 'El email es requerido';
  if (!EMAIL_RE.test(email)) return 'El formato del email no es válido';
  if (!form.password) return 'La contraseña es requerida';
  if (form.password.length < 8) return 'La contraseña debe tener mínimo 8 caracteres';
  if (!form.tenantId) return 'Debes seleccionar una tienda';
  return null;
};

const adminErrorMessage = (err: unknown): string => {
  const code = (err as { code?: string })?.code?.replace(/^functions\//, '') || '';
  const message = (err as { message?: string })?.message || '';
  if (code === 'already-exists') return message || 'Ese email ya está registrado';
  if (code === 'permission-denied') return message || 'Solo el superadmin puede crear administradores';
  if (code === 'invalid-argument') return message || 'Datos inválidos';
  return message || 'Error al crear el usuario';
};

const Admins = (): JSX.Element => {
  const role = useAuthStore((s) => s.role);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [tenants, setTenants] = useState<{ id: string; name: string }[]>([]);
  const [tenantsLoading, setTenantsLoading] = useState(false);
  const [form, setForm] = useState(emptyAdminForm());

  const showToast = (type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4000);
  };

  useEffect(() => {
    loadUsers();
  }, []);

  const loadUsers = async () => {
    try {
      setLoading(true);
      const q = query(collection(db, 'users'), orderBy('email'));
      const snapshot = await getDocs(q);
      
      const data: AppUser[] = [];
      snapshot.forEach((doc) => {
        const userData = doc.data();
        if (userData.role === 'admin' || userData.role === 'superadmin' || userData.role === 'reseller') {
          data.push({ 
            uid: doc.id, 
            email: userData.email || 'Sin email',
            tenantId: userData.tenantId || 'N/A',
            role: userData.role,
            createdAt: userData.createdAt
          });
        }
      });
      
      // Superadmins primero, luego admins, ambos ordenados por email
      const sorted = data.sort((a, b) => {
        if (a.role !== b.role) return a.role === 'superadmin' ? -1 : 1;
        return a.email.localeCompare(b.email);
      });
      
      setUsers(sorted);
    } catch (err) {
      console.error('Error loading users:', err);
      setError('Error al cargar usuarios');
    } finally {
      setLoading(false);
    }
  };

  const formatDate = (timestamp: AppUser['createdAt']) => {
    if (!timestamp) return null;
    const date = typeof timestamp === 'object' && 'toDate' in timestamp ? timestamp.toDate() : new Date(timestamp);
    return date.toLocaleDateString('es-CO', { year: 'numeric', month: 'short', day: 'numeric' });
  };

  const openCreate = async () => {
    setFormError(null);
    setForm(emptyAdminForm());
    setCreateOpen(true);
    if (tenants.length > 0 || tenantsLoading) return;
    setTenantsLoading(true);
    try {
      const q = query(collection(db, 'tenants'), where('isActive', '==', true));
      const snapshot = await getDocs(q);
      const data: { id: string; name: string }[] = [];
      snapshot.forEach((doc) => {
        const tenantData = doc.data();
        data.push({ id: doc.id, name: tenantData.name || doc.id });
      });
      data.sort((a, b) => a.name.localeCompare(b.name));
      setTenants(data);
    } catch (err) {
      console.error('Error loading tenants:', err);
      setFormError('No se pudieron cargar las tiendas');
    } finally {
      setTenantsLoading(false);
    }
  };

  const handleCreate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const validationError = validateAdminForm(form);
    if (validationError) {
      setFormError(validationError);
      return;
    }
    setFormError(null);
    setCreating(true);
    const payload = {
      email: form.email.trim(),
      password: form.password,
      tenantId: form.tenantId,
      role: form.role,
    };
    try {
      const result = await customCallable<{ success: boolean; uid: string }>('createAdmin', payload);
      const newUser: AppUser = {
        uid: result.data.uid,
        email: payload.email,
        tenantId: payload.tenantId,
        role: payload.role as 'admin' | 'reseller',
        createdAt: new Date(),
      };
      setUsers((prev) => [...prev, newUser]);
      setCreateOpen(false);
      setForm(emptyAdminForm());
      showToast('success', 'Usuario creado correctamente');
    } catch (err) {
      setFormError(adminErrorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  const filteredUsers = users.filter(u => {
    if (!searchTerm.trim()) return true;
    const q = searchTerm.toLowerCase().trim();
    return (
      u.email.toLowerCase().includes(q) ||
      u.tenantId.toLowerCase().includes(q) ||
      u.role.includes(q) ||
      u.uid.toLowerCase().includes(q)
    );
  });

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="inline-block w-10 h-10 border-2 border-white/20 border-t-white rounded-full animate-spin"></div>
      </div>
    );
  }

  const superadmins = filteredUsers.filter(u => u.role === 'superadmin');
  const admins = filteredUsers.filter(u => u.role === 'admin');
  const resellers = filteredUsers.filter(u => u.role === 'reseller');

  return (
    <div className="p-4 md:p-8">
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
        <div>
          <h1 className="text-3xl md:text-4xl font-bold gradient-text">Administradores</h1>
          <p className="text-white/50 text-sm mt-1">{users.length} usuarios registrados</p>
        </div>
        {role === 'superadmin' && (
          <button
            onClick={openCreate}
            className="btn-primary flex items-center space-x-2 shrink-0"
          >
            <UserPlus size={20} />
            <span>Nuevo Admin</span>
          </button>
        )}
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
          placeholder="Buscar por email, tenant, rol..."
          className="w-full pl-10 pr-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder-white/30 focus:outline-none focus:ring-2 focus:ring-white/50 focus:border-transparent transition-all"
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

      {filteredUsers.length === 0 ? (
        <div className="text-center py-16 text-white/50">
          {searchTerm ? (
            <>
              <Search size={40} className="mx-auto mb-4 opacity-30" />
              <p>No se encontraron usuarios para &quot;<span className="text-white/70">{searchTerm}</span>&quot;</p>
              <button onClick={() => setSearchTerm('')} className="text-primary-400 hover:text-primary-300 text-sm mt-2">
                Limpiar búsqueda
              </button>
            </>
          ) : (
            <>
              <Users size={40} className="mx-auto mb-4 opacity-30" />
              <p>No hay administradores registrados</p>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-8">
          {/* Superadmins */}
          {superadmins.length > 0 && (
            <section>
              <div className="flex items-center gap-2 mb-4">
                <Crown size={18} className="text-yellow-400" />
                <h2 className="text-lg font-semibold text-white">Superadmins</h2>
                <span className="text-white/30 text-sm">({superadmins.length})</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
                {superadmins.map((user) => (
                  <UserCard key={user.uid} user={user} formatDate={formatDate} />
                ))}
              </div>
            </section>
          )}

          {/* Admins */}
          {admins.length > 0 && (
            <section>
              <div className="flex items-center gap-2 mb-4">
                <Shield size={18} className="text-primary-400" />
                <h2 className="text-lg font-semibold text-white">Admins</h2>
                <span className="text-white/30 text-sm">({admins.length})</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
                {admins.map((user) => (
                  <UserCard key={user.uid} user={user} formatDate={formatDate} />
                ))}
              </div>
            </section>
          )}

          {/* Resellers */}
          {resellers.length > 0 && (
            <section>
              <div className="flex items-center gap-2 mb-4">
                <Percent size={18} className="text-purple-400" />
                <h2 className="text-lg font-semibold text-white">Resellers</h2>
                <span className="text-white/30 text-sm">({resellers.length})</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
                {resellers.map((user) => (
                  <UserCard key={user.uid} user={user} formatDate={formatDate} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Create Admin Modal */}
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
              <h2 className="text-lg font-bold text-white">Nuevo Admin</h2>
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
                <label htmlFor="admin-email" className="block text-sm text-white/60 mb-1">Email *</label>
                <input
                  id="admin-email"
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                  className="input-field"
                  placeholder="correo@ejemplo.com"
                  autoComplete="off"
                />
              </div>
              <div>
                <label htmlFor="admin-password" className="block text-sm text-white/60 mb-1">Contraseña *</label>
                <div className="relative">
                  <input
                    id="admin-password"
                    type={showPass ? 'text' : 'password'}
                    value={form.password}
                    onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                    className="input-field pr-10"
                    placeholder="Mínimo 8 caracteres"
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass(!showPass)}
                    aria-label={showPass ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white transition-colors"
                  >
                    {showPass ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                <p
                  className={`text-xs mt-1 ${
                    form.password.length >= 8 ? 'text-green-400' : 'text-white/40'
                  }`}
                >
                  {form.password.length >= 8
                    ? 'Contraseña válida (mínimo 8 caracteres)'
                    : 'Mínimo 8 caracteres'}
                </p>
              </div>
              <div>
                <label htmlFor="admin-role" className="block text-sm text-white/60 mb-1">Rol</label>
                <select
                  id="admin-role"
                  value={form.role}
                  onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
                  className="input-field"
                >
                  <option value="admin">Admin</option>
                  <option value="reseller">Reseller</option>
                </select>
              </div>
              <div>
                <label htmlFor="admin-tenant" className="block text-sm text-white/60 mb-1">Tienda *</label>
                {tenantsLoading ? (
                  <p className="input-field text-white/40">Cargando tiendas...</p>
                ) : tenants.length === 0 ? (
                  <p className="input-field text-white/40">No hay tiendas activas</p>
                ) : (
                  <select
                    id="admin-tenant"
                    value={form.tenantId}
                    onChange={(e) => setForm((f) => ({ ...f, tenantId: e.target.value }))}
                    className="input-field"
                  >
                    <option value="">Seleccionar tienda</option>
                    {tenants.map((tenant) => (
                      <option key={tenant.id} value={tenant.id}>
                        {tenant.name}
                      </option>
                    ))}
                  </select>
                )}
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
                  {creating ? <Loader className="w-4 h-4 animate-spin" /> : <UserPlus size={16} />}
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

const UserCard = ({ user, formatDate }: { user: AppUser; formatDate: (t: AppUser['createdAt']) => string | null }) => {
  const createdDate = formatDate(user.createdAt);

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="glass rounded-xl p-5 group hover:border-white/20 transition-all duration-300"
    >
      <div className="flex items-center gap-4 mb-4">
        <div className={`w-12 h-12 rounded-full flex items-center justify-center shrink-0 ${
          user.role === 'superadmin' 
            ? 'bg-gradient-to-br from-yellow-500 to-orange-600' 
            : user.role === 'reseller'
              ? 'bg-gradient-to-br from-purple-500 to-fuchsia-600'
              : 'bg-gradient-to-br from-primary-500 to-red-600'
        }`}>
          {user.role === 'superadmin' ? (
            <Crown size={22} className="text-white" />
          ) : user.role === 'reseller' ? (
            <Percent size={22} className="text-white" />
          ) : (
            <Shield size={22} className="text-white" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-white font-semibold truncate">{user.email}</h3>
          <p className="text-white/40 text-xs font-mono truncate">ID: {user.uid.slice(0, 12)}...</p>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-white/40 text-xs">Tenant</span>
          <span className="text-white/70 text-sm font-medium">{user.tenantId}</span>
        </div>
        {createdDate && (
          <div className="flex items-center justify-between">
            <span className="text-white/40 text-xs">Creado</span>
            <span className="text-white/50 text-sm flex items-center gap-1">
              <Calendar size={12} />
              {createdDate}
            </span>
          </div>
        )}
      </div>

      <div className="mt-4 pt-3 border-t border-white/10">
        <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium ${
          user.role === 'superadmin' 
            ? 'bg-yellow-500/15 text-yellow-400 border border-yellow-500/20' 
            : user.role === 'reseller'
              ? 'bg-purple-500/15 text-purple-400 border border-purple-500/20'
              : 'bg-primary-500/15 text-primary-400 border border-primary-500/20'
        }`}>
          {user.role === 'superadmin' ? <Crown size={12} /> : user.role === 'reseller' ? <Percent size={12} /> : <Shield size={12} />}
          {user.role === 'superadmin' ? 'Superadmin' : user.role === 'reseller' ? 'Reseller' : 'Admin'}
        </span>
      </div>
    </motion.div>
  );
};

export default Admins;
