import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { motion } from 'framer-motion';
import { X } from 'lucide-react';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../../services/firebase';
import { ensureUserRecord, isMembershipPending } from '../../services/auth';
import { useAuthStore } from '../../store/authStore';
import { isValidPhone } from '../../utils/validation';

interface ProfileCompletionModalProps {
  gated?: boolean;
  onCompleted?: () => void;
}

export const ProfileCompletionModal = ({ gated = false, onCompleted }: ProfileCompletionModalProps) => {
  const { user, customer, setCustomer } = useAuthStore();
  const [phone, setPhone] = useState(customer?.phone || '');
  const [firstName, setFirstName] = useState(customer?.firstName || '');
  const [lastName, setLastName] = useState(customer?.lastName || '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!gated) return;
    const blockEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', blockEscape, true);
    return () => window.removeEventListener('keydown', blockEscape, true);
  }, [gated]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;

    const trimmedPhone = phone.trim();
    if (!trimmedPhone) {
      setError('El teléfono es requerido');
      return;
    }
    if (!isValidPhone(trimmedPhone)) {
      setError('Ingresa un teléfono válido');
      return;
    }

    setSaving(true);
    setError('');

    try {
      try {
        await ensureUserRecord(user.uid);
      } catch (error) {
        if (!customer || !isMembershipPending(error)) throw error;
        // Existing owner-only contact edits do not enroll or grant authority.
      }

      const trimmedFirstName = firstName.trim();
      const trimmedLastName = lastName.trim();
      await updateDoc(doc(db, 'customers', user.uid), {
        phone: trimmedPhone,
        ...(trimmedFirstName && { firstName: trimmedFirstName }),
        ...(trimmedLastName && { lastName: trimmedLastName }),
      });

      if (customer) {
        setCustomer({
          ...customer,
          phone: trimmedPhone,
          ...(trimmedFirstName && { firstName: trimmedFirstName }),
          ...(trimmedLastName && { lastName: trimmedLastName }),
        });
      }
      onCompleted?.();
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'No se pudo completar el perfil. Intentá de nuevo.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <motion.div
      data-testid="profile-completion-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-[60] p-4"
      onClick={gated ? undefined : onCompleted}
    >
      <motion.div
        data-testid="profile-completion-modal"
        initial={{ scale: 0.9 }}
        animate={{ scale: 1 }}
        exit={{ scale: 0.9 }}
        className="glass w-full max-w-md p-6 max-h-[85vh] overflow-y-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"
        onClick={(e) => e.stopPropagation()}
      >
        {!gated && (
          <button
            aria-label="Cerrar"
            onClick={onCompleted}
            className="absolute top-4 right-4 text-white/50 hover:text-white"
          >
            <X size={20} />
          </button>
        )}

        <div className="mb-5">
          <h2 className="text-2xl font-bold gradient-text">Completá tu perfil</h2>
          <p className="text-white/50 text-sm mt-1">
            Necesitamos tu teléfono para poder contactarte.
          </p>
          {customer?.membershipPending && (
            <p role="status" className="text-white/70 text-sm mt-2">
              Podés guardar tus datos de contacto. Tu membresía requiere revisión de soporte antes de operar con saldo.
            </p>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="profile-phone" className="block text-sm text-white/70 mb-1.5 font-medium">
              Teléfono *
            </label>
            <input
              id="profile-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full bg-white/5 border border-white/10 rounded-xl py-3 px-4 text-white placeholder-white/30 focus:outline-none focus:border-primary-500/50 focus:bg-white/10 transition-all"
              placeholder="Ej: +57 300 123 4567"
              required
            />
          </div>

          <div>
            <label htmlFor="profile-first-name" className="block text-sm text-white/70 mb-1.5 font-medium">
              Nombre
            </label>
            <input
              id="profile-first-name"
              type="text"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              className="w-full bg-white/5 border border-white/10 rounded-xl py-3 px-4 text-white placeholder-white/30 focus:outline-none focus:border-primary-500/50 focus:bg-white/10 transition-all"
              placeholder="Opcional"
            />
          </div>

          <div>
            <label htmlFor="profile-last-name" className="block text-sm text-white/70 mb-1.5 font-medium">
              Apellido
            </label>
            <input
              id="profile-last-name"
              type="text"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              className="w-full bg-white/5 border border-white/10 rounded-xl py-3 px-4 text-white placeholder-white/30 focus:outline-none focus:border-primary-500/50 focus:bg-white/10 transition-all"
              placeholder="Opcional"
            />
          </div>

          {error && (
            <p role="alert" className="text-red-400 text-sm">{error}</p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full py-3.5 bg-primary-600 hover:bg-primary-500 text-white font-semibold rounded-xl transition-all duration-300 transform hover:scale-[1.02] active:scale-[0.98] disabled:opacity-50 disabled:hover:scale-100"
          >
            {saving ? 'Guardando...' : 'Guardar y continuar'}
          </button>
        </form>
      </motion.div>
    </motion.div>
  );
};
