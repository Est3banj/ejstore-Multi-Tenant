// Only external SDK/network boundaries. No src service/store/component mocks.
import { vi } from 'vitest';
import '@testing-library/jest-dom';

export interface BoundaryUser {
  uid: string;
  email?: string | null;
}
interface BoundaryApp { name: string; options: unknown }
interface BoundarySession { app: BoundaryApp; currentUser: BoundaryUser | null; authStateReady: () => Promise<void> }
export interface BoundaryRef {
  db: unknown;
  path: string;
  filters?: Array<{ field: string; op: string; value: unknown }>;
}
export interface BoundarySnapshot { exists: () => boolean; data: () => Record<string, unknown> | undefined }

const sdk = vi.hoisted(() => {
  const sessions = new Map<string, BoundarySession>();
  const listeners = new Map<BoundarySession, Set<(user: BoundaryUser | null) => void>>();
  return {
    sessions, listeners, documents: new Map<string, Record<string, unknown>>(), reads: [] as BoundaryRef[], writes: [] as Array<{ ref: BoundaryRef; data: Record<string, unknown> }>,
    getDoc: vi.fn(), getDocs: vi.fn(), logEvent: vi.fn(), supported: vi.fn(async () => true),
    snapshots: new Set<{ ref: BoundaryRef; callback: (snapshot: BoundarySnapshot) => void }>(),
    emit(session: BoundarySession, user: BoundaryUser | null) {
      session.currentUser = user;
      for (const callback of listeners.get(session) || []) callback(user);
    },
  };
});

vi.mock('firebase/app', async importOriginal => ({
  ...await importOriginal<typeof import('firebase/app')>(),
  initializeApp: vi.fn((options, name = '[DEFAULT]') => ({ name, options })),
}));
vi.mock('firebase/auth', async importOriginal => ({
  ...await importOriginal<typeof import('firebase/auth')>(),
  getAuth: vi.fn(app => {
    if (!sdk.sessions.has(app.name)) sdk.sessions.set(app.name, { app, currentUser: null, authStateReady: async () => {} });
    return sdk.sessions.get(app.name);
  }),
  onAuthStateChanged: vi.fn((session, callback) => {
    const set = sdk.listeners.get(session) || new Set();
    sdk.listeners.set(session, set);
    set.add(callback);
    callback(session.currentUser);
    return () => set.delete(callback);
  }),
  setPersistence: vi.fn(async () => {}),
  createUserWithEmailAndPassword: vi.fn(async (session, email) => {
    const user = { uid: 'registered', email, getIdToken: async () => 'token-registered' };
    sdk.emit(session, user);
    return { user };
  }),
  signOut: vi.fn(async session => sdk.emit(session, null)),
}));
vi.mock('firebase/firestore', async importOriginal => ({
  ...await importOriginal<typeof import('firebase/firestore')>(),
  getFirestore: vi.fn(app => ({ app })),
  doc: (db: unknown, ...parts: string[]) => ({ db, path: parts.join('/') }),
  collection: (db: unknown, ...parts: string[]) => ({ db, path: parts.join('/') }),
  where: (field: string, op: string, value: unknown) => ({ field, op, value }),
  query: (ref: BoundaryRef, ...filters: NonNullable<BoundaryRef['filters']>) => ({ ...ref, filters }),
  getDoc: sdk.getDoc,
  getDocs: sdk.getDocs,
  onSnapshot: vi.fn((ref, callback) => {
    const listener = { ref, callback };
    sdk.snapshots.add(listener);
    return () => sdk.snapshots.delete(listener);
  }),
  setDoc: vi.fn(async (ref, data) => { sdk.writes.push({ ref, data }); }),
  updateDoc: vi.fn(async (ref, data) => { sdk.writes.push({ ref, data }); }),
  serverTimestamp: () => 'synthetic-timestamp',
}));
vi.mock('firebase/storage', async importOriginal => ({
  ...await importOriginal<typeof import('firebase/storage')>(), getStorage: (app: BoundaryApp) => ({ app }),
}));
vi.mock('firebase/functions', async importOriginal => ({
  ...await importOriginal<typeof import('firebase/functions')>(), getFunctions: (app: BoundaryApp) => ({ app }),
}));
vi.mock('firebase/analytics', () => ({
  isSupported: sdk.supported, getAnalytics: vi.fn(app => ({ app })), logEvent: sdk.logEvent,
  settings: vi.fn(),
}));
Object.defineProperty(window, 'matchMedia', { writable: true, value: () => ({ matches: false, addListener() {}, removeListener() {} }) });
global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
export { sdk };
