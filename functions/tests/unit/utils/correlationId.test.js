const {
  correlationIdMiddleware,
  wrapWithCorrelationId,
  withCorrelationId,
  getCurrentCorrelationId,
  setTenantContext,
  setUserContext,
  getTenantContext,
  getUserContext,
} = require('../../../utils/correlationId');

describe('correlationId utils (AsyncLocalStorage context)', () => {
  let mockReq;
  let mockRes;
  let mockNext;

  beforeEach(() => {
    mockReq = {
      headers: {},
      method: 'GET',
      url: '/test',
      query: {},
      body: {},
    };
    mockRes = {
      setHeader: jest.fn(),
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };
    mockNext = jest.fn();
    jest.clearAllMocks();
  });

  describe('correlationIdMiddleware', () => {
    test('extracts correlationId from x-request-id header', async () => {
      mockReq.headers['x-request-id'] = 'custom-correlation-id';
      const middleware = correlationIdMiddleware();
      await middleware(mockReq, mockRes, mockNext);
      expect(mockNext).toHaveBeenCalled();
      expect(mockRes.setHeader).toHaveBeenCalledWith('x-request-id', 'custom-correlation-id');
    });

    test('extracts correlationId from x-correlation-id header', async () => {
      mockReq.headers['x-correlation-id'] = 'alt-correlation-id';
      const middleware = correlationIdMiddleware();
      await middleware(mockReq, mockRes, mockNext);
      expect(mockNext).toHaveBeenCalled();
      expect(mockRes.setHeader).toHaveBeenCalledWith('x-request-id', 'alt-correlation-id');
    });

    test('generates new correlationId when no header present', async () => {
      const middleware = correlationIdMiddleware();
      await middleware(mockReq, mockRes, mockNext);
      expect(mockNext).toHaveBeenCalled();
      expect(mockRes.setHeader).toHaveBeenCalled();
    });

    test('prefers x-request-id over x-correlation-id', async () => {
      mockReq.headers['x-request-id'] = 'primary-id';
      mockReq.headers['x-correlation-id'] = 'secondary-id';
      const middleware = correlationIdMiddleware();
      await middleware(mockReq, mockRes, mockNext);
      expect(mockRes.setHeader).toHaveBeenCalledWith('x-request-id', 'primary-id');
    });

    test('inside next(), getCurrentCorrelationId() resolves the request id', async () => {
      mockReq.headers['x-request-id'] = 'in-request-id';
      mockNext.mockImplementation(() => {
        expect(getCurrentCorrelationId()).toBe('in-request-id');
      });
      const middleware = correlationIdMiddleware();
      await middleware(mockReq, mockRes, mockNext);
      expect(mockNext).toHaveBeenCalled();
    });
  });

  describe('wrapWithCorrelationId', () => {
    test('wraps function with new correlationId', async () => {
      const fn = jest.fn().mockResolvedValue('result');
      const wrapped = wrapWithCorrelationId(fn);
      const result = await wrapped('arg1', 'arg2');
      expect(result).toBe('result');
      expect(fn).toHaveBeenCalledWith('arg1', 'arg2');
    });

    test('generates correlationId per call (uuid mocked to a constant in unit setup)', async () => {
      const seen = [];
      const wrapped = wrapWithCorrelationId(async () => {
        seen.push(getCurrentCorrelationId());
      });
      await wrapped();
      await wrapped();
      expect(seen).toHaveLength(2);
      expect(seen[0]).toBe('test-uuid-1234-5678-90ab');
      expect(seen[1]).toBe('test-uuid-1234-5678-90ab');
    });
  });

  describe('withCorrelationId', () => {
    test('runs function with specified correlationId', async () => {
      const fn = jest.fn().mockImplementation(async () => getCurrentCorrelationId());
      const result = await withCorrelationId('fixed-correlation-id', fn);
      expect(result).toBe('fixed-correlation-id');
      expect(fn).toHaveBeenCalled();
    });
  });

  describe('context management', () => {
    test('setTenantContext and getTenantContext', async () => {
      await withCorrelationId('cid', async () => {
        setTenantContext('tenant-123');
        expect(getTenantContext()).toBe('tenant-123');
        setTenantContext('tenant-456');
        expect(getTenantContext()).toBe('tenant-456');
        setTenantContext(null);
        expect(getTenantContext()).toBeNull();
      });
    });

    test('setUserContext and getUserContext', async () => {
      await withCorrelationId('cid', async () => {
        setUserContext('user-123');
        expect(getUserContext()).toBe('user-123');
        setUserContext('user-456');
        expect(getUserContext()).toBe('user-456');
        setUserContext(null);
        expect(getUserContext()).toBeNull();
      });
    });

    test('tenant and user context are independent', async () => {
      await withCorrelationId('cid', async () => {
        setTenantContext('tenant-123');
        setUserContext('user-456');
        expect(getTenantContext()).toBe('tenant-123');
        expect(getUserContext()).toBe('user-456');
      });
    });

    test('context does not leak outside the run', async () => {
      await withCorrelationId('cid', async () => {
        setTenantContext('tenant-123');
      });
      expect(getTenantContext()).toBeNull();
      expect(getUserContext()).toBeNull();
    });
  });

  describe('getCurrentCorrelationId', () => {
    test('returns correlationId from the active context', async () => {
      await withCorrelationId('test-correlation-id', async () => {
        expect(getCurrentCorrelationId()).toBe('test-correlation-id');
      });
    });

    test('returns generated uuid when no context is active', () => {
      expect(getCurrentCorrelationId()).toBe('test-uuid-1234-5678-90ab');
    });
  });
});
