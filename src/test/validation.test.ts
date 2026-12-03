import { describe, it, expect } from 'vitest';
import { isValidPhone, isValidStrictAmount } from '../utils/validation';

describe('isValidPhone', () => {
  it('acepta dígitos con + opcional y separadores', () => {
    expect(isValidPhone('3101234567')).toBe(true);
    expect(isValidPhone('+5491122334455')).toBe(true);
    expect(isValidPhone('+54 9 11 2233-4455')).toBe(true);
    expect(isValidPhone('(310) 123 4567')).toBe(true);
  });

  it('rechaza vacío, no-string y formato inválido', () => {
    expect(isValidPhone('')).toBe(false);
    expect(isValidPhone('   ')).toBe(false);
    expect(isValidPhone(null as unknown as string)).toBe(false);
    expect(isValidPhone(undefined as unknown as string)).toBe(false);
    expect(isValidPhone('12345')).toBe(false);
    expect(isValidPhone('abc123456')).toBe(false);
    expect(isValidPhone('+5491122334455123')).toBe(false);
  });
});

describe('isValidStrictAmount', () => {
  it('acepta enteros estrictos >= 1000 (paridad server)', () => {
    expect(isValidStrictAmount('1000')).toBe(true);
    expect(isValidStrictAmount('10000')).toBe(true);
    expect(isValidStrictAmount('5000000')).toBe(true);
    expect(isValidStrictAmount(25000)).toBe(true);
    expect(isValidStrictAmount(' 1000 ')).toBe(true);
  });

  it('rechaza coerción estilo parseInt', () => {
    expect(isValidStrictAmount('1000abc')).toBe(false);
    expect(isValidStrictAmount('10.5')).toBe(false);
    expect(isValidStrictAmount('1e4')).toBe(false);
    expect(isValidStrictAmount('1000.0')).toBe(false);
  });

  it('rechaza fuera de rango, basura y no-numbers', () => {
    expect(isValidStrictAmount(0)).toBe(false);
    expect(isValidStrictAmount(-5000)).toBe(false);
    expect(isValidStrictAmount(999)).toBe(false);
    expect(isValidStrictAmount('')).toBe(false);
    expect(isValidStrictAmount('   ')).toBe(false);
    expect(isValidStrictAmount(null)).toBe(false);
    expect(isValidStrictAmount(undefined)).toBe(false);
    expect(isValidStrictAmount(NaN)).toBe(false);
    expect(isValidStrictAmount(Infinity)).toBe(false);
    expect(isValidStrictAmount('9007199254740993')).toBe(false);
  });

  it('respeta min/max explícitos (recharge bounds)', () => {
    expect(isValidStrictAmount('5000001', 1000, 5000000)).toBe(false);
    expect(isValidStrictAmount('5000000', 1000, 5000000)).toBe(true);
    expect(isValidStrictAmount('999', 1000, 5000000)).toBe(false);
    expect(isValidStrictAmount('0', 0)).toBe(true);
  });
});
