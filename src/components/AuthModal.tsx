import { useState } from 'react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../hooks/useAuth';
import { auth } from '../services/firebase';
import { requiresEmailVerification } from '../services/auth';
import { isValidPhone } from '../utils/validation';
import { motion } from 'framer-motion';
import { X, Eye, EyeOff } from 'lucide-react';
import OtpVerifyPanel from './Auth/OtpVerifyPanel';
import GoogleButton from './Auth/GoogleButton';

interface AuthModalProps {
  mode: 'login' | 'register';
  onModeChange: (mode: 'login' | 'register') => void;
  onClose: () => void;
}

const AuthModal = ({ mode, onModeChange, onClose }: AuthModalProps) => {
  const { settings } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState('');
  const [step, setStep] = useState<'form' | 'otp'>('form');

  const { login, register, signInWithGoogle } = useAuth();

  const getBtnStyle = () => {
    const primary = settings?.primaryColor || '#E50914';
    return {
      background: `linear-gradient(135deg, ${primary}, ${primary}dd)`,
      boxShadow: `0 4px 15px -3px ${primary}80`
    };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const trimmedFirst = firstName.trim();
    const trimmedLast = lastName.trim();
    const trimmedPhone = phone.trim();

    if (mode === 'register') {
      if (!trimmedFirst || !trimmedLast || !email.trim() || !password) {
        setError('Completa todos los campos obligatorios');
        return;
      }
      if (!trimmedPhone) {
        setError('El teléfono es requerido');
        return;
      }
      if (!isValidPhone(trimmedPhone)) {
        setError('Ingresa un teléfono válido');
        return;
      }
    }

    setLoading(true);

    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await register(email.trim(), password, trimmedFirst, trimmedLast, trimmedPhone);
      }
      const currentUser = auth.currentUser;
      if (currentUser && (await requiresEmailVerification(currentUser))) {
        setStep('otp');
        return;
      }
      onClose();
    } catch (err) {
      setError((err as { message?: string }).message || 'Error al autenticar');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setGoogleLoading(true);

    try {
      await signInWithGoogle();
      onClose();
    } catch (err) {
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
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.9 }}
        animate={{ scale: 1 }}
        exit={{ scale: 0.9 }}
        className="glass w-full max-w-md p-6 max-h-[85vh] overflow-y-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"
        onClick={e => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-white/50 hover:text-white"
        >
          <X size={20} />
        </button>

        <h2 className="text-2xl font-bold gradient-text mb-6">
          {step === 'otp' ? 'Verifica tu correo' : mode === 'login' ? 'Iniciar Sesión' : 'Registrarse'}
        </h2>

        {step === 'otp' ? (
          <OtpVerifyPanel onVerified={onClose} />
        ) : (
          <>
            {/* Google primero: 1 clic por encima del formulario de correo. */}
            <GoogleButton onClick={handleGoogleSignIn} loading={googleLoading} />

            <div className="flex items-center gap-3 my-4">
              <div className="flex-1 h-px bg-white/10" />
              <span className="text-white/30 text-xs uppercase">o con correo</span>
              <div className="flex-1 h-px bg-white/10" />
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <>
              <div>
                <label className="block text-sm text-white/70 mb-1">Nombre</label>
                <input
                  type="text"
                  value={firstName}
                  onChange={e => setFirstName(e.target.value)}
                  className="input-field"
                  required
                />
              </div>
              <div>
                <label className="block text-sm text-white/70 mb-1">Apellido</label>
                <input
                  type="text"
                  value={lastName}
                  onChange={e => setLastName(e.target.value)}
                  className="input-field"
                  required
                />
              </div>
              <div>
                <label className="block text-sm text-white/70 mb-1">Teléfono</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={e => setPhone(e.target.value)}
                  className="input-field"
                  placeholder="3101234567"
                  required
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-sm text-white/70 mb-1">Email</label>
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              className="input-field"
              required
            />
          </div>

          <div>
            <label className="block text-sm text-white/70 mb-1">Contraseña</label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={e => setPassword(e.target.value)}
                className="input-field pr-10"
                required
                minLength={6}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-white/50 hover:text-white transition-colors"
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          {error && (
            <p className="text-red-400 text-sm">{error}</p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 text-white font-semibold rounded-lg transition-all duration-300 transform hover:scale-105 disabled:opacity-50"
            style={getBtnStyle()}
          >
            {loading ? 'Cargando...' : mode === 'login' ? 'Iniciar Sesión' : 'Registrarse'}
          </button>
          </form>

          <div className="mt-4 text-center">
            <button
              onClick={() => onModeChange(mode === 'login' ? 'register' : 'login')}
              className="text-white/60 hover:text-white text-sm"
            >
              {mode === 'login'
                ? '¿No tienes cuenta? Regístrate'
                : '¿Ya tienes cuenta? Inicia sesión'}
            </button>
          </div>
          </>
        )}
      </motion.div>
    </motion.div>
  );
};

export default AuthModal;
