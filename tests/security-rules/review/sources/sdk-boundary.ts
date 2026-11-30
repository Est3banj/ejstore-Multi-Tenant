// Only external SDK/network boundaries. No src service/store/component mocks.
import { vi } from 'vitest';
import '@testing-library/jest-dom';

interface BoundaryUser { uid: string; email?: string | null }
interface BoundaryApp { name: string; options: unknown }
interface BoundarySession { app: BoundaryApp; currentUser: BoundaryUser | null; authStateReady: () => Promise<void> }
interface BoundaryRef { db: unknown; path: string; filters?: Array<{ field: string; op: string; value: unknown }> }

const sdk = vi.hoisted(() => {
  const sessions = new Map<string, BoundarySession>();
  const listeners = new Map<BoundarySession, Set<(user: BoundaryUser | null) => void>>();
  return {
    sessions, listeners, documents: new Map<string, Record<string, unknown>>(), reads: [] as BoundaryRef[], writes: [] as Array<{ ref: BoundaryRef; data: Record<string, unknown> }>,
    getDoc: vi.fn(), getDocs: vi.fn(), logEvent: vi.fn(), supported: vi.fn(async () => true),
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
    const user = { uid: 'registered', email };
    sdk.emit(session, user);
    return { user };
  }),
  signOut: vi.fn(async session => sdk.emit(session, null)),
}));
vi.mock('firebase/firestore', async importOriginal => ({
  ...await importOriginal<typeof import('firebase/firestore')>(),
  getFirestore: vi.fn(app => ({ app })),
  doc: (db, ...parts) => ({ db, path: parts.join('/') }),
  collection: (db, ...parts) => ({ db, path: parts.join('/') }),
  where: (field, op, value) => ({ field, op, value }),
  query: (ref, ...filters) => ({ ...ref, filters }),
  getDoc: sdk.getDoc,
  getDocs: sdk.getDocs,
  setDoc: vi.fn(async (ref, data) => { sdk.writes.push({ ref, data }); }),
  updateDoc: vi.fn(async (ref, data) => { sdk.writes.push({ ref, data }); }),
  serverTimestamp: () => 'synthetic-timestamp',
}));
vi.mock('firebase/storage', async importOriginal => ({
  ...await importOriginal<typeof import('firebase/storage')>(), getStorage: app => ({ app }),
}));
vi.mock('firebase/functions', async importOriginal => ({
  ...await importOriginal<typeof import('firebase/functions')>(), getFunctions: app => ({ app }),
}));
vi.mock('firebase/analytics', () => ({
  isSupported: sdk.supported, getAnalytics: app => ({ app }), logEvent: sdk.logEvent,
}));
Object.defineProperty(window, 'matchMedia', { writable: true, value: () => ({ matches: false, addListener() {}, removeListener() {} }) });
global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
export { sdk };
