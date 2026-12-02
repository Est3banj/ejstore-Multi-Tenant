import { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { login } from '../../services/auth';
import { useAuth } from '../../hooks/useAuth';
import { useAuthStore, useTenantStore } from '../../store';
import { withTenantParam } from '../../utils/tenantUrl';
import { motion } from 'framer-motion';
import { Lock, Mail, Eye, EyeOff } from 'lucide-react';
import MeshBackground from '../../components/MeshBackground';
import OtpVerifyPanel from '../../components/Auth/OtpVerifyPanel';
import GoogleButton from '../../components/Auth/GoogleButton';
import { storeLoginReturn, storeRoute } from '../../utils/storePaths';

const Login = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const slug = storeRoute(location.pathname)?.slug;
  const customerReturn = slug ? storeLoginReturn(slug, location.search) : withTenantParam('/');
  const { tenant: settings } = useTenantStore();
  const storeRole = useAuthStore((s) => s.role);
  const storeInitialized = useAuthStore((s) => s.initialized);
  const emailVerified = useAuthStore((s) => s.emailVerified);
  const { signInWithGoogle } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [step, setStep] = useState<'form' | 'otp'>('form');
  const loginAttempted = useRef(false);

  // Aplicar colores dinámicos del tenant
  useEffect(() => {
    if (settings?.primaryColor) {
      const primary = settings.primaryColor || '#E50914';
      const primaryHex = primary;
      
      let styleElement = document.getElementById('login-tenant-colors');
      if (!styleElement) {
        styleElement = document.createElement('style');
        styleElement.id = 'login-tenant-colors';
        document.head.appendChild(styleElement);
      }
      
      styleElement.textContent = `
        .btn-primary {
          background: linear-gradient(135deg, ${primaryHex}, ${primaryHex}dd) !important;
          border-color: ${primaryHex} !important;
        }
        .btn-primary:hover {
          background: linear-gradient(135deg, ${primaryHex}cc, ${primaryHex}aa) !important;
        }
        .shadow-primary\\/50 {
          --tw-shadow-color: ${primaryHex}80 !important;
        }
      `;
    }
  }, [settings]);

  // Redirigir SOLO después de un intento de login explícito
  useEffect(() => {
    if (loginAttempted.current && !loading && !googleLoading && storeInitialized && storeRole) {
      loginAttempted.current = false;
      if (storeRole === 'reseller') {
        navigate('/r/dashboard', { replace: true });
      } else if (storeRole === 'admin' || storeRole === 'superadmin') {
        navigate('/admin/dashboard', { replace: true });
      } else if (!emailVerified) {
        setStep('otp');
      } else {
        navigate(customerReturn, { replace: true });
      }
    }
  }, [storeRole, storeInitialized, emailVerified, loading, googleLoading, navigate, customerReturn]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    loginAttempted.current = true;

    try {
      await login(email, password);
    } catch (err) {
      console.error('Login error:', err);
      loginAttempted.current = false;
      const e = err as { code?: string };
      if (e.code === 'auth/invalid-credential' || e.code === 'auth/user-not-found' || e.code === 'auth/wrong-password') {
        setError('Correo o contraseña incorrectos');
      } else if (e.code === 'auth/too-many-requests') {
        setError('Demasiados intentos. Intenta más tarde');
      } else if (e.code === 'auth/invalid-email') {
        setError('Correo electrónico inválido');
      } else {
        setError('Error al iniciar sesión. Verifica tu conexión.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setGoogleLoading(true);
    loginAttempted.current = true;

    try {
      await signInWithGoogle();
    } catch (err) {
      loginAttempted.current = false;
      const e = err as { code?: string; message?: string };
      if (e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request') {
        return;
      }
      if (e.code === 'auth/popup-blocked') {
        setError('La ventana emergente fue bloqueada por el navegador. Permite las ventanas emergentes para continuar.');
        return;
      }
      setError(e.message || 'Error al iniciar sesión con Google');
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-black px-4 relative overflow-hidden">
      <MeshBackground />
      
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative w-full max-w-md px-4"
      >
        <div className="text-center mb-8">
          <img src="/ejstream.png" alt="EJ STREAM" className="h-12 w-auto mx-auto mb-4" />
          <h1 className="text-3xl font-bold gradient-text">Iniciar Sesión</h1>
        </div>

        {/* Card */}
        <div className="bg-white/[0.03] backdrop-blur-sm border border-white/10 rounded-2xl p-8">
          {step === 'otp' ? (
            <OtpVerifyPanel onVerified={() => navigate(customerReturn, { replace: true })} />
          ) : (
            <>
              <form onSubmit={handleSubmit} className="space-y-5">
                <div>
                  <label className="block text-white/60 text-sm mb-2">Email</label>
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full pl-10 pr-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder-white/30 focus:outline-none focus:ring-2 focus:ring-white/50 focus:border-transparent transition-all"
                      placeholder="correo@ejemplo.com"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-white/60 text-sm mb-2">Contraseña</label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full pl-10 pr-14 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder-white/30 focus:outline-none focus:ring-2 focus:ring-white/50 focus:border-transparent transition-all"
                      placeholder="••••••••••••••••"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-3 text-gray-400 hover:text-white bg-white/5 hover:bg-white/10 rounded-lg transition-colors"
                    >
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>

                {error && (
                  <div className="bg-red-500/10 border border-red-500/20 text-red-400 px-4 py-3 rounded-xl text-sm flex items-center gap-2">
                    <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 bg-white text-gray-900 font-semibold rounded-xl hover:bg-white/90 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {loading ? (
                    <span className="flex items-center justify-center gap-2">
                      <div className="w-4 h-4 border-2 border-gray-900/30 border-t-gray-900 rounded-full animate-spin" />
                      Iniciando sesión...
                    </span>
                  ) : (
                    'Iniciar Sesión'
                  )}
                </button>
              </form>

              <div className="flex items-center gap-3 my-5">
                <div className="flex-1 h-px bg-white/10" />
                <span className="text-white/30 text-xs uppercase">o</span>
                <div className="flex-1 h-px bg-white/10" />
              </div>

              <GoogleButton onClick={handleGoogleSignIn} loading={googleLoading} />
            </>
          )}

          <div className="mt-6 text-center">
            <a
              href={slug ? customerReturn : '/'}
              className="inline-flex min-h-10 items-center gap-2 text-white/30 hover:text-white/60 text-sm transition-colors"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
              </svg>
              Volver al inicio
            </a>
          </div>
        </div>
      </motion.div>
    </div>
  );
};

export default Login;
