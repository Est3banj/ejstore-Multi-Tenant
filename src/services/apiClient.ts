import { auth } from './firebase';

const CALL_TIMEOUT_MS = 70_000;
const PUBLIC_CALLS = new Set(['getStockAvailability', 'getPublicAccount', 'getPublicStats']);

const FRIENDLY_UNAVAILABLE = 'No se pudo conectar con el servidor. Intentá de nuevo.';

const CODE_FOR_STATUS: Record<number, string> = {
  400: 'invalid-argument',
  401: 'unauthenticated',
  403: 'permission-denied',
  404: 'not-found',
  409: 'failed-precondition',
  429: 'resource-exhausted',
  500: 'internal',
  501: 'unimplemented',
  503: 'unavailable',
  504: 'deadline-exceeded',
};

function functionsError(code: string, message: string): Error & { code: string } {
  const error = new Error(message) as Error & { code: string };
  error.code = code.startsWith('functions/') ? code : `functions/${code}`;
  return error;
}

function isFunctionsError(err: unknown): err is Error & { code: string } {
  return (
    typeof err === 'object' &&
    err !== null &&
    typeof (err as { code?: unknown }).code === 'string' &&
    (err as { code: string }).code.startsWith('functions/')
  );
}

async function execute<Res>(name: string, data: unknown, signal: AbortSignal, panel: boolean): Promise<{ data: Res }> {
  const base = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  let session: typeof auth.currentUser = null;
  const assertSession = () => {
    if (session && auth.currentUser !== session) {
      throw functionsError('unauthenticated', 'La sesión cambió. Iniciá sesión nuevamente.');
    }
  };
  if (panel || !PUBLIC_CALLS.has(name)) {
    // Auth is unified: panel calls require the current session's signed claims,
    // never a store/URL role or a fallback to another identity.
    try {
      await auth.authStateReady();
      session = auth.currentUser;
      if (!session) throw functionsError('unauthenticated', 'Debe iniciar sesión');
      const result = panel ? await session.getIdTokenResult() : null;
      const token = result ? result.token : await session.getIdToken();
      assertSession();
      if (!token?.trim()) throw functionsError('unauthenticated', 'La sesión no tiene un token válido');
      if (result && !['admin', 'superadmin', 'reseller'].includes(String(result.claims.role))) {
        throw functionsError('permission-denied', 'Esta operación requiere una sesión de panel');
      }
      headers.Authorization = `Bearer ${token}`;
    } catch (error) {
      if (isFunctionsError(error)) throw error;
      throw functionsError('unauthenticated', 'No se pudo validar la sesión. Iniciá sesión nuevamente.');
    }
  }

  const response = await fetch(`${base}/api/${name}`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ data }),
    signal,
  });
  assertSession();

  if (response.ok) {
    const body = (await response.json()) as { result?: Res };
    assertSession();
    return { data: body.result as Res };
  }

  const text = await response.text().catch(() => '');
  assertSession();
  type ErrorEnvelope = { error?: { code?: string; message?: string; details?: unknown } };
  let parsed: ErrorEnvelope | null = null;
  try {
    parsed = text ? (JSON.parse(text) as ErrorEnvelope) : null;
  } catch {
    parsed = null;
  }
  const code = parsed?.error?.code || CODE_FOR_STATUS[response.status] || 'internal';
  const message = parsed?.error?.message || 'Error inesperado del servidor. Intentá de nuevo.';
  throw Object.assign(functionsError(code, message), { details: parsed?.error?.details });
}

async function call<Res>(name: string, data: unknown, panel: boolean): Promise<{ data: Res }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CALL_TIMEOUT_MS);
  try {
    return await execute<Res>(name, data, controller.signal, panel);
  } catch (err) {
    if (isFunctionsError(err)) throw err;
    if (controller.signal.aborted) throw functionsError('deadline-exceeded', 'La consulta tardó más de lo esperado. Revisá el estado de la operación antes de reintentar.');
    throw functionsError('unavailable', FRIENDLY_UNAVAILABLE);
  } finally {
    clearTimeout(timer);
  }
}

export async function customCallable<Res>(name: string, data?: unknown): Promise<{ data: Res }> {
  return call<Res>(name, data, false);
}

export async function customAdminCallable<Res>(name: string, data?: unknown): Promise<{ data: Res }> {
  return call<Res>(name, data, true);
}
