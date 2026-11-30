// Unit tests for getPublicStats — module-scope TTL cache guard (no IP rate
// limit possible: rateLimiter keys tenantId:identifier, not IP — see publicStats.js).

const {
  getPublicStats,
  resetPublicStatsCache,
  PUBLIC_STATS_CACHE_TTL_MS,
  utcMonthStart,
} = require('../../publicStats');
const admin = require('firebase-admin');
const { HttpsError } = require('../../services/httpsError');

describe('getPublicStats — cache unit contract', () => {
  let getMock;

  beforeEach(() => {
    resetPublicStatsCache();
    // unit setup mocks firebase-admin: collection/where chain returns the mock
    // firestore; .get() is a plain jest.fn on it.
    getMock = admin.firestore().get;
    getMock.mockReset();
    getMock.mockResolvedValue({ size: 7 });
  });

  afterEach(() => {
    resetPublicStatsCache();
    jest.restoreAllMocks();
  });

  it('cold path queries recharges and returns { rechargesThisMonth } integer', async () => {
    const result = await getPublicStats({}, {});
    expect(result).toEqual({ rechargesThisMonth: 7 });
    expect(getMock).toHaveBeenCalledTimes(1);
    expect(admin.firestore().collection).toHaveBeenCalledWith('recharges');
  });

  it('warm cache serves without re-querying (Firestore hammer guard)', async () => {
    await getPublicStats({}, {});
    getMock.mockResolvedValue({ size: 99 });
    const second = await getPublicStats({}, {});
    expect(second).toEqual({ rechargesThisMonth: 7 });
    expect(getMock).toHaveBeenCalledTimes(1);
  });

  it('resetPublicStatsCache forces a fresh query', async () => {
    await getPublicStats({}, {});
    resetPublicStatsCache();
    getMock.mockResolvedValue({ size: 3 });
    const result = await getPublicStats({}, {});
    expect(result).toEqual({ rechargesThisMonth: 3 });
    expect(getMock).toHaveBeenCalledTimes(2);
  });

  it('expired TTL refetches (fresh count replaces cache)', async () => {
    await getPublicStats({}, {});
    const originalNow = Date.now;
    // Jump past TTL so the cache entry is stale
    Date.now = () => originalNow() + PUBLIC_STATS_CACHE_TTL_MS + 1000;
    try {
      getMock.mockResolvedValue({ size: 11 });
      const result = await getPublicStats({}, {});
      expect(result).toEqual({ rechargesThisMonth: 11 });
      expect(getMock).toHaveBeenCalledTimes(2);
    } finally {
      Date.now = originalNow;
    }
  });

  it('cold + query error → fail-closed HttpsError unavailable (frontend hides)', async () => {
    getMock.mockRejectedValue(new Error('firestore down'));
    await expect(getPublicStats({}, {})).rejects.toThrow(HttpsError);
    await expect(getPublicStats({}, {})).rejects.toMatchObject({
      code: 'unavailable',
      message: expect.stringContaining('estadísticas'),
    });
  });

  it('warm + query error → stale cache served (not an error)', async () => {
    await getPublicStats({}, {});
    expect(getMock).toHaveBeenCalledTimes(1);

    const originalNow = Date.now;
    Date.now = () => originalNow() + PUBLIC_STATS_CACHE_TTL_MS + 5000;
    try {
      getMock.mockRejectedValue(new Error('blip'));
      const result = await getPublicStats({}, {});
      expect(result).toEqual({ rechargesThisMonth: 7 });
      // query attempted (expired) but failure fell back to stale
      expect(getMock).toHaveBeenCalledTimes(2);
    } finally {
      Date.now = originalNow;
    }
  });

  it('PUBLIC_STATS_CACHE_TTL_MS is within brief window 5–10 min', () => {
    expect(PUBLIC_STATS_CACHE_TTL_MS).toBe(5 * 60 * 1000);
    expect(PUBLIC_STATS_CACHE_TTL_MS).toBeGreaterThanOrEqual(5 * 60 * 1000);
    expect(PUBLIC_STATS_CACHE_TTL_MS).toBeLessThanOrEqual(10 * 60 * 1000);
  });

  it('utcMonthStart returns first instant of the UTC calendar month', () => {
    expect(utcMonthStart(new Date(Date.UTC(2026, 10, 15, 12, 30))).toISOString())
      .toBe('2026-11-01T00:00:00.000Z');
    expect(utcMonthStart(new Date(Date.UTC(2026, 0, 31, 23, 59))).toISOString())
      .toBe('2026-01-01T00:00:00.000Z');
  });
});
