import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createRequire } from 'node:module';
import { createApp } from '../src/app';
import {
  HttpsError,
  ERROR_STATUS_MAP,
  errorStatusFor,
  statusFieldFor,
  errorEnvelope,
} from '../src/errors';

const requireCjs = createRequire(import.meta.url);

const ERROR_TABLE = [
  ['invalid-argument', 400, 'INVALID_ARGUMENT'],
  ['unauthenticated', 401, 'UNAUTHENTICATED'],
  ['permission-denied', 403, 'PERMISSION_DENIED'],
  ['not-found', 404, 'NOT_FOUND'],
  ['already-exists', 409, 'ALREADY_EXISTS'],
  ['failed-precondition', 409, 'FAILED_PRECONDITION'],
  ['resource-exhausted', 429, 'RESOURCE_EXHAUSTED'],
  ['deadline-exceeded', 504, 'DEADLINE_EXCEEDED'],
  ['unavailable', 503, 'UNAVAILABLE'],
  ['unimplemented', 501, 'UNIMPLEMENTED'],
  ['internal', 500, 'INTERNAL'],
];

describe('tabla error-map: 11 códigos, dual code/status', () => {
  it('la tabla exportada cubre exactamente los 11 códigos del spec', () => {
    expect(Object.keys(ERROR_STATUS_MAP).sort()).toEqual(
      ERROR_TABLE.map(([code]) => code).sort()
    );
  });

  for (const [code, httpStatus, statusField] of ERROR_TABLE) {
    it(`${code} → HTTP ${httpStatus} + status ${statusField}`, async () => {
      const fn = `throw_${code.replace(/-/g, '_')}`;
      const registry = {
        [fn]: {
          auth: 'none',
          handler: async () => {
            throw new HttpsError(code, `mensaje ${code}`);
          },
        },
      };
      const app = createApp(registry);
      const res = await request(app).post(`/api/${fn}`).send({ data: {} });
      expect(res.status).toBe(httpStatus);
      expect(res.body).toEqual({
        error: { code, status: statusField, message: `mensaje ${code}` },
      });
    });
  }

  it('código fuera de la tabla (cancelled) → 500 INTERNAL (spec: any unmapped)', async () => {
    const registry = {
      throwCancelled: {
        auth: 'none',
        handler: async () => {
          throw new HttpsError('cancelled', 'Cancelado');
        },
      },
    };
    const app = createApp(registry);
    const res = await request(app).post('/api/throwCancelled').send({ data: {} });
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('cancelled');
    expect(res.body.error.status).toBe('INTERNAL');
  });

  it('details viaja en el envelope solo si el HttpsError lo trae', async () => {
    const registry = {
      throwWithDetails: {
        auth: 'none',
        handler: async () => {
          throw new HttpsError('invalid-argument', 'Falta campo', { field: 'email' });
        },
      },
    };
    const app = createApp(registry);
    const res = await request(app).post('/api/throwWithDetails').send({ data: {} });
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual({ field: 'email' });
  });

  it('statusFieldFor y errorStatusFor son consistentes con la tabla', () => {
    for (const [code, httpStatus, statusField] of ERROR_TABLE) {
      expect(errorStatusFor(code)).toBe(httpStatus);
      expect(statusFieldFor(code)).toBe(statusField);
    }
    expect(errorStatusFor('codigo-desconocido')).toBe(500);
    expect(statusFieldFor('codigo-desconocido')).toBe('INTERNAL');
  });

  it('errorEnvelope produce el dual completo', () => {
    expect(errorEnvelope('permission-denied', 'No tiene permisos')).toEqual({
      error: {
        code: 'permission-denied',
        status: 'PERMISSION_DENIED',
        message: 'No tiene permisos',
      },
    });
  });
});

describe('HttpsError shim (functions/services/httpsError.js)', () => {
  it('shape real: .code lowercase, .message, .details', () => {
    const err = new HttpsError('permission-denied', 'msg', { extra: 1 });
    expect(err.code).toBe('permission-denied');
    expect(err.message).toBe('msg');
    expect(err.details).toEqual({ extra: 1 });
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe('HttpsError');
  });

  it('toJSON() con status canónico UPPER_SNAKE del spec', () => {
    const err = new HttpsError('permission-denied', 'msg');
    expect(err.toJSON()).toEqual({ message: 'msg', status: 'PERMISSION_DENIED' });
  });

  it('toJSON() incluye details solo cuando está definido', () => {
    expect(new HttpsError('not-found', 'msg').toJSON()).not.toHaveProperty('details');
    expect(new HttpsError('not-found', 'msg', 'det').toJSON()).toEqual({
      details: 'det',
      message: 'msg',
      status: 'NOT_FOUND',
    });
  });

  it('valida code desconocido (paridad con el SDK real)', () => {
    expect(() => new HttpsError('no-existe', 'msg')).toThrow('Unknown error code: no-existe.');
  });

  it('instanceof consistente entre dos módulos que lo importan (carga CJS nativa, como en runtime)', () => {
    const { HttpsError: HttpsErrorFromErrors } = requireCjs('../src/errors');
    const { HttpsError: HttpsErrorDirect } = requireCjs('../../functions/services/httpsError');
    expect(HttpsErrorFromErrors).toBe(HttpsErrorDirect);
    const err = new HttpsErrorDirect('unauthenticated', 'msg');
    expect(err).toBeInstanceOf(HttpsErrorFromErrors);
    expect(err).toBeInstanceOf(HttpsError);
  });
});
