// Monitoring no-op tests — the unit setup mocks ../services/monitoring for all
// unit suites, so the real module is loaded via jest.requireActual.

process.env.SKIP_GCP_MONITORING = '1';

describe('monitoring no-op (SKIP_GCP_MONITORING=1)', () => {
  let monitoring;

  beforeAll(() => {
    monitoring = jest.requireActual('../../../services/monitoring');
  });

  test('registerAllMetricDescriptors resolves without credentials', async () => {
    await expect(monitoring.registerAllMetricDescriptors()).resolves.toBeUndefined();
  });

  test('all record* functions are silent no-ops', async () => {
    await expect(monitoring.recordPurchaseLatency('t1', 'purchase', 'success', 120)).resolves.toBeUndefined();
    await expect(monitoring.recordPurchaseSuccess('t1', 'purchase')).resolves.toBeUndefined();
    await expect(monitoring.recordPurchaseError('t1', 'purchase', 'internal')).resolves.toBeUndefined();
    await expect(monitoring.recordRechargeLatency('t1', 'create', 'success', 80)).resolves.toBeUndefined();
    await expect(monitoring.recordRechargeSuccess('t1', 'create')).resolves.toBeUndefined();
    await expect(monitoring.recordWebhookLatency('t1', 'telegram', 'success', 40)).resolves.toBeUndefined();
    await expect(monitoring.recordWebhookError('t1', 'telegram', 'internal')).resolves.toBeUndefined();
    await expect(monitoring.recordError('t1', 'processPurchase', 'internal')).resolves.toBeUndefined();
    await expect(monitoring.recordErrorByCode('internal', 'processPurchase')).resolves.toBeUndefined();
    await expect(monitoring.recordErrorByFunction('processPurchase', 't1')).resolves.toBeUndefined();
  });

  test('getClient is inert under no-op', () => {
    expect(monitoring.getClient()).toBeNull();
  });

  test('measureLatency still orchestrates the wrapped function', async () => {
    const fn = jest.fn(async (x) => x * 2);
    const wrapped = monitoring.measureLatency(fn, monitoring.recordPurchaseLatency, 't1', 'purchase');
    await expect(wrapped(21)).resolves.toBe(42);
    expect(fn).toHaveBeenCalledWith(21);
  });

  test('measureLatency propagates errors from the wrapped function', async () => {
    const fn = jest.fn(async () => { throw new Error('boom'); });
    const wrapped = monitoring.measureLatency(fn, monitoring.recordPurchaseError, 't1', 'purchase');
    await expect(wrapped()).rejects.toThrow('boom');
  });
});

describe('monitoring no-op (VERCEL env alone)', () => {
  test('VERCEL=1 triggers the no-op without SKIP_GCP_MONITORING', async () => {
    const prevVercel = process.env.VERCEL;
    const prevSkip = process.env.SKIP_GCP_MONITORING;
    process.env.VERCEL = '1';
    delete process.env.SKIP_GCP_MONITORING;

    let monitoring;
    jest.isolateModules(() => {
      monitoring = jest.requireActual('../../../services/monitoring');
    });

    await expect(monitoring.registerAllMetricDescriptors()).resolves.toBeUndefined();
    await expect(monitoring.recordError('t1', 'fn', 'internal')).resolves.toBeUndefined();
    expect(monitoring.getClient()).toBeNull();

    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
    if (prevSkip === undefined) delete process.env.SKIP_GCP_MONITORING;
    else process.env.SKIP_GCP_MONITORING = prevSkip;
  });
});

describe('monitoring project default', () => {
  test('falls back to ejstore-web when env vars are removed', () => {
    const prevProject = process.env.GOOGLE_CLOUD_PROJECT;
    const prevGcloud = process.env.GCLOUD_PROJECT;
    delete process.env.GOOGLE_CLOUD_PROJECT;
    delete process.env.GCLOUD_PROJECT;

    let monitoring;
    jest.isolateModules(() => {
      monitoring = jest.requireActual('../../../services/monitoring');
    });
    expect(monitoring.getProjectId()).toBe('ejstore-web');

    if (prevProject !== undefined) process.env.GOOGLE_CLOUD_PROJECT = prevProject;
    if (prevGcloud !== undefined) process.env.GCLOUD_PROJECT = prevGcloud;
  });
});
