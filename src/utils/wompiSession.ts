import { auth } from '../services/firebase';
import type { WompiFeeQuote } from '../types/wompi';
import type { prepareWompiWidget } from './wompiWidget';

// Ephemeral hints only; restoration always reconciles authenticated history.
// Key by Auth identity object so another session cannot inherit a checkout.
export const recentPayments = new WeakMap<object, Map<string, { payment: ReturnType<typeof prepareWompiWidget>; quote: WompiFeeQuote }>>();

export function hasRecentWompiPayment(uid: string | undefined, role: string | null, tenantId?: string, panel = false) {
  return !!auth.currentUser && !!recentPayments.get(auth.currentUser)?.has(`${uid || ''}:${role || ''}:${tenantId || ''}:${panel}`);
}
