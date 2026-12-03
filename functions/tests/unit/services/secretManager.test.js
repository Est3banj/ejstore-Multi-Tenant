// T7.1 regression guard — secretManager.js:21 default project.
// The pre-migration default was 'ejstore-multi-tenant' (wrong project); fixed to
// 'ejstore-web' in B2. These tests exercise the module WITHOUT GOOGLE_CLOUD_PROJECT
// (the exact scenario where the old default resolved to the wrong project) — if
// anyone reintroduces the old default, test 1 fails.

const mockAccessCalls = [];

jest.mock('@google-cloud/secret-manager', () => ({
  SecretManagerServiceClient: jest.fn(() => ({
    accessSecretVersion: jest.fn(({ name }) => {
      mockAccessCalls.push(name);
      return Promise.resolve([{ payload: { data: Buffer.from('test-secret') } }]);
    }),
  })),
}));

describe('secretManager project resolution (T7.1)', () => {
  const prevProject = process.env.GOOGLE_CLOUD_PROJECT;
  const prevGcloud = process.env.GCLOUD_PROJECT;

  afterEach(() => {
    mockAccessCalls.length = 0;
    if (prevProject === undefined) delete process.env.GOOGLE_CLOUD_PROJECT;
    else process.env.GOOGLE_CLOUD_PROJECT = prevProject;
    if (prevGcloud === undefined) delete process.env.GCLOUD_PROJECT;
    else process.env.GCLOUD_PROJECT = prevGcloud;
  });

  test('sin GOOGLE_CLOUD_PROJECT → secretPath usa ejstore-web (regression guard del bug secretManager.js:21)', async () => {
    delete process.env.GOOGLE_CLOUD_PROJECT;
    delete process.env.GCLOUD_PROJECT;

    let secretManager;
    jest.isolateModules(() => {
      secretManager = jest.requireActual('../../../services/secretManager');
    });

    const value = await secretManager.getSecret('probe-secret');
    expect(value).toBe('test-secret');
    expect(mockAccessCalls).toEqual([
      'projects/ejstore-web/secrets/probe-secret/versions/latest',
    ]);
    expect(mockAccessCalls[0]).not.toContain('ejstore-multi-tenant');
  });

  test('GOOGLE_CLOUD_PROJECT seteado → env-first (fuente primaria D11/D5)', async () => {
    process.env.GOOGLE_CLOUD_PROJECT = 'ejstore-web';

    let secretManager;
    jest.isolateModules(() => {
      secretManager = jest.requireActual('../../../services/secretManager');
    });

    await secretManager.getSecret('smtp-t1');
    expect(mockAccessCalls).toEqual([
      'projects/ejstore-web/secrets/smtp-t1/versions/latest',
    ]);
  });

  test('GCLOUD_PROJECT como fallback cuando GOOGLE_CLOUD_PROJECT no existe', async () => {
    delete process.env.GOOGLE_CLOUD_PROJECT;
    process.env.GCLOUD_PROJECT = 'other-project';

    let secretManager;
    jest.isolateModules(() => {
      secretManager = jest.requireActual('../../../services/secretManager');
    });

    await secretManager.getSecret('imap-t1');
    expect(mockAccessCalls).toEqual([
      'projects/other-project/secrets/imap-t1/versions/latest',
    ]);
  });
});
