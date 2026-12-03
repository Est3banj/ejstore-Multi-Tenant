// Emulator-branch env for lazy admin init (functions/services/adminInit.js).
// Must be set before any test module requires functions/config.js.
process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || 'localhost:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || 'localhost:9099';
process.env.GOOGLE_CLOUD_PROJECT = process.env.GOOGLE_CLOUD_PROJECT || 'demo-ejstore';

// Mock Firebase Admin
jest.mock('firebase-admin', () => {
  const mockFirestore = {
    collection: jest.fn().mockReturnThis(),
    doc: jest.fn().mockReturnThis(),
    get: jest.fn(),
    set: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    where: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    startAfter: jest.fn().mockReturnThis(),
    endBefore: jest.fn().mockReturnThis(),
    runTransaction: jest.fn((fn) => fn({
      get: jest.fn(),
      set: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      delete: jest.fn().mockReturnThis(),
    })),
    batch: jest.fn(() => ({
      set: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      delete: jest.fn().mockReturnThis(),
      commit: jest.fn(),
    })),
    FieldValue: {
      increment: jest.fn((n) => ({ _increment: n })),
      serverTimestamp: jest.fn(() => ({ _serverTimestamp: true })),
      arrayUnion: jest.fn((...elements) => ({ _arrayUnion: elements })),
      arrayRemove: jest.fn((...elements) => ({ _arrayRemove: elements })),
    },
    Timestamp: {
      now: jest.fn(() => ({ toDate: () => new Date(), seconds: Date.now() / 1000, nanoseconds: 0 })),
      fromDate: jest.fn((date) => ({ toDate: () => date, seconds: date.getTime() / 1000, nanoseconds: 0 })),
    },
  };

  const mockAuth = {
    setCustomUserClaims: jest.fn(),
    getUser: jest.fn(),
    revokeRefreshTokens: jest.fn(),
    createUser: jest.fn(),
    deleteUser: jest.fn(),
    updateUser: jest.fn(),
    verifyIdToken: jest.fn(),
    createCustomToken: jest.fn(),
  };

  const mockApp = {
    firestore: jest.fn(() => mockFirestore),
    auth: jest.fn(() => mockAuth),
  };

  return {
    initializeApp: jest.fn(() => mockApp),
    firestore: jest.fn(() => mockFirestore),
    auth: jest.fn(() => mockAuth),
    credential: {
      applicationDefault: jest.fn(),
      cert: jest.fn(),
    },
    apps: [],
  };
});

// Mock pino - provide a proper factory with stdSerializers
const mockPinoLogger = {
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
  trace: jest.fn(),
  fatal: jest.fn(),
  child: jest.fn(() => mockPinoLogger),
  level: 'info',
};

jest.mock('pino', () => {
  const factory = jest.fn(() => mockPinoLogger);
  factory.stdSerializers = {
    err: jest.fn((err) => ({ message: err?.message, stack: err?.stack, code: err?.code })),
    req: jest.fn((req) => req),
    res: jest.fn((res) => res),
  };
  factory.stdTimeFunctions = {
    isoTime: jest.fn(() => new Date().toISOString()),
  };
  return factory;
});

// Mock uuid
jest.mock('uuid', () => ({
  v4: jest.fn(() => 'test-uuid-1234-5678-90ab'),
}));

// Mock axios
jest.mock('axios', () => ({
  create: jest.fn(() => ({
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    delete: jest.fn(),
    interceptors: {
      request: { use: jest.fn() },
      response: { use: jest.fn() },
    },
  })),
  get: jest.fn(),
  post: jest.fn(),
  put: jest.fn(),
  delete: jest.fn(),
}));

// Mock imapflow
jest.mock('imapflow', () => ({
  ImapFlow: jest.fn().mockImplementation(() => ({
    connect: jest.fn(),
    logout: jest.fn(),
    mailboxOpen: jest.fn(),
    fetch: jest.fn(),
    search: jest.fn(),
    on: jest.fn(),
    once: jest.fn(),
  })),
}));

// Mock nodemailer
jest.mock('nodemailer', () => ({
  createTransport: jest.fn(() => ({
    sendMail: jest.fn().mockResolvedValue({}),
    verify: jest.fn().mockResolvedValue(true),
    close: jest.fn(),
  })),
}));

// Mock @google-cloud/secret-manager
jest.mock('@google-cloud/secret-manager', () => ({
  SecretManagerServiceClient: jest.fn().mockImplementation(() => ({
    accessSecretVersion: jest.fn().mockResolvedValue([{ payload: { data: Buffer.from('test-secret') } }]),
  })),
}));

// @google-cloud/monitoring is NOT mocked here: the dependency was removed in T4.5
// and monitoring.js lazy-requires it only when the no-op branch is off
// (SKIP_GCP_MONITORING=1 in tests). monitoring.test.js covers the no-op contract.

// Mock telegram module
jest.mock('../telegram', () => ({
  sendTelegramAdminNotification: jest.fn().mockResolvedValue(undefined),
  sendTelegramResellerNotification: jest.fn().mockResolvedValue(undefined),
}));

// Mock email module
jest.mock('../email', () => ({
  sendEmail: jest.fn().mockResolvedValue(undefined),
  buildPurchaseEmail: jest.fn().mockReturnValue('<html>Purchase Email</html>'),
  buildTicketResponseEmail: jest.fn().mockReturnValue('<html>Ticket Response</html>'),
}));

// Mock monitoring module
jest.mock('../services/monitoring', () => ({
  recordPurchaseLatency: jest.fn().mockResolvedValue(undefined),
  recordPurchaseSuccess: jest.fn().mockResolvedValue(undefined),
  recordPurchaseError: jest.fn().mockResolvedValue(undefined),
}));

// Mock inventoryService module
jest.mock('../services/inventoryService', () => ({
  findAvailableAccounts: jest.fn().mockResolvedValue([
    { ref: { path: 'services/s1/accounts/a1' }, id: 'a1', data: () => ({ availableProfiles: 2 }) },
  ]),
  findAvailableProfiles: jest.fn().mockResolvedValue([
    {
      accountRef: { path: 'services/s1/accounts/a1' },
      profileRef: { path: 'services/s1/accounts/a1/profiles/p1' },
      profileData: { name: 'Profile 1', pin: '1234', status: 'available' },
      data: { availableProfiles: 2 },
    },
  ]),
  selectProfileInTransaction: jest.fn().mockResolvedValue({
    accountRef: { path: 'services/s1/accounts/a1' },
    profileRef: { path: 'services/s1/accounts/a1/profiles/p1' },
    profileName: 'Profile 1',
    profilePin: '1234',
    credential: { email: 'test@test.com', password: 'pass' },
  }),
  createPublicLinks: jest.fn().mockResolvedValue(['link-token-1']),
  buildTicketCode: jest.fn().mockReturnValue('TKT-ABC123-1'),
  generateToken: jest.fn().mockReturnValue('test-token-123'),
}));

// Global test utilities
global.testUtils = {
  createMockDoc: (data, exists = true, id = 'test-doc-id') => ({
    id,
    exists,
    data: () => data,
    ref: { id, path: `collection/${id}` },
  }),
  createMockSnap: (docs = []) => ({
    docs: docs.map((d, i) => global.testUtils.createMockDoc(d, true, `doc-${i}`)),
    empty: docs.length === 0,
    size: docs.length,
    forEach: (fn) => docs.forEach((d, i) => fn(global.testUtils.createMockDoc(d, true, `doc-${i}`))),
  }),
  createMockTransaction: (getResults = {}) => {
    const gets = new Map();
    Object.entries(getResults).forEach(([path, data]) => {
      gets.set(path, global.testUtils.createMockDoc(data));
    });
    return {
      get: jest.fn((ref) => Promise.resolve(gets.get(ref.path) || global.testUtils.createMockDoc({}, false))),
      set: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      delete: jest.fn().mockReturnThis(),
    };
  },
};

// Clean up between tests
afterEach(() => {
  jest.clearAllMocks();
});
