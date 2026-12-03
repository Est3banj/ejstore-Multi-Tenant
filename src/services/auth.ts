import {
  signInWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
  onAuthStateChanged,
  setPersistence,
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  User
} from 'firebase/auth';
import { doc, getDoc, setDoc, serverTimestamp, updateDoc, increment } from 'firebase/firestore';
import { auth, db, logAnalyticsEvent } from './firebase';
import { customCallable } from './apiClient';
import { detectTenantFromUrl } from './tenant';
import { FirebaseError } from 'firebase/app';
import type { User as AppUser } from '../types';

const EXEMPT_ROLES = ['admin', 'reseller', 'superadmin'];

export const SIGNUP_BONUS = 1000;

export interface AuthUser extends User {
  tenantId: string | null;
  role?: string;
}

export interface CustomerUser {
  uid: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  balance: number;
  createdAt: Date;
  membershipPending?: boolean;
}

export const login = async (email: string, password: string): Promise<AuthUser> => {
  try {
    await setPersistence(auth, browserLocalPersistence);
    const userCredential = await signInWithEmailAndPassword(auth, email, password);
    const user = userCredential.user;
    await bootstrapUserRecord();
    logAnalyticsEvent('login', { method: 'password' });
    
    const userDoc = await getDoc(doc(db, 'users', user.uid));
    if (userDoc.exists()) {
      const userData = userDoc.data();
      return {
        ...user,
        tenantId: userData.tenantId,
        role: userData.role
      } as AuthUser;
    }
    
    return user as AuthUser;
  } catch (error: unknown) {
    console.error('Error logging in:', error);
    
    if (error instanceof FirebaseError) {
      if (error.code === 'auth/invalid-credential') {
        throw new Error('Correo o contraseña incorrectos');
      } else if (error.code === 'auth/user-not-found') {
        throw new Error('Usuario no encontrado');
      } else if (error.code === 'auth/wrong-password') {
        throw new Error('Contraseña incorrecta');
      } else if (error.code === 'auth/invalid-email') {
        throw new Error('Correo electrónico inválido');
      } else if (error.code === 'auth/too-many-requests') {
        throw new Error('Demasiados intentos. Intenta más tarde');
      }
    }
    
    throw error;
  }
};

export const register = async (
  email: string, 
  password: string,
  firstName: string,
  lastName: string,
  phone: string,
  tenantId?: string,
  resellerId?: string
): Promise<AuthUser> => {
  try {
    await setPersistence(auth, browserLocalPersistence);
    const userCredential = await createUserWithEmailAndPassword(auth, email, password);
    const user = userCredential.user;
    
    await bootstrapUserRecord({
      tenantId: tenantId || detectTenantFromUrl() || undefined,
      profile: { firstName, lastName, phone },
      ...(resellerId ? { resellerId } : {}),
    });
    logAnalyticsEvent('sign_up', { method: 'password' });

    return user as AuthUser;
  } catch (error) {
    console.error('Error registering:', error);
    throw error;
  }
};

export const signInWithGoogle = async (tenantId?: string): Promise<AuthUser> => {
  try {
    await setPersistence(auth, browserLocalPersistence);
    const provider = new GoogleAuthProvider();
    const userCredential = await signInWithPopup(auth, provider);
    const [firstName = 'Usuario', ...lastName] = (userCredential.user.displayName || 'Usuario').split(' ');
    await bootstrapUserRecord({
      tenantId: tenantId || detectTenantFromUrl() || undefined,
      profile: { firstName, lastName: lastName.join(' '), phone: '' },
    });
    logAnalyticsEvent('login', { method: 'google' });
    return userCredential.user as AuthUser;
  } catch (error) {
    if (error instanceof FirebaseError) {
      if (error.code === 'auth/account-exists-with-different-credential') {
        throw new Error('Esta cuenta ya existe con contraseña; ingresa con tu contraseña');
      }
    }
    throw error;
  }
};

export interface SendOtpResponse {
  success: boolean;
  cooldownSeconds: number;
}

export const sendOtpVerification = async (): Promise<SendOtpResponse> => {
  const result = await customCallable<SendOtpResponse>('sendOtpVerification', {});
  return result.data;
};

export const verifyOtpCode = async (code: string): Promise<{ success: boolean }> => {
  const result = await customCallable<{ success: boolean }>('verifyOtpCode', { code });
  return result.data;
};

export const requiresEmailVerification = async (user: User): Promise<boolean> => {
  if (user.emailVerified) return false;
  try {
    const token = await user.getIdTokenResult();
    const role = token.claims.role as string | undefined;
    return !role || !EXEMPT_ROLES.includes(role);
  } catch {
    return true;
  }
};

export const logout = async (): Promise<void> => {
  try {
    await signOut(auth);
  } catch (error) {
    console.error('Error logging out:', error);
    throw error;
  }
};

export const onAuthChange = (callback: (user: User | null) => void): (() => void) => {
  return onAuthStateChanged(auth, callback);
};

export const checkUserRole = async (uid: string): Promise<AppUser | null> => {
  try {
    const userDoc = await getDoc(doc(db, 'users', uid));
    if (userDoc.exists()) {
      const data = userDoc.data();
      return {
        uid: uid,
        email: data.email || '',
        tenantId: data.tenantId,
        role: data.role as AppUser['role']
      } as AppUser;
    }
    return null;
  } catch (error) {
    console.error('Error checking user role:', error);
    return null;
  }
};

export const ensureUserRecord = async (uid: string): Promise<void> => {
  // The endpoint takes identity from the Bearer, never from this legacy argument.
  void uid;
  await customCallable('onUsuarioCreado', customerBootstrapData());
};

export const isMembershipPending = (error: unknown): boolean =>
  (error as { code?: string; details?: { code?: string } } | null)?.code === 'functions/failed-precondition' &&
  (error as { details?: { code?: string } }).details?.code === 'MEMBRESIA_PENDIENTE';

type CustomerBootstrap = { tenantId?: string; profile?: { firstName: string; lastName: string; phone: string }; resellerId?: string };
const customerBootstrapData = (data: CustomerBootstrap = {}) => ({
  customer: true,
  ...(detectTenantFromUrl() ? { tenantId: detectTenantFromUrl() } : {}),
  ...data,
});

// Auth creation has succeeded. A bounded retry never repeats Auth creation or
// client financial writes; later profile/data loading retries server bootstrap.
const bootstrapUserRecord = async (data: CustomerBootstrap = {}): Promise<void> => {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await customCallable('onUsuarioCreado', customerBootstrapData(data));
      return;
    } catch {
      if (attempt === 1) console.warn('Registro de usuario pendiente de sincronización');
    }
  }
};

export const getCustomerData = async (uid: string, userEmail?: string): Promise<CustomerUser | null> => {
  try {
    let customerDoc = await getDoc(doc(db, 'customers', uid));
    let membershipPending = false;
    if (!customerDoc.exists() || !customerDoc.data()?.tenantId) {
      try {
        await ensureUserRecord(uid);
      } catch (error) {
        // An existing owner profile remains editable. Never infer enrollment
        // from its historical mirror or from the selected storefront.
        if (!customerDoc.exists() || !isMembershipPending(error)) throw error;
        membershipPending = true;
      }
      customerDoc = await getDoc(doc(db, 'customers', uid));
    }
    // Existing tenant mirrors are not proof of authority either. The server
    // bootstrap attempts signed recovery and returns a typed pending state.
    if (customerDoc.exists() && customerDoc.data()?.tenantId) {
      try { await ensureUserRecord(uid); }
      catch (error) {
        if (!isMembershipPending(error)) throw error;
        membershipPending = true;
      }
    }
    if (customerDoc.exists()) {
      const data = customerDoc.data();
      
      if (!data.email && userEmail) {
        await setDoc(doc(db, 'customers', uid), { email: userEmail }, { merge: true });
        return {
          uid,
          membershipPending,
          email: userEmail,
          firstName: data.firstName || '',
          lastName: data.lastName || '',
          phone: data.phone || '',
          balance: data.balance || 0,
          createdAt: data.createdAt?.toDate() || new Date()
        } as CustomerUser;
      }
      
      return {
        uid,
        membershipPending,
        email: data.email || '',
        firstName: data.firstName || '',
        lastName: data.lastName || '',
        phone: data.phone || '',
        balance: data.balance || 0,
        createdAt: data.createdAt?.toDate() || new Date()
      } as CustomerUser;
    }
    
    return null; // landing without a store, or bootstrap still pending
  } catch (error) {
    console.error('Error getting customer data:', error);
    return null;
  }
};

export const updateBalance = async (uid: string, amount: number): Promise<void> => {
  try {
    await updateDoc(doc(db, 'customers', uid), {
      balance: increment(amount)
    });
  } catch (error) {
    console.error('Error updating balance:', error);
    throw error;
  }
};

export const createUserRecord = async (
  uid: string, 
  email: string, 
  tenantId: string, 
  role: 'admin' | 'superadmin' = 'admin'
): Promise<void> => {
  try {
    await setDoc(doc(db, 'users', uid), {
      email,
      tenantId,
      role,
      createdAt: serverTimestamp()
    });
  } catch (error) {
    console.error('Error creating user record:', error);
    throw error;
  }
};
