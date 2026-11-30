import { useState, useEffect, useCallback } from 'react';
import { Send, Loader2 } from 'lucide-react';

interface CooldownButtonProps {
  onClick: () => Promise<void> | void;
  durationSeconds?: number;
  label?: string;
  loading?: boolean;
  className?: string;
  storageKey?: string;
  autoStart?: boolean;
  cooldownUntil?: number | null;
}

const readStoredRemaining = (key: string): number => {
  try {
    const stored = sessionStorage.getItem(key);
    if (stored) {
      const diff = Math.ceil((parseInt(stored, 10) - Date.now()) / 1000);
      return diff > 0 ? diff : 0;
    }
  } catch {
    // sessionStorage no disponible
  }
  return 0;
};

export const CooldownButton = ({
  onClick,
  durationSeconds = 60,
  label = 'Reenviar código',
  loading = false,
  className = '',
  storageKey = 'ejstore_otp_cooldown_until',
  autoStart = false,
  cooldownUntil = null,
}: CooldownButtonProps) => {
  const [remainingSeconds, setRemainingSeconds] = useState<number>(() => {
    const stored = readStoredRemaining(storageKey);
    if (stored > 0) return stored;
    if (autoStart) {
      const until = Date.now() + durationSeconds * 1000;
      try {
        sessionStorage.setItem(storageKey, String(until));
      } catch {
        // sessionStorage no disponible
      }
      return durationSeconds;
    }
    return 0;
  });

  const startCooldown = useCallback(
    (seconds: number = durationSeconds) => {
      const until = Date.now() + seconds * 1000;
      try {
        sessionStorage.setItem(storageKey, String(until));
      } catch {
        // sessionStorage no disponible
      }
      setRemainingSeconds(seconds);
    },
    [durationSeconds, storageKey]
  );

  useEffect(() => {
    if (!cooldownUntil) return;
    const diff = Math.ceil((cooldownUntil - Date.now()) / 1000);
    if (diff <= 0) return;
    try {
      sessionStorage.setItem(storageKey, String(cooldownUntil));
    } catch {
      // sessionStorage no disponible
    }
    setRemainingSeconds(diff);
  }, [cooldownUntil, storageKey]);

  useEffect(() => {
    if (remainingSeconds <= 0) return;

    const intervalId = setInterval(() => {
      const storedRemaining = readStoredRemaining(storageKey);
      if (storedRemaining > 0) {
        setRemainingSeconds(storedRemaining);
        return;
      }
      try {
        sessionStorage.removeItem(storageKey);
      } catch {
        // sessionStorage no disponible
      }
      setRemainingSeconds(0);
    }, 1000);

    return () => clearInterval(intervalId);
  }, [remainingSeconds, storageKey]);

  const handleClick = async () => {
    if (remainingSeconds > 0 || loading) return;
    try {
      await onClick();
      startCooldown(durationSeconds);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code.includes('resource-exhausted')) {
        startCooldown(durationSeconds);
      }
    }
  };

  const isCoolingDown = remainingSeconds > 0;
  const isDisabled = isCoolingDown || loading;

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={isDisabled}
      className={`relative overflow-hidden w-full flex items-center justify-center gap-2 py-3 px-5 rounded-xl font-medium text-sm transition-all duration-200 ${
        isDisabled
          ? 'bg-white/5 text-white/30 border border-white/10 cursor-not-allowed'
          : 'bg-white/10 text-white border border-white/15 hover:bg-white/15 active:scale-[0.99]'
      } ${className}`}
    >
      {isCoolingDown && (
        <div
          className="absolute left-0 bottom-0 top-0 bg-white/10 transition-all duration-1000 ease-linear pointer-events-none"
          style={{
            width: `${((durationSeconds - remainingSeconds) / durationSeconds) * 100}%`,
          }}
        />
      )}

      {loading ? (
        <>
          <Loader2 className="w-4 h-4 animate-spin text-white/50" />
          <span>Enviando código...</span>
        </>
      ) : isCoolingDown ? (
        <>
          <Send className="w-3.5 h-3.5 text-white/40" />
          <span>
            {label} ({remainingSeconds}s)
          </span>
        </>
      ) : (
        <>
          <Send className="w-3.5 h-3.5 text-white/70" />
          <span>{label}</span>
        </>
      )}
    </button>
  );
};

export default CooldownButton;
