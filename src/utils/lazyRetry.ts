import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

/**
 * Envuelve React.lazy con auto-sanación ante el error clásico post-deploy
 * "Failed to fetch dynamically import module":
 *
 * 1. Si el import falla, reintenta UNA vez tras un delay (falla transitoria de red).
 * 2. Si el reintento falla → los chunks rotaron: recarga la página UNA vez por
 *    sesión (guard en sessionStorage `chunkReload` con timestamp).
 * 3. Si el guard ya existe (segunda falla consecutiva) → re-lanza el error para
 *    que el ErrorBoundary existente lo muestre (evita loops de reload).
 * 4. El guard expira a los 10 min: pestañas de vida larga pueden recargar de nuevo.
 *
 * Tras un reload exitoso cualquier import resuelto limpia el guard.
 */

export const CHUNK_RELOAD_GUARD_KEY = 'chunkReload';

const GUARD_TTL_MS = 10 * 60 * 1000;
const DEFAULT_RETRY_DELAY_MS = 600;

export interface LazyRetryOptions {
  /** Delay antes del reintento único (default 600ms, rango 500–1000). */
  retryDelayMs?: number;
  /** Seam de testeo: en producción hace window.location.reload(). */
  reload?: () => void;
}

// Fallback en memoria SOLO cuando el storage no está accesible o la escritura
// falló (cuota/private mode). Con storage operativo, sessionStorage es la única
// fuente de verdad → aislamiento entre tests garantizado (beforeEach limpia storage).
let memoryGuardAt: number | null = null;

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** Devuelve el timestamp del guard: storage si es accesible, si no memoria. */
function readGuardTs(): number | null {
  try {
    const raw = sessionStorage.getItem(CHUNK_RELOAD_GUARD_KEY);
    const ts = raw === null ? null : Number(raw);
    if (ts !== null && Number.isFinite(ts)) return ts;
    // Sin entrada (o corrupta) → memoria; null en la práctica si el storage
    // funciona, porque setGuard() vacía la memoria cuando la escritura sale bien.
    return memoryGuardAt;
  } catch {
    return memoryGuardAt;
  }
}

function hasFreshGuard(): boolean {
  const ts = readGuardTs();
  return ts !== null && Date.now() - ts < GUARD_TTL_MS;
}

function setGuard(): void {
  const now = Date.now();
  try {
    sessionStorage.setItem(CHUNK_RELOAD_GUARD_KEY, String(now));
    memoryGuardAt = null;
  } catch {
    // Escritura falló (cuota/private mode): la memoria evita el loop de reload.
    memoryGuardAt = now;
  }
}

function clearGuard(): void {
  memoryGuardAt = null;
  try {
    sessionStorage.removeItem(CHUNK_RELOAD_GUARD_KEY);
  } catch {
    /* noop: si no se puede leer, clear de memoria ya es suficiente */
  }
}

/**
 * Carga con reintento único + recarga única por sesión ante chunks rotados.
 * Exportada aparte de lazyWithRetry para testear la semántica sin React.
 */
export async function loadWithRetry<M>(
  factory: () => Promise<M>,
  options: LazyRetryOptions = {}
): Promise<M> {
  const retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
  const reload = options.reload ?? (() => window.location.reload());

  try {
    const mod = await factory();
    clearGuard();
    return mod;
  } catch {
    await sleep(retryDelayMs);
    try {
      const mod = await factory();
      clearGuard();
      return mod;
    } catch (secondError) {
      if (hasFreshGuard()) {
        throw secondError;
      }
      setGuard();
      reload();
      // Nunca se resuelve: mantiene el Suspense fallback en pantalla hasta que
      // el reload aterrice. Si el reload no llega a ocurrir, el usuario queda
      // en el spinner (mejor que un flash de ErrorBoundary previo al reload).
      return new Promise<M>(() => {});
    }
  }
}

/**
 * Mismo contrato que React.lazy: devuelve un LazyExoticComponent<T>.
 * Los routes de App.tsx se envuelven con esto manteniendo el ErrorBoundary
 * como fallback final (no se toca).
 */
export function lazyWithRetry<P = Record<string, never>>(
  factory: () => Promise<{ default: ComponentType<P> }>,
  options: LazyRetryOptions = {}
): LazyExoticComponent<ComponentType<P>> {
  return lazy(() => loadWithRetry(factory, options));
}
