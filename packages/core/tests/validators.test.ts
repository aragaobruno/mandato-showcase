import { describe, it, expect } from 'vitest';
import {
  validateCpfChecksum,
  validateCnpjChecksum,
  validatePixKeyFormat
} from '../src/validators.js';

describe('CPF / CNPJ & Pix Key Validators (Check-Digits)', () => {
  describe('CPF Checksum Validation (Modulo 11)', () => {
    it('accepts valid CPF numbers', () => {
      // Known valid CPFs
      expect(validateCpfChecksum('52998224725')).toBe(true);
      expect(validateCpfChecksum('11144477735')).toBe(true);
      expect(validateCpfChecksum('00000000191')).toBe(true);
    });

    it('rejects known invalid check-digit CPFs', () => {
      expect(validateCpfChecksum('52998224724')).toBe(false);
      expect(validateCpfChecksum('12345678900')).toBe(false);
    });

    it('rejects all-repeated digit CPFs (e.g. 111.111.111-11)', () => {
      expect(validateCpfChecksum('00000000000')).toBe(false);
      expect(validateCpfChecksum('11111111111')).toBe(false);
      expect(validateCpfChecksum('99999999999')).toBe(false);
    });

    it('rejects invalid length CPF', () => {
      expect(validateCpfChecksum('123')).toBe(false);
      expect(validateCpfChecksum('123456789012')).toBe(false);
    });
  });

  describe('CNPJ Checksum Validation (Modulo 11)', () => {
    it('accepts valid CNPJ numbers', () => {
      // Known valid CNPJs
      expect(validateCnpjChecksum('11222333000181')).toBe(true);
      expect(validateCnpjChecksum('00000000000191')).toBe(true);
      expect(validateCnpjChecksum('12345678000195')).toBe(true);
    });

    it('rejects known invalid check-digit CNPJs', () => {
      expect(validateCnpjChecksum('11222333000182')).toBe(false);
      expect(validateCnpjChecksum('12345678000100')).toBe(false);
    });

    it('rejects all-repeated digit CNPJs', () => {
      expect(validateCnpjChecksum('00000000000000')).toBe(false);
      expect(validateCnpjChecksum('11111111111111')).toBe(false);
    });

    it('rejects invalid length CNPJ', () => {
      expect(validateCnpjChecksum('123456780001')).toBe(false);
    });
  });

  describe('Pix Key Format Validation', () => {
    it('validates correct email Pix key', () => {
      expect(validatePixKeyFormat('pix_key', 'contato@empresa.com.br')).toBe(true);
    });

    it('validates correct phone Pix key', () => {
      expect(validatePixKeyFormat('pix_key', '+5511987654321')).toBe(true);
    });

    it('validates correct EVP / UUID Pix key', () => {
      expect(validatePixKeyFormat('pix_key', 'e24a87b6-1234-4567-89ab-cdef01234567')).toBe(true);
    });

    it('validates valid CPF Pix key', () => {
      expect(validatePixKeyFormat('pix_key', '52998224725')).toBe(true);
    });

    it('rejects invalid CPF Pix key', () => {
      expect(validatePixKeyFormat('pix_key', '52998224724')).toBe(false);
    });

    it('rejects garbage key string', () => {
      expect(validatePixKeyFormat('pix_key', 'invalid!!key')).toBe(false);
    });
  });
});
