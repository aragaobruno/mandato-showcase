import { describe, it, expect } from 'vitest';
import {
  normalizePixKey,
  detectPixKeyType,
  normalizeCpf,
  normalizeCnpj,
  normalizePhoneE164,
  normalizeEmail
} from '../src/normalization.js';

describe('Pix Key Normalization & Detection', () => {
  describe('Email normalization', () => {
    it('normalizes uppercase and trims spaces', () => {
      expect(normalizeEmail('  User.Name+Tag@Example.COM  ')).toBe('user.name+tag@example.com');
      expect(normalizePixKey('  Loja@Empresa.COM.br ')).toEqual({
        type: 'email',
        normalized: 'loja@empresa.com.br'
      });
    });

    it('rejects malformed email format', () => {
      expect(() => normalizeEmail('not-an-email')).toThrow();
    });
  });

  describe('Phone normalization (E.164)', () => {
    it('normalizes national Brazilian phone numbers to E.164 (+55DDDN...)', () => {
      expect(normalizePhoneE164('(11) 98765-4321')).toBe('+5511987654321');
      expect(normalizePhoneE164('11987654321')).toBe('+5511987654321');
      expect(normalizePhoneE164('+55 (11) 98765-4321')).toBe('+5511987654321');
      expect(normalizePhoneE164('+5511987654321')).toBe('+5511987654321');
    });

    it('detects and normalizes phone Pix key', () => {
      const res = normalizePixKey('(21) 99999-8888');
      expect(res).toEqual({
        type: 'phone',
        normalized: '+5521999998888'
      });
    });

    it('rejects invalid length phone numbers', () => {
      expect(() => normalizePhoneE164('12345')).toThrow();
    });
  });

  describe('CPF normalization (digits-only, 11 digits)', () => {
    it('strips punctuation and pads if necessary', () => {
      expect(normalizeCpf('123.456.789-01')).toBe('12345678901');
      expect(normalizeCpf('12345678901')).toBe('12345678901');
    });

    it('detects CPF type in normalizePixKey', () => {
      const res = normalizePixKey(' 529.982.247-25 ');
      expect(res.type).toBe('cpf');
      expect(res.normalized).toBe('52998224725');
    });

    it('rejects invalid length CPF', () => {
      expect(() => normalizeCpf('123456789')).toThrow();
    });
  });

  describe('CNPJ normalization (digits-only, 14 digits)', () => {
    it('strips punctuation', () => {
      expect(normalizeCnpj('12.345.678/0001-95')).toBe('12345678000195');
      expect(normalizeCnpj('12345678000195')).toBe('12345678000195');
    });

    it('detects CNPJ type in normalizePixKey', () => {
      const res = normalizePixKey(' 12.345.678/0001-95 ');
      expect(res.type).toBe('cnpj');
      expect(res.normalized).toBe('12345678000195');
    });

    it('rejects invalid length CNPJ', () => {
      expect(() => normalizeCnpj('123456780001')).toThrow();
    });
  });

  describe('EVP / Random Key (UUID)', () => {
    it('normalizes UUID to lowercase', () => {
      const evp = '123E4567-E89B-12D3-A456-426614174000';
      const res = normalizePixKey(evp);
      expect(res.type).toBe('evp');
      expect(res.normalized).toBe('123e4567-e89b-12d3-a456-426614174000');
    });
  });

  describe('Unknown / Invalid format', () => {
    it('throws error for unrecognized key format', () => {
      expect(() => normalizePixKey('invalid_chave_pix!!!')).toThrow();
    });
  });
});
