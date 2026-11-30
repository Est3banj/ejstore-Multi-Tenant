import { describe, it, expect, vi, afterEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { HttpsError } from '../src/errors';

function testRegistry() {
  return {
    ping: { auth: 'none', handler: async () => ({ pong: true }) },
    echoData: { auth: 'none', handler: async (data) => ({ received: data }) },
    throwFailedPrecondition: {
      auth: 'none',
      handler: async () => {
        throw new HttpsError('failed-precondition', 'Saldo insuficiente');
      },
    },
    boom: {
      auth: 'none',
      handler: async () => {
        throw new TypeError('crash interno con detalle sensible');
      },
    },
  };
}

describe('envelope callable {data} → {result}', () => {
  const app = createApp(testRegistry());

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('200 con {result} para handler registrado', async () => {
    const res = await request(app).post('/api/ping').send({ data: {} });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ result: { pong: true } });
  });

  it('result deep-equal al valor devuelto por el handler', async () => {
    const payload = { saldo: 1500, items: [{ id: 'a' }] };
    const res = await request(app).post('/api/echoData').send({ data: payload });
    expect(res.status).toBe(200);
    expect(res.body.result).toEqual({ received: payload });
  });

  it('body {} sin campo data NO es 400 — handler recibe null', async () => {
    const res = await request(app).post('/api/echoData').send({});
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ result: { received: null } });
  });

  it('data:null es válido', async () => {
    const res = await request(app).post('/api/echoData').send({ data: null });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ result: { received: null } });
  });

  it('data falsy (0) se preserva', async () => {
    const res = await request(app).post('/api/echoData').send({ data: 0 });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ result: { received: 0 } });
  });

  it('404 envelope dual para función desconocida', async () => {
    const res = await request(app).post('/api/noExiste').send({ data: {} });
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: { code: 'not-found', status: 'NOT_FOUND', message: 'Función no encontrada' },
    });
  });

  it('GET a /api/* (solo POST) → 404 envelope', async () => {
    const res = await request(app).get('/api/ping');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('not-found');
  });

  it('HttpsError mapea al dual {code,status,message} con HTTP status canónico', async () => {
    const res = await request(app).post('/api/throwFailedPrecondition').send({ data: {} });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      error: {
        code: 'failed-precondition',
        status: 'FAILED_PRECONDITION',
        message: 'Saldo insuficiente',
      },
    });
  });

  it('excepción no-HttpsError → 500 internal genérico sin stack ni internals', async () => {
    const res = await request(app).post('/api/boom').send({ data: {} });
    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      error: { code: 'internal', status: 'INTERNAL', message: 'Error interno del servidor' },
    });
    const raw = JSON.stringify(res.body);
    expect(raw).not.toContain('TypeError');
    expect(raw).not.toContain('sensible');
    expect(raw).not.toContain('stack');
    expect(raw).not.toContain('at ');
  });

  it('JSON malformado → 400 invalid-argument', async () => {
    const res = await request(app)
      .post('/api/ping')
      .set('Content-Type', 'application/json')
      .send('{bad json');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('invalid-argument');
    expect(res.body.error.status).toBe('INVALID_ARGUMENT');
  });

  it('GET /api/health → 200 {status:ok} sin auth', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });
});
