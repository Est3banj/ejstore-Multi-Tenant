// createAdmin — superadmin-only callable: validation, duplicate email,
// happy path (claims + users doc) and rollback when post-create steps fail.
// Unit scope: firebase-admin mocked in tests/setup.js (no emulator needed).

const admin = require('firebase-admin');
const { createAdmin } = require('../../auth');

admin.firestore.FieldValue = {
  serverTimestamp: jest.fn(() => ({ _serverTimestamp: true })),
};

const mockFirestore = admin.firestore();
const mockAuth = admin.auth();

const ctxSuperadmin = () => ({ auth: { uid: 'sa-1', token: { role: 'superadmin' } } });
const validData = () => ({
  email: 'new-admin@test.com',
  password: 'password123',
  tenantId: 'tenant-x',
});

describe('createAdmin — guards de auth y validación', () => {
  beforeEach(() => {
    mockFirestore.get.mockResolvedValue({ exists: true });
    mockAuth.createUser.mockResolvedValue({ uid: 'uid-new-1' });
    mockAuth.setCustomUserClaims.mockResolvedValue(undefined);
    mockFirestore.set.mockResolvedValue(undefined);
  });

  test('unauthenticated → unauthenticated (HTTP 401), no user created', async () => {
    await expect(createAdmin(validData(), { auth: null }))
      .rejects.toMatchObject({ code: 'unauthenticated', message: 'Debe iniciar sesión' });

    expect(mockAuth.createUser).not.toHaveBeenCalled();
  });

  test('non-superadmin caller → permission-denied (HTTP 403), no user created', async () => {
    const context = { auth: { uid: 'u1', token: { role: 'admin' } } };

    await expect(createAdmin(validData(), context))
      .rejects.toMatchObject({
        code: 'permission-denied',
        message: 'Solo superadmins pueden crear administradores',
      });

    expect(mockAuth.createUser).not.toHaveBeenCalled();
  });

  test.each([
    ['missing email', { ...validData(), email: '' }, 'El email es requerido'],
    ['bad email format', { ...validData(), email: 'not-an-email' }, 'El formato del email no es válido'],
    ['missing password', { ...validData(), password: undefined }, 'La contraseña debe tener mínimo 8 caracteres'],
    ['short password', { ...validData(), password: '1234567' }, 'La contraseña debe tener mínimo 8 caracteres'],
    ['missing tenantId', { ...validData(), tenantId: '' }, 'El tenant es requerido'],
    ['invalid role', { ...validData(), role: 'superadmin' }, "El rol debe ser 'admin' o 'reseller'"],
  ])('%s → invalid-argument (HTTP 400), no user created', async (_label, data, message) => {
    await expect(createAdmin(data, ctxSuperadmin()))
      .rejects.toMatchObject({ code: 'invalid-argument', message });

    expect(mockAuth.createUser).not.toHaveBeenCalled();
  });

  test('tenant inexistente → invalid-argument, no user created', async () => {
    mockFirestore.get.mockResolvedValue({ exists: false });

    await expect(createAdmin(validData(), ctxSuperadmin()))
      .rejects.toMatchObject({ code: 'invalid-argument', message: 'El tenant indicado no existe' });

    expect(mockAuth.createUser).not.toHaveBeenCalled();
  });

  test('email duplicado (auth/email-already-exists) → already-exists (HTTP 409)', async () => {
    mockAuth.createUser.mockRejectedValue({ code: 'auth/email-already-exists' });

    await expect(createAdmin(validData(), ctxSuperadmin()))
      .rejects.toMatchObject({ code: 'already-exists', message: 'Ese email ya está registrado' });

    expect(mockAuth.setCustomUserClaims).not.toHaveBeenCalled();
  });

  test('email duplicado (auth/email-already-in-use, paridad enunciado) → already-exists', async () => {
    mockAuth.createUser.mockRejectedValue({ code: 'auth/email-already-in-use' });

    await expect(createAdmin(validData(), ctxSuperadmin()))
      .rejects.toMatchObject({ code: 'already-exists', message: 'Ese email ya está registrado' });
  });
});

describe('createAdmin — happy path', () => {
  beforeEach(() => {
    mockFirestore.get.mockResolvedValue({ exists: true });
    mockAuth.createUser.mockResolvedValue({ uid: 'uid-new-2' });
    mockAuth.setCustomUserClaims.mockResolvedValue(undefined);
    mockFirestore.set.mockResolvedValue(undefined);
  });

  test('crea usuario, setea claims {role,tenantId} y escribe users/{uid}', async () => {
    const result = await createAdmin(validData(), ctxSuperadmin());

    expect(result).toEqual({ success: true, uid: 'uid-new-2' });
    expect(mockAuth.createUser).toHaveBeenCalledWith({
      email: 'new-admin@test.com',
      password: 'password123',
    });
    expect(mockAuth.setCustomUserClaims).toHaveBeenCalledWith('uid-new-2', {
      role: 'admin',
      tenantId: 'tenant-x',
    });
    expect(mockFirestore.collection).toHaveBeenCalledWith('users');
    expect(mockFirestore.set).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'new-admin@test.com',
        role: 'admin',
        tenantId: 'tenant-x',
        createdAt: { _serverTimestamp: true },
        updatedAt: { _serverTimestamp: true },
      })
    );
  });

  test('role omitido → default admin; role reseller → claims reseller', async () => {
    await createAdmin(validData(), ctxSuperadmin());
    expect(mockAuth.setCustomUserClaims).toHaveBeenLastCalledWith('uid-new-2', {
      role: 'admin',
      tenantId: 'tenant-x',
    });

    mockAuth.createUser.mockResolvedValue({ uid: 'uid-new-3' });
    await createAdmin({ ...validData(), role: 'reseller' }, ctxSuperadmin());
    expect(mockAuth.setCustomUserClaims).toHaveBeenLastCalledWith('uid-new-3', {
      role: 'reseller',
      tenantId: 'tenant-x',
    });
  });
});

describe('createAdmin — rollback si falla un paso posterior a createUser', () => {
  beforeEach(() => {
    mockFirestore.get.mockResolvedValue({ exists: true });
    mockAuth.createUser.mockResolvedValue({ uid: 'uid-rollback' });
    mockAuth.deleteUser.mockResolvedValue(undefined);
  });

  test('setCustomUserClaims falla → deleteUser (rollback) + internal, users doc no escrito', async () => {
    mockAuth.setCustomUserClaims.mockRejectedValue(new Error('claims boom'));

    await expect(createAdmin(validData(), ctxSuperadmin()))
      .rejects.toMatchObject({ code: 'internal', message: 'Error al configurar el usuario' });

    expect(mockAuth.deleteUser).toHaveBeenCalledWith('uid-rollback');
    expect(mockFirestore.set).not.toHaveBeenCalled();
  });

  test('users doc write falla → deleteUser (rollback) + internal', async () => {
    mockAuth.setCustomUserClaims.mockResolvedValue(undefined);
    mockFirestore.set.mockRejectedValue(new Error('firestore boom'));

    await expect(createAdmin(validData(), ctxSuperadmin()))
      .rejects.toMatchObject({ code: 'internal' });

    expect(mockAuth.deleteUser).toHaveBeenCalledWith('uid-rollback');
  });

  test('rollback también falla → el error original NO se enmascara (internal, deleteUser intentado)', async () => {
    mockAuth.setCustomUserClaims.mockRejectedValue(new Error('claims boom'));
    mockAuth.deleteUser.mockRejectedValue(new Error('rollback boom'));

    await expect(createAdmin(validData(), ctxSuperadmin()))
      .rejects.toMatchObject({ code: 'internal', message: 'Error al configurar el usuario' });

    expect(mockAuth.deleteUser).toHaveBeenCalledWith('uid-rollback');
  });
});
