import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { makeVerifyBearer } from '../src/middleware';
import { initAdmin } from '../src/firebaseAdmin';

function fakeVerifyIdToken() {
  const impl = vi.fn();
  const verify = makeVerifyBearer(impl);
  return { impl, verify };
}

function authApp(verify) {
  const registry = {
    guarded: {
      auth: 'bearer',
      handler: async (data, context) => ({
        uid: context.auth.uid,
        role: context.auth.token.role,
        data,
      }),
    },
    open: {
      auth: 'none',
      handler: async (data, context) => ({ authed: context.auth !== null }),
    },
  };
  return createApp(registry, { verifyBearer: verify });
}

describe('verifyBearer → context.auth parity', () => {
  it('token válido → handler corre con {auth:{uid, token: decoded}}', async () => {
    const { impl, verify } = fakeVerifyIdToken();
    impl.mockResolvedValue({ uid: 'u1', role: 'admin', tenantId: 't1' });
    const app = authApp(verify);
    const res = await request(app)
      .post('/api/guarded')
      .set('Authorization', 'Bearer tok-valido')
      .send({ data: { x: 1 } });
    expect(res.status).toBe(200);
    expect(res.body.result).toEqual({ uid: 'u1', role: 'admin', data: { x: 1 } });
    expect(impl).toHaveBeenCalledWith('tok-valido');
  });

  it('token inválido (verifyIdToken rechaza) → 401 y el handler NO ejecuta', async () => {
    const { impl, verify } = fakeVerifyIdToken();
    impl.mockRejectedValue(new Error('token expirado'));
    const handlerSpy = vi.fn(async () => ({ ok: true }));
    const app = createApp(
      { guarded: { auth: 'bearer', handler: handlerSpy } },
      { verifyBearer: verify }
    );
    const res = await request(app)
      .post('/api/guarded')
      .set('Authorization', 'Bearer token-basado')
      .send({ data: {} });
    expect(res.status).toBe(401);
    expect(res.body).toEqual({
      error: { code: 'unauthenticated', status: 'UNAUTHENTICATED', message: 'Debe iniciar sesión' },
    });
    expect(handlerSpy).not.toHaveBeenCalled();
  });

  it('header malformado (sin Bearer) → 401 sin llamar verifyIdToken', async () => {
    const { impl, verify } = fakeVerifyIdToken();
    const handlerSpy = vi.fn(async () => ({ ok: true }));
    const app = createApp(
      { guarded: { auth: 'bearer', handler: handlerSpy } },
      { verifyBearer: verify }
    );
    const res = await request(app)
      .post('/api/guarded')
      .set('Authorization', 'Basic xyz')
      .send({ data: {} });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('unauthenticated');
    expect(handlerSpy).not.toHaveBeenCalled();
    expect(impl).not.toHaveBeenCalled();
  });

  it('bearer route sin header → 401 (mensaje paridad handlers originales)', async () => {
    const { verify } = fakeVerifyIdToken();
    const handlerSpy = vi.fn(async () => ({ ok: true }));
    const app = createApp(
      { guarded: { auth: 'bearer', handler: handlerSpy } },
      { verifyBearer: verify }
    );
    const res = await request(app).post('/api/guarded').send({ data: {} });
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Debe iniciar sesión');
    expect(handlerSpy).not.toHaveBeenCalled();
  });

  it("auth 'none' sin header → 200 con context.auth null", async () => {
    const { verify } = fakeVerifyIdToken();
    const app = authApp(verify);
    const res = await request(app).post('/api/open').send({ data: {} });
    expect(res.status).toBe(200);
    expect(res.body.result).toEqual({ authed: false });
  });

  it("auth 'none' con Authorization inválido → best-effort, sigue 200", async () => {
    const { impl, verify } = fakeVerifyIdToken();
    impl.mockRejectedValue(new Error('bad token'));
    const app = authApp(verify);
    const res = await request(app)
      .post('/api/open')
      .set('Authorization', 'Bearer vencido')
      .send({ data: {} });
    expect(res.status).toBe(200);
    expect(res.body.result).toEqual({ authed: false });
  });

  it("auth 'none' con Authorization válido → context poblado", async () => {
    const { impl, verify } = fakeVerifyIdToken();
    impl.mockResolvedValue({ uid: 'u2', role: 'client' });
    const app = authApp(verify);
    const res = await request(app)
      .post('/api/open')
      .set('Authorization', 'Bearer bueno')
      .send({ data: {} });
    expect(res.status).toBe(200);
    expect(res.body.result).toEqual({ authed: true });
  });
});

describe('initAdmin: emulador | SA | fail-fast', () => {
  function fakeAdmin() {
    return {
      apps: [],
      initializeApp: vi.fn(),
      credential: { cert: vi.fn((x) => x) },
    };
  }

  it('sin SA y sin emulador → throw nombrando FIREBASE_SERVICE_ACCOUNT', () => {
    expect(() => initAdmin(fakeAdmin(), {})).toThrow(/FIREBASE_SERVICE_ACCOUNT/);
  });

  it('SA inválida (JSON malformado) → throw nombrando el problema', () => {
    expect(() => initAdmin(fakeAdmin(), { FIREBASE_SERVICE_ACCOUNT: 'no-json{' })).toThrow(
      /JSON válido/
    );
  });

  it('con FIRESTORE_EMULATOR_HOST → init sin credencial', () => {
    const admin = fakeAdmin();
    initAdmin(admin, { FIRESTORE_EMULATOR_HOST: 'localhost:8080' });
    expect(admin.initializeApp).toHaveBeenCalledWith({ projectId: expect.any(String) });
    expect(admin.credential.cert).not.toHaveBeenCalled();
  });

  it('con FIREBASE_AUTH_EMULATOR_HOST → init sin credencial', () => {
    const admin = fakeAdmin();
    initAdmin(admin, { FIREBASE_AUTH_EMULATOR_HOST: 'localhost:9099' });
    expect(admin.initializeApp).toHaveBeenCalledWith({ projectId: expect.any(String) });
  });

  it('GOOGLE_CLOUD_PROJECT seteado → se usa como projectId en rama emulador', () => {
    const admin = fakeAdmin();
    initAdmin(admin, {
      FIRESTORE_EMULATOR_HOST: 'localhost:8080',
      GOOGLE_CLOUD_PROJECT: 'ejstore-web',
    });
    expect(admin.initializeApp).toHaveBeenCalledWith({ projectId: 'ejstore-web' });
  });

  it('con FIREBASE_SERVICE_ACCOUNT JSON válido → init con cert', () => {
    const admin = fakeAdmin();
    initAdmin(admin, {
      FIREBASE_SERVICE_ACCOUNT: JSON.stringify({
        project_id: 'ejstore-web',
        client_email: 'sa@ejstore-web.iam.gserviceaccount.com',
        private_key: 'fake',
      }),
    });
    expect(admin.credential.cert).toHaveBeenCalledWith(
      expect.objectContaining({ project_id: 'ejstore-web' })
    );
    expect(admin.initializeApp).toHaveBeenCalled();
  });

  it('init idempotente: si apps ya tiene una app, no re-inicializa', () => {
    const admin = { ...fakeAdmin(), apps: [{}] };
    initAdmin(admin, {});
    expect(admin.initializeApp).not.toHaveBeenCalled();
  });
});
