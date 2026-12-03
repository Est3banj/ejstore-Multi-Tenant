// B1 (T1.1) — createSuperadminBootstrap must be superadmin-only.
// Caller grep evidence (mandatory verify step, recorded in tasks.md):
//   scripts/ e2e/ monitoring/ .github/ docs/ README.md → ZERO real callers,
//   only README.md:493 (docs table row). Disposition = guard (no route removal).

const admin = require('firebase-admin');
const { createSuperadminBootstrap } = require('../../tenants');

admin.firestore.FieldValue = {
  serverTimestamp: jest.fn(() => ({ _serverTimestamp: true })),
};

const mockFirestore = admin.firestore();

describe('B1: createSuperadminBootstrap superadmin guard', () => {
  const data = { uid: 'target-uid', tenantId: 'tenant-x', email: 'target@x.com' };

  beforeEach(() => {
    admin.auth().setCustomUserClaims.mockResolvedValue(undefined);
    mockFirestore.set.mockResolvedValue(undefined);
  });

  test('non-superadmin caller → permission-denied + PERMISO_INSUFICIENTE, no claims written', async () => {
    const context = { auth: { uid: 'caller-1', token: { role: 'admin' } } };

    await expect(createSuperadminBootstrap(data, context))
      .rejects.toMatchObject({
        code: 'permission-denied',
        message: 'Solo superadmins pueden ejecutar el bootstrap',
        details: { code: 'PERMISO_INSUFICIENTE' },
      });

    expect(admin.auth().setCustomUserClaims).not.toHaveBeenCalled();
    expect(mockFirestore.collection).not.toHaveBeenCalledWith('users');
  });

  test('unauthenticated caller → auth error, no claims written', async () => {
    await expect(createSuperadminBootstrap(data, { auth: null }))
      .rejects.toMatchObject({ code: 'unauthenticated', message: 'Debe iniciar sesión' });

    expect(admin.auth().setCustomUserClaims).not.toHaveBeenCalled();
    expect(mockFirestore.collection).not.toHaveBeenCalledWith('users');
  });

  test('superadmin caller → proceeds and sets superadmin claims for the target uid', async () => {
    const context = { auth: { uid: 'superadmin-1', token: { role: 'superadmin' } } };

    const result = await createSuperadminBootstrap(data, context);

    expect(result).toMatchObject({ success: true });
    expect(admin.auth().setCustomUserClaims).toHaveBeenCalledWith('target-uid', {
      tenantId: 'tenant-x',
      role: 'superadmin',
    });
    expect(mockFirestore.collection).toHaveBeenCalledWith('users');
  });
});
