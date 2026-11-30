const config = require('../../config');
const { HttpsError } = require('../../services/httpsError');
const { initAdmin } = require('../../services/adminInit');

describe('functions/config (T3.1 lazy init + B4 bridge retirement)', () => {
  describe('exports', () => {
    test('exports the local HttpsError shim (no firebase functions SDK)', () => {
      expect(config.HttpsError).toBe(HttpsError);
    });

    test('does not export a firebase cloud functions compat bridge (retired in B4)', () => {
      expect(config.functions).toBeUndefined();
    });

    test('withErrorHandling rethrows HttpsError instances untouched', async () => {
      const wrapped = config.withErrorHandling(async () => {
        throw new HttpsError('permission-denied', 'No tiene permisos');
      });
      await expect(wrapped({}, { auth: null })).rejects.toMatchObject({
        code: 'permission-denied',
        message: 'No tiene permisos',
      });
    });

    test('withErrorHandling maps unknown errors to internal without leaking', async () => {
      const wrapped = config.withErrorHandling(async () => {
        throw new Error('boom con stack');
      });
      const error = await wrapped({}, { auth: null }).catch((e) => e);
      expect(error).toBeInstanceOf(HttpsError);
      expect(error.code).toBe('internal');
    });
  });

  describe('emulator branch (FIRESTORE_EMULATOR_HOST set by unit setup)', () => {
    test('db and auth are usable without credentials', () => {
      expect(typeof config.db.collection).toBe('function');
      expect(typeof config.auth.getUser).toBe('function');
      expect(() => config.ensureAdmin()).not.toThrow();
    });
  });

  describe('fail-fast branch (no SA, no emulator)', () => {
    test('first db access throws naming FIREBASE_SERVICE_ACCOUNT', () => {
      const saved = {
        FIRESTORE_EMULATOR_HOST: process.env.FIRESTORE_EMULATOR_HOST,
        FIREBASE_AUTH_EMULATOR_HOST: process.env.FIREBASE_AUTH_EMULATOR_HOST,
        FIREBASE_SERVICE_ACCOUNT: process.env.FIREBASE_SERVICE_ACCOUNT,
      };
      delete process.env.FIRESTORE_EMULATOR_HOST;
      delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
      delete process.env.FIREBASE_SERVICE_ACCOUNT;
      try {
        expect(() => config.db.collection('x')).toThrow(/FIREBASE_SERVICE_ACCOUNT/);
      } finally {
        if (saved.FIRESTORE_EMULATOR_HOST !== undefined) {
          process.env.FIRESTORE_EMULATOR_HOST = saved.FIRESTORE_EMULATOR_HOST;
        }
        if (saved.FIREBASE_AUTH_EMULATOR_HOST !== undefined) {
          process.env.FIREBASE_AUTH_EMULATOR_HOST = saved.FIREBASE_AUTH_EMULATOR_HOST;
        }
        if (saved.FIREBASE_SERVICE_ACCOUNT !== undefined) {
          process.env.FIREBASE_SERVICE_ACCOUNT = saved.FIREBASE_SERVICE_ACCOUNT;
        }
      }
    });
  });

  describe('initAdmin shared module', () => {
    function fakeAdmin() {
      return {
        apps: [],
        initializeApp: jest.fn(),
        credential: { cert: jest.fn((x) => x) },
      };
    }

    test('emulator branch uses GOOGLE_CLOUD_PROJECT when set', () => {
      const admin = fakeAdmin();
      initAdmin(admin, { FIRESTORE_EMULATOR_HOST: 'localhost:8080', GOOGLE_CLOUD_PROJECT: 'ejstore-web' });
      expect(admin.initializeApp).toHaveBeenCalledWith({ projectId: 'ejstore-web' });
      expect(admin.credential.cert).not.toHaveBeenCalled();
    });

    test('invalid SA JSON throws naming the problem', () => {
      expect(() => initAdmin(fakeAdmin(), { FIREBASE_SERVICE_ACCOUNT: 'no{' })).toThrow(/JSON válido/);
    });
  });
});
