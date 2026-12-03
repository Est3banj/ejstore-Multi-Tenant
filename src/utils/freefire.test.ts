import { describe, it, expect } from 'vitest';
import { FF_ID_REGEX, isValidFFId } from './freefire';

describe('isValidFFId (FF ID gate)', () => {
  it('accepts exactly 8 digits', () => {
    expect(isValidFFId('12345678')).toBe(true);
    expect(isValidFFId('00000000')).toBe(true);
  });

  it('accepts exactly 12 digits', () => {
    expect(isValidFFId('123456789012')).toBe(true);
  });

  it('rejects 7 digits (below UID range)', () => {
    expect(isValidFFId('1234567')).toBe(false);
  });

  it('rejects 13 and 14 digits (above UID range)', () => {
    expect(isValidFFId('1234567890123')).toBe(false);
    expect(isValidFFId('12345678901234')).toBe(false);
  });

  it('rejects letters and mixed alphanumeric', () => {
    expect(isValidFFId('123e5678')).toBe(false);
    expect(isValidFFId('abcdefgh')).toBe(false);
    expect(isValidFFId('1234567a')).toBe(false);
  });

  it('rejects empty, whitespace and padded values', () => {
    expect(isValidFFId('')).toBe(false);
    expect(isValidFFId(' 12345678')).toBe(false);
    expect(isValidFFId('12345678 ')).toBe(false);
    expect(isValidFFId('123 45678')).toBe(false);
  });

  it('rejects non-numeric symbols and signs', () => {
    expect(isValidFFId('1234-5678')).toBe(false);
    expect(isValidFFId('+12345678')).toBe(false);
  });

  it('mirrors the server-side contract FF_ID_REGEX ^\\d{8,12}$', () => {
    expect(FF_ID_REGEX.source).toBe('^\\d{8,12}$');
    expect(FF_ID_REGEX.test('123456789012')).toBe(true);
    expect(FF_ID_REGEX.test('1234567')).toBe(false);
  });
});
