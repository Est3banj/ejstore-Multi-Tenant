import { auth } from '../services/firebase';
import type { WompiFeeQuote } from '../types/wompi';
import type { prepareWompiWidget } from './wompiWidget';

// Ephemeral hints only; restoration always reconciles authenticated history.
// Key by Auth identity object so another session cannot inherit a checkout.
export const recentPayments = new WeakMap<object, Map<string, { payment: ReturnType<typeof prepareWompiWidget>; quote: WompiFeeQuote }>>();

// Only an operation ID, never a credential or payment outcome. Keep an
// uncertain create idempotent across back/reload in this tab. A confirmed
// explicit new attempt rotates it; changing the amount has a distinct scope.
export function wompiOperationKey(scope: string, amount: string, renew = false): string {
  const storageKey = `wompi-operation:${scope}:${amount}`;
  try {
    const saved = sessionStorage.getItem(storageKey);
    if (!renew && saved && /^[a-f0-9-]{36}$/.test(saved)) return saved;
    const key = crypto.randomUUID();
    sessionStorage.setItem(storageKey, key);
    return key;
  } catch { return crypto.randomUUID(); }
}

export function finishWompiOperation(scope: string, amount: string, key: string) {
  try {
    const storageKey = `wompi-operation:${scope}:${amount}`;
    if (sessionStorage.getItem(storageKey) === key) sessionStorage.removeItem(storageKey);
  } catch { /* Storage is a recovery hint, never financial authority. */ }
}

export function hasRecentWompiPayment(uid: string | undefined, role: string | null, tenantId?: string, panel = false) {
  return !!auth.currentUser && !!recentPayments.get(auth.currentUser)?.has(`${uid || ''}:${role || ''}:${tenantId || ''}:${panel}`);
}
