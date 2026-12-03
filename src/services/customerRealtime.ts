import { doc, onSnapshot } from 'firebase/firestore';
import { db } from './firebase';
import type { CustomerUser } from './auth';

type RawCustomerData = {
  email?: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  balance?: number;
  createdAt?: { toDate?: () => Date };
};

// Mismo shape que getCustomerData (services/auth.ts) para que el snapshot y la
// lectura puntual sean intercambiables en el store.
export const mapCustomerSnapshot = (
  uid: string,
  data: RawCustomerData | undefined
): CustomerUser | null => {
  if (!data) return null;
  return {
    uid,
    email: data.email || '',
    firstName: data.firstName || '',
    lastName: data.lastName || '',
    phone: data.phone || '',
    balance: data.balance || 0,
    createdAt: data.createdAt?.toDate?.() || new Date(),
  };
};

// Única necesidad de realtime del front: el doc de saldo del CUSTOMER logueado.
// NO se escucha la colección recharges (wasteful): el modal ya pollea y el
// resto de flujos se propagan vía snapshot de este doc.
export const subscribeCustomerDoc = (
  uid: string,
  onUpdate: (customer: CustomerUser) => void
): (() => void) =>
  onSnapshot(
    doc(db, 'customers', uid),
    (snapshot) => {
      const mapped = mapCustomerSnapshot(uid, snapshot.exists() ? snapshot.data() : undefined);
      if (mapped) onUpdate(mapped);
    },
    (error) => {
      console.warn('customer realtime listener error:', error);
    }
  );
