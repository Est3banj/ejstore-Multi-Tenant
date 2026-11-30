// FF ID verification (spec:compra-diamantes-freefire — verificación de ID en el
// blur del campo diamantes). Upstream: freefirecommunity /api/v1/info con
// FF_API_KEY + UA custom (FW_002). Mocks: fetch global + rateLimiter.

jest.mock('../../services/rateLimiter', () => ({
  getRateLimitConfig: jest.fn(),
  slidingWindowRateLimit: jest.fn(),
}));

const rateLimiter = require('../../services/rateLimiter');
const { verifyFreeFireId, clearFreeFireVerifyState } = require('../../verifyFreeFireId');
const { logger } = require('../../utils/logger');

const API_KEY = 'ff-test-secret-key-do-not-leak';
const VALID_UID = '390577839';
const UA = 'ejstore/1.0 (+https://ejstreaming.shop)';

const authedCtx = { auth: { uid: 'user-ff-1', token: { email: 'cliente@test.com' } } };

const jsonResponse = (status, body) => ({
  status,
  ok: status >= 200 && status < 300,
  json: async () => body,
});

const okBody = { basicInfo: { nickname: 'ElTuerto', level: 62, likes: 15 } };

const logDump = () =>
  ['info', 'warn', 'error', 'debug'].flatMap((method) =>
    (logger[method].mock?.calls || []).map((args) => JSON.stringify(args))
  ).join('\n');

describe('verifyFreeFireId handler', () => {
  const originalFetch = global.fetch;
  const originalKey = process.env.FF_API_KEY;

  beforeAll(() => {
    process.env.FF_API_KEY = API_KEY;
  });

  afterAll(() => {
    if (originalKey === undefined) delete process.env.FF_API_KEY;
    else process.env.FF_API_KEY = originalKey;
  });

  beforeEach(() => {
    clearFreeFireVerifyState();
    global.fetch = jest.fn();
    rateLimiter.getRateLimitConfig.mockReturnValue({ limit: 15, windowMs: 60000 });
    rateLimiter.slidingWindowRateLimit.mockResolvedValue({
      allowed: true,
      remaining: 14,
      retryAfter: null,
      resetTime: Date.now() + 60000,
      total: 1,
    });
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.useRealTimers();
  });

  test('upstream contract: region=br, x-api-key, custom UA sin tokens de librería, timeout 8s', async () => {
    global.fetch.mockResolvedValue(jsonResponse(200, okBody));

    const result = await verifyFreeFireId({ freeFireId: VALID_UID }, authedCtx);

    expect(result).toEqual({ ok: true, nickname: 'ElTuerto', level: 62, likes: 15 });
    expect(global.fetch).toHaveBeenCalledTimes(1);
    const [url, init] = global.fetch.mock.calls[0];
    expect(url).toBe(`https://developers.freefirecommunity.com/api/v1/info?region=br&uid=${VALID_UID}`);
    expect(init.headers['x-api-key']).toBe(API_KEY);
    expect(init.headers['User-Agent']).toBe(UA);
    expect(init.headers['User-Agent'].length).toBeGreaterThanOrEqual(10);
    expect(init.headers['User-Agent']).not.toMatch(/axios|node-fetch|undici|got|superagent|curl|wget|lib/i);
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  test('200 → ok + cached: second call served from cache (0 upstream)', async () => {
    global.fetch.mockResolvedValue(jsonResponse(200, okBody));

    const first = await verifyFreeFireId({ freeFireId: VALID_UID }, authedCtx);
    const second = await verifyFreeFireId({ freeFireId: VALID_UID }, authedCtx);

    expect(first.ok).toBe(true);
    expect(second).toEqual(first);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  test('404 → {ok:false, reason:NOT_FOUND} + cached (second call 0 upstream)', async () => {
    global.fetch.mockResolvedValue(jsonResponse(404, { error: 'Player data not found!' }));

    const first = await verifyFreeFireId({ freeFireId: '12345678' }, authedCtx);
    const second = await verifyFreeFireId({ freeFireId: '12345678' }, authedCtx);

    expect(first).toEqual({ ok: false, reason: 'NOT_FOUND' });
    expect(second).toEqual(first);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  test('500 → UNAVAILABLE y NO cacheado (second call vuelve a upstream)', async () => {
    global.fetch.mockResolvedValue(jsonResponse(500, { error: 'boom' }));

    const first = await verifyFreeFireId({ freeFireId: '223344556' }, authedCtx);
    const second = await verifyFreeFireId({ freeFireId: '223344556' }, authedCtx);

    expect(first).toEqual({ ok: false, reason: 'UNAVAILABLE' });
    expect(second).toEqual({ ok: false, reason: 'UNAVAILABLE' });
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  test('timeout / error de red → UNAVAILABLE y NO cacheado', async () => {
    global.fetch.mockRejectedValueOnce(Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' }));

    const first = await verifyFreeFireId({ freeFireId: '334455667' }, authedCtx);
    expect(first).toEqual({ ok: false, reason: 'UNAVAILABLE' });

    global.fetch.mockResolvedValue(jsonResponse(200, okBody));
    const second = await verifyFreeFireId({ freeFireId: '334455667' }, authedCtx);
    expect(second.ok).toBe(true);
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  test('401/403 (key o firewall) y 429 (cuota upstream) → UNAVAILABLE, sin cachear', async () => {
    global.fetch.mockResolvedValueOnce(jsonResponse(401, {}));
    expect(await verifyFreeFireId({ freeFireId: '445566778' }, authedCtx)).toEqual({ ok: false, reason: 'UNAVAILABLE' });

    global.fetch.mockResolvedValueOnce(jsonResponse(403, {}));
    expect(await verifyFreeFireId({ freeFireId: '445566778' }, authedCtx)).toEqual({ ok: false, reason: 'UNAVAILABLE' });

    global.fetch.mockResolvedValueOnce(jsonResponse(429, {}));
    expect(await verifyFreeFireId({ freeFireId: '445566778' }, authedCtx)).toEqual({ ok: false, reason: 'UNAVAILABLE' });

    expect(global.fetch).toHaveBeenCalledTimes(3);
  });

  test('sin FF_API_KEY → UNAVAILABLE fail-closed (sin request)', async () => {
    delete process.env.FF_API_KEY;
    try {
      const result = await verifyFreeFireId({ freeFireId: VALID_UID }, authedCtx);
      expect(result).toEqual({ ok: false, reason: 'UNAVAILABLE' });
      expect(global.fetch).not.toHaveBeenCalled();
    } finally {
      process.env.FF_API_KEY = API_KEY;
    }
  });

  test('single-flight: dos llamadas concurrentes del mismo uid → 1 upstream', async () => {
    let releaseFetch;
    global.fetch.mockReturnValue(new Promise((resolve) => { releaseFetch = () => resolve(jsonResponse(200, okBody)); }));

    const first = verifyFreeFireId({ freeFireId: VALID_UID }, authedCtx);
    const second = verifyFreeFireId({ freeFireId: VALID_UID }, authedCtx);
    await new Promise((resolve) => setImmediate(resolve));
    releaseFetch();

    const [a, b] = await Promise.all([first, second]);
    expect(a).toEqual({ ok: true, nickname: 'ElTuerto', level: 62, likes: 15 });
    expect(b).toEqual(a);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  test('cache positivo TTL 1h: expira y vuelve a consultar', async () => {
    global.fetch.mockResolvedValue(jsonResponse(200, okBody));
    jest.useFakeTimers({ now: new Date('2026-01-01T00:00:00Z') });

    await verifyFreeFireId({ freeFireId: VALID_UID }, authedCtx);
    expect(global.fetch).toHaveBeenCalledTimes(1);

    jest.setSystemTime(new Date('2026-01-01T00:59:00Z'));
    await verifyFreeFireId({ freeFireId: VALID_UID }, authedCtx);
    expect(global.fetch).toHaveBeenCalledTimes(1);

    jest.setSystemTime(new Date('2026-01-01T01:01:00Z'));
    await verifyFreeFireId({ freeFireId: VALID_UID }, authedCtx);
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  test('cache NOT_FOUND TTL 10min: expira y vuelve a consultar', async () => {
    global.fetch.mockResolvedValue(jsonResponse(404, { error: 'Player data not found!' }));
    jest.useFakeTimers({ now: new Date('2026-01-01T00:00:00Z') });

    await verifyFreeFireId({ freeFireId: '12345678' }, authedCtx);
    expect(global.fetch).toHaveBeenCalledTimes(1);

    jest.setSystemTime(new Date('2026-01-01T00:09:00Z'));
    await verifyFreeFireId({ freeFireId: '12345678' }, authedCtx);
    expect(global.fetch).toHaveBeenCalledTimes(1);

    jest.setSystemTime(new Date('2026-01-01T00:11:00Z'));
    await verifyFreeFireId({ freeFireId: '12345678' }, authedCtx);
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  test('rate limit agotado → resource-exhausted, sin upstream (fail-closed)', async () => {
    rateLimiter.slidingWindowRateLimit.mockResolvedValueOnce({ allowed: false, remaining: 0, retryAfter: 42 });

    await expect(verifyFreeFireId({ freeFireId: VALID_UID }, authedCtx)).rejects.toMatchObject({
      code: 'resource-exhausted',
    });
    expect(global.fetch).not.toHaveBeenCalled();
    expect(rateLimiter.getRateLimitConfig).toHaveBeenCalledWith('ffverify');
    expect(rateLimiter.slidingWindowRateLimit).toHaveBeenCalledWith('ffverify', 'user-ff-1', 15, 60000);
  });

  test('rate limiter caído → el error propaga (fail-closed, sin upstream)', async () => {
    rateLimiter.slidingWindowRateLimit.mockRejectedValueOnce(new Error('store down'));

    await expect(verifyFreeFireId({ freeFireId: VALID_UID }, authedCtx)).rejects.toThrow('store down');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test.each([
    ['7 dígitos', '1234567'],
    ['13 dígitos', '1234567890123'],
    ['letras', '1234567a'],
    ['vacío', ''],
    ['no string', 12345678],
    ['ausente', undefined],
  ])('formato inválido (%s) → FF_ID_INVALIDO, sin upstream', async (_label, freeFireId) => {
    await expect(verifyFreeFireId({ freeFireId }, authedCtx)).rejects.toMatchObject({
      code: 'invalid-argument',
      details: { code: 'FF_ID_INVALIDO' },
    });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test('sin auth → unauthenticated (el registry además responde 401)', async () => {
    await expect(verifyFreeFireId({ freeFireId: VALID_UID }, { auth: null })).rejects.toMatchObject({
      code: 'unauthenticated',
    });
    expect(global.fetch).not.toHaveBeenCalled();
    expect(rateLimiter.slidingWindowRateLimit).not.toHaveBeenCalled();
  });

  test('la API key jamás aparece en la respuesta ni en los logs', async () => {
    global.fetch.mockResolvedValue(jsonResponse(200, okBody));
    ['info', 'warn', 'error', 'debug'].forEach((m) => logger[m].mockClear());

    const okResult = await verifyFreeFireId({ freeFireId: VALID_UID }, authedCtx);
    rateLimiter.slidingWindowRateLimit.mockResolvedValueOnce({ allowed: false, remaining: 0, retryAfter: 10 });
    let limitedError = null;
    try {
      await verifyFreeFireId({ freeFireId: '556677889' }, authedCtx);
    } catch (err) {
      limitedError = err;
    }
    global.fetch.mockResolvedValueOnce(jsonResponse(500, {}));
    const unavailable = await verifyFreeFireId({ freeFireId: '667788990' }, authedCtx);

    expect(JSON.stringify(okResult)).not.toContain(API_KEY);
    expect(JSON.stringify(unavailable)).not.toContain(API_KEY);
    expect(limitedError).toBeTruthy();
    expect(limitedError.message).not.toContain(API_KEY);

    const dump = logDump();
    expect(dump).not.toContain(API_KEY);
    expect(dump).toContain('ff.verify.outcome');
    expect(dump).not.toMatch(/"x-api-key"/);
  });
});
