// Integration tests for getPublicStats against the Firestore emulator.
// Calendar month = UTC (documented in functions/publicStats.js).

jest.mock('../../services/notificationTriggers', () => ({
  notifyNewRechargeOnce: jest.fn().mockResolvedValue({ notified: false }),
}));

const admin = require('firebase-admin');
const {
  getPublicStats,
  resetPublicStatsCache,
} = require('../../publicStats');

describe('getPublicStats integration', () => {
  let db;
  const seededIds = [];

  beforeAll(() => {
    if (admin.apps.length === 0) {
      admin.initializeApp({ projectId: 'demo-ejstore' });
    }
    db = admin.firestore();
  });

  afterEach(() => {
    resetPublicStatsCache();
  });

  afterAll(async () => {
    // Only delete docs this suite created (no whole-collection wipes — R-B).
    await Promise.all(seededIds.map((id) => db.collection('recharges').doc(id).delete().catch(() => {})));
    seededIds.length = 0;
  });

  async function seedRecharge(createdAt) {
    const ref = db.collection('recharges').doc();
    await ref.set({
      userId: `stats-user-${ref.id}`,
      resellerId: null,
      customerName: 'Stats Fixture',
      customerPhone: '+573000000000',
      amount: 1000,
      tenantId: 'tenant-public-stats',
      transferProof: null,
      status: 'pending',
      createdAt: admin.firestore.Timestamp.fromDate(createdAt),
    });
    seededIds.push(ref.id);
    return ref.id;
  }

  it('public 200 shape: { rechargesThisMonth: integer } — no PII fields', async () => {
    resetPublicStatsCache();
    const result = await getPublicStats({}, { auth: null });

    expect(result).toHaveProperty('rechargesThisMonth');
    expect(Number.isInteger(result.rechargesThisMonth)).toBe(true);
    expect(result.rechargesThisMonth).toBeGreaterThanOrEqual(0);
    expect(Object.keys(result).sort()).toEqual(['rechargesThisMonth']);
    // Never leak ids/emails/amounts
    expect(JSON.stringify(result)).not.toMatch(/@|userId|customerName|amount/i);
  });

  it('count matches seeded docs created this UTC calendar month (excludes last month)', async () => {
    resetPublicStatsCache();

    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const lastMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 15));

    const baseline = await getPublicStats({}, {});
    const baselineCount = baseline.rechargesThisMonth;

    await seedRecharge(monthStart);
    await seedRecharge(new Date(now.getTime() - 60_000)); // 1 min ago, same month
    await seedRecharge(lastMonth); // previous month — must NOT count

    resetPublicStatsCache();
    const after = await getPublicStats({}, {});
    expect(after.rechargesThisMonth).toBe(baselineCount + 2);
  });

  it('cache behavior: second call does not pick up a doc added mid-window until reset', async () => {
    resetPublicStatsCache();
    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

    const first = await getPublicStats({}, {});
    await seedRecharge(monthStart);

    const second = await getPublicStats({}, {});
    expect(second.rechargesThisMonth).toBe(first.rechargesThisMonth);

    resetPublicStatsCache();
    const third = await getPublicStats({}, {});
    expect(third.rechargesThisMonth).toBe(first.rechargesThisMonth + 1);
  });

  it('shape stability: concurrent-ish double call returns same integer shape', async () => {
    resetPublicStatsCache();
    const [a, b] = await Promise.all([getPublicStats({}, {}), getPublicStats({}, {})]);
    expect(typeof a.rechargesThisMonth).toBe('number');
    expect(typeof b.rechargesThisMonth).toBe('number');
    expect(Number.isInteger(a.rechargesThisMonth)).toBe(true);
  });
});
