import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { DEFAULT_ORIGINS, getAllowedOrigins } from '../src/config';

function corsApp(handlerSpy) {
  const registry = {
    echo: { auth: 'none', handler: handlerSpy || (async () => ({ ok: true })) },
  };
  return createApp(registry);
}

describe('CORS allowlist exacta', () => {
  it('defaults son los dominios canónicos de Hosting + el origin del panel admin', () => {
    expect(DEFAULT_ORIGINS).toEqual([
      'https://ejstore-web.web.app',
      'https://ejstore-web.firebaseapp.com',
      'https://admin.ejstreaming.shop',
      'https://ejstreaming.shop',
    ]);
    expect(getAllowedOrigins()).toEqual(expect.arrayContaining(DEFAULT_ORIGINS));
  });

  it('ALLOWED_ORIGINS csv agrega orígenes extra', () => {
    const prev = process.env.ALLOWED_ORIGINS;
    process.env.ALLOWED_ORIGINS = 'https://ejstore.com, https://staging.ejstore.com';
    try {
      const origins = getAllowedOrigins();
      expect(origins).toContain('https://ejstore.com');
      expect(origins).toContain('https://staging.ejstore.com');
      expect(origins).toEqual(expect.arrayContaining(DEFAULT_ORIGINS));
    } finally {
      if (prev === undefined) delete process.env.ALLOWED_ORIGINS;
      else process.env.ALLOWED_ORIGINS = prev;
    }
  });

  it.each(DEFAULT_ORIGINS)('POST desde %s → 200 con ACAO exacto', async (origin) => {
    const app = corsApp();
    const res = await request(app).post('/api/echo').set('Origin', origin).send({ data: {} });
    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe(origin);
  });

  it.each(DEFAULT_ORIGINS)(
    'preflight OPTIONS desde %s → 204 con POST/Content-Type/Authorization',
    async (origin) => {
      const app = corsApp();
      const res = await request(app)
        .options('/api/echo')
        .set('Origin', origin)
        .set('Access-Control-Request-Method', 'POST');
      expect(res.status).toBe(204);
      expect(res.headers['access-control-allow-origin']).toBe(origin);
      expect(res.headers['access-control-allow-headers']).toContain('Content-Type');
      expect(res.headers['access-control-allow-headers']).toContain('Authorization');
      expect(res.headers['access-control-allow-methods']).toContain('POST');
    }
  );

  it('origen dev localhost:5173 permitido fuera de production', async () => {
    const app = corsApp();
    const res = await request(app)
      .post('/api/echo')
      .set('Origin', 'http://localhost:5173')
      .send({ data: {} });
    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });

  it('POST desde origin ajeno → 403 dual envelope, SIN ACAO, handler no ejecuta', async () => {
    const spy = vi.fn(async () => ({ ok: true }));
    const app = corsApp(spy);
    const res = await request(app)
      .post('/api/echo')
      .set('Origin', 'https://evil.example')
      .send({ data: {} });
    expect(res.status).toBe(403);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
    expect(res.body).toEqual({
      error: {
        code: 'permission-denied',
        status: 'PERMISSION_DENIED',
        message: 'Origin no permitido',
      },
    });
    expect(spy).not.toHaveBeenCalled();
  });

  it('preflight OPTIONS desde origin ajeno → 204 mudo (sin ACAO ni allow-headers)', async () => {
    const app = corsApp();
    const res = await request(app)
      .options('/api/echo')
      .set('Origin', 'https://evil.example')
      .set('Access-Control-Request-Method', 'POST');
    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
    expect(res.headers['access-control-allow-headers']).toBeUndefined();
  });

  it('variante con subdominio falso → SIN ACAO (match exacto, sin wildcards)', async () => {
    const app = corsApp();
    const res = await request(app)
      .post('/api/echo')
      .set('Origin', 'https://x-ejstore-web.web.app')
      .send({ data: {} });
    expect(res.status).toBe(403);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('POST sin header Origin (curl/server-to-server) → pasa sin ACAO', async () => {
    const app = corsApp();
    const res = await request(app).post('/api/echo').send({ data: {} });
    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});
