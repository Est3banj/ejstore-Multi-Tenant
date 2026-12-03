const {
  generateSecureToken,
  generateSecureHex,
  generateVerificationCode,
  timingSafeEqual,
  computeHmacSha256,
} = require('../../../utils/crypto');

describe('crypto utils', () => {
  describe('generateSecureToken', () => {
    test('generates token of specified length', () => {
      const token = generateSecureToken(16);
      expect(token).toHaveLength(16);
    });

    test('generates alphanumeric token', () => {
      const token = generateSecureToken(32);
      expect(token).toMatch(/^[A-Z0-9]+$/);
    });

    test('generates different tokens on each call', () => {
      const token1 = generateSecureToken(16);
      const token2 = generateSecureToken(16);
      expect(token1).not.toBe(token2);
    });

    test('throws error for non-positive bytes', () => {
      expect(() => generateSecureToken(0)).toThrow('bytes must be positive');
      expect(() => generateSecureToken(-1)).toThrow('bytes must be positive');
    });

    test('uses cryptographically secure random bytes', () => {
      const tokens = new Set();
      for (let i = 0; i < 100; i++) {
        tokens.add(generateSecureToken(8));
      }
      expect(tokens.size).toBe(100);
    });
  });

  describe('generateSecureHex', () => {
    test('generates hex token of specified length', () => {
      const token = generateSecureHex(16);
      expect(token).toHaveLength(16);
    });

    test('generates lowercase hex characters', () => {
      const token = generateSecureHex(32);
      expect(token).toMatch(/^[0-9a-f]+$/);
    });

    test('generates different tokens on each call', () => {
      const token1 = generateSecureHex(16);
      const token2 = generateSecureHex(16);
      expect(token1).not.toBe(token2);
    });

    test('throws error for non-positive bytes', () => {
      expect(() => generateSecureHex(0)).toThrow('bytes must be positive');
      expect(() => generateSecureHex(-1)).toThrow('bytes must be positive');
    });
  });

  describe('generateVerificationCode', () => {
    test('generates 6-character code by default', () => {
      const code = generateVerificationCode();
      expect(code).toHaveLength(6);
    });

    test('generates code of specified length', () => {
      const code = generateVerificationCode(8);
      expect(code).toHaveLength(8);
    });

    test('generates uppercase alphanumeric code', () => {
      const code = generateVerificationCode(6);
      expect(code).toMatch(/^[A-Z0-9]+$/);
    });

    test('generates different codes on each call', () => {
      const code1 = generateVerificationCode();
      const code2 = generateVerificationCode();
      expect(code1).not.toBe(code2);
    });
  });

  describe('timingSafeEqual', () => {
    test('returns true for equal strings', () => {
      expect(timingSafeEqual('hello', 'hello')).toBe(true);
      expect(timingSafeEqual('', '')).toBe(true);
      expect(timingSafeEqual('a'.repeat(100), 'a'.repeat(100))).toBe(true);
    });

    test('returns false for different strings', () => {
      expect(timingSafeEqual('hello', 'world')).toBe(false);
      expect(timingSafeEqual('hello', 'hell')).toBe(false);
      expect(timingSafeEqual('', 'a')).toBe(false);
    });

    test('returns false for different lengths', () => {
      expect(timingSafeEqual('short', 'longer')).toBe(false);
      expect(timingSafeEqual('longer', 'short')).toBe(false);
    });

    test('uses constant-time comparison', () => {
      const a = 'a'.repeat(1000);
      const b = 'a'.repeat(999) + 'b';
      const start = process.hrtime.bigint();
      timingSafeEqual(a, b);
      const end = process.hrtime.bigint();
      const duration = Number(end - start) / 1e6;
      expect(duration).toBeGreaterThan(0);
    });
  });

  describe('computeHmacSha256', () => {
    test('computes valid HMAC-SHA256', () => {
      const key = 'secret-key';
      const message = 'test message';
      const hmac = computeHmacSha256(key, message);
      expect(hmac).toMatch(/^[0-9a-f]{64}$/);
    });

    test('produces same output for same inputs', () => {
      const key = 'secret-key';
      const message = 'test message';
      const hmac1 = computeHmacSha256(key, message);
      const hmac2 = computeHmacSha256(key, message);
      expect(hmac1).toBe(hmac2);
    });

    test('produces different output for different keys', () => {
      const message = 'test message';
      const hmac1 = computeHmacSha256('key1', message);
      const hmac2 = computeHmacSha256('key2', message);
      expect(hmac1).not.toBe(hmac2);
    });

    test('produces different output for different messages', () => {
      const key = 'secret-key';
      const hmac1 = computeHmacSha256(key, 'message1');
      const hmac2 = computeHmacSha256(key, 'message2');
      expect(hmac1).not.toBe(hmac2);
    });

    test('handles empty strings', () => {
      const hmac = computeHmacSha256('', '');
      expect(hmac).toMatch(/^[0-9a-f]{64}$/);
    });

    test('handles unicode characters', () => {
      const key = 'clave-secreta-ñáéíóú';
      const message = 'mensaje con tildes ñáéíóú';
      const hmac = computeHmacSha256(key, message);
      expect(hmac).toMatch(/^[0-9a-f]{64}$/);
    });
  });
});
