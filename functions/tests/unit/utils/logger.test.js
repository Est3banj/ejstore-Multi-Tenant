const {
  createChildLogger,
  createModuleLogger,
  getCorrelationId,
  getTenantId,
  getUserId,
  setContext,
  clearContext,
  runWithContext,
} = require('../../../utils/logger');

describe('logger utils (AsyncLocalStorage context)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('createChildLogger', () => {
    test('returns a logger instance', () => {
      const child = createChildLogger();
      expect(child).toBeDefined();
      expect(typeof child.info).toBe('function');
      expect(typeof child.error).toBe('function');
    });

    test('works inside a context with bindings', async () => {
      await runWithContext({ correlationId: 'ctx-id', tenantId: null, userId: null }, async () => {
        setContext({ correlationId: 'ctx-id' });
        const child = createChildLogger({ customField: 'customValue' });
        expect(child).toBeDefined();
      });
    });

    test('uses generated correlationId when no context is active', () => {
      const child = createChildLogger();
      expect(child).toBeDefined();
    });
  });

  describe('createModuleLogger', () => {
    test('returns a logger instance', () => {
      const moduleLogger = createModuleLogger('testModule');
      expect(moduleLogger).toBeDefined();
      expect(typeof moduleLogger.info).toBe('function');
    });
  });

  describe('getCorrelationId', () => {
    test('returns correlationId from the context store', async () => {
      await runWithContext({ correlationId: 'test-correlation-id' }, async () => {
        expect(getCorrelationId()).toBe('test-correlation-id');
      });
    });

    test('returns generated uuid when no context is active', () => {
      expect(getCorrelationId()).toBe('test-uuid-1234-5678-90ab');
    });
  });

  describe('getTenantId / getUserId', () => {
    test('returns null when no store is active', () => {
      expect(getTenantId()).toBeNull();
      expect(getUserId()).toBeNull();
    });
  });

  describe('setContext / clearContext', () => {
    test('sets and reads values inside the store', async () => {
      await runWithContext({ correlationId: 'c1', tenantId: null, userId: null }, async () => {
        setContext({ tenantId: 'tenant-id', userId: 'user-id' });
        expect(getTenantId()).toBe('tenant-id');
        expect(getUserId()).toBe('user-id');
        expect(getCorrelationId()).toBe('c1');
      });
    });

    test('clearContext resets all fields', async () => {
      await runWithContext({ correlationId: 'c1', tenantId: 't', userId: 'u' }, async () => {
        clearContext();
        expect(getTenantId()).toBeNull();
        expect(getUserId()).toBeNull();
        expect(getCorrelationId()).toBe('test-uuid-1234-5678-90ab');
      });
    });

    test('setContext outside a store is a safe no-op', () => {
      expect(() => setContext({ tenantId: 'x' })).not.toThrow();
      expect(getTenantId()).toBeNull();
    });

    test('contexts are isolated per run', async () => {
      await Promise.all([
        runWithContext({ correlationId: 'a', tenantId: 'ta', userId: null }, async () => {
          setContext({ userId: 'ua' });
          expect(getCorrelationId()).toBe('a');
          expect(getTenantId()).toBe('ta');
          expect(getUserId()).toBe('ua');
        }),
        runWithContext({ correlationId: 'b', tenantId: 'tb', userId: null }, async () => {
          expect(getCorrelationId()).toBe('b');
          expect(getTenantId()).toBe('tb');
          expect(getUserId()).toBeNull();
        }),
      ]);
    });
  });
});
