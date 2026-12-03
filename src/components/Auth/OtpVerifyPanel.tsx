import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { useAuthStore } from '../../store/authStore';
import OtpInput from './OtpInput';
import CooldownButton from './CooldownButton';

interface OtpVerifyPanelProps {
  onVerified: () => void;
}

const otpErrorMessage = (err: unknown): string => {
  const e = err as { code?: string; message?: string };
  const code = e?.code || '';
  if (code.includes('resource-exhausted')) {
    return e?.message || 'Superaste el límite de intentos. Solicita un código nuevo.';
  }
  if (code.includes('deadline-exceeded')) {
    return e?.message || 'El código expiró. Solicita uno nuevo.';
  }
  if (code.includes('not-found')) {
    return 'No hay un código activo. Solicita uno nuevo.';
  }
  if (code.includes('invalid-argument')) {
    return e?.message || 'Código incorrecto. Revisa e intenta de nuevo.';
  }
  if (code.includes('internal')) {
    return e?.message || 'No se pudo enviar el código. Intenta de nuevo.';
  }
  return e?.message || 'Ocurrió un error. Intenta de nuevo.';
};

const parseRetrySeconds = (message: string): number | null => {
  const match = /esperá\s+(\d+)s/i.exec(message);
  return match ? parseInt(match[1], 10) : null;
};

export const OtpVerifyPanel = ({ onVerified }: OtpVerifyPanelProps) => {
  const user = useAuthStore((s) => s.user);
  const { sendOtp, verifyOtp } = useAuth();
  const [code, setCode] = useState('');
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState('');
  const [cooldownUntil, setCooldownUntil] = useState<number | null>(null);
  const autoSentRef = useRef(false);

  const sendCode = useCallback(async () => {
    const res = await sendOtp();
    setCooldownUntil(Date.now() + (res.cooldownSeconds || 60) * 1000);
    return res;
  }, [sendOtp]);

  useEffect(() => {
    if (autoSentRef.current) return;
    autoSentRef.current = true;

    // All send failures are handled below; the effect intentionally does not await.
    void (async () => {
      setSending(true);
      try {
        await sendCode();
      } catch (err) {
        setError(otpErrorMessage(err));
        const code_ = (err as { code?: string })?.code || '';
        if (code_.includes('resource-exhausted')) {
          const message = (err as { message?: string })?.message || '';
          const seconds = parseRetrySeconds(message);
          if (seconds) setCooldownUntil(Date.now() + seconds * 1000);
        }
      } finally {
        setSending(false);
      }
    })();
  }, [sendCode]);

  const handleComplete = async (value: string) => {
    if (verifying) return;
    setVerifying(true);
    setError('');
    try {
      await verifyOtp(value);
      onVerified();
    } catch (err) {
      setError(otpErrorMessage(err));
      const code_ = (err as { code?: string })?.code || '';
      if (
        code_.includes('deadline-exceeded') ||
        code_.includes('not-found') ||
        code_.includes('resource-exhausted')
      ) {
        setCode('');
      }
    } finally {
      setVerifying(false);
    }
  };

  const handleResend = async () => {
    setSending(true);
    setError('');
    try {
      await sendCode();
      setCode('');
    } catch (err) {
      setError(otpErrorMessage(err));
      throw err;
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="text-center space-y-4">
      <div>
        <h2 className="text-xl font-bold text-white">Verifica tu correo</h2>
        <p className="text-white/60 text-sm mt-2">
          Ingresá el código de 6 dígitos para verificar{' '}
          <span className="text-white font-medium">{user?.email || 'tu correo'}</span>
        </p>
      </div>

      <OtpInput
        value={code}
        onChange={setCode}
        onComplete={handleComplete}
        disabled={verifying || sending}
        hasError={Boolean(error)}
      />

      {verifying && (
        <p className="text-white/50 text-sm flex items-center justify-center gap-2">
          <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
          Verificando...
        </p>
      )}

      {error && <p className="text-red-400 text-sm">{error}</p>}

      <CooldownButton
        onClick={handleResend}
        loading={sending}
        cooldownUntil={cooldownUntil}
      />

      <p className="text-white/40 text-xs">El código vence en 10 minutos.</p>
    </div>
  );
};

export default OtpVerifyPanel;
