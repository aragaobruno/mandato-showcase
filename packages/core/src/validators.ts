import { normalizeCpf, normalizeCnpj, normalizePixKey } from './normalization.js';
import type { CounterpartyKind } from './types.js';

export function validateCpfChecksum(cpf: string): boolean {
  let clean: string;
  try {
    clean = normalizeCpf(cpf);
  } catch {
    return false;
  }

  if (clean.length !== 11) return false;

  // Reject all repeated digits
  if (/^(\d)\1{10}$/.test(clean)) return false;

  // 1st digit verification
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += parseInt(clean[i]!, 10) * (10 - i);
  }
  let firstDigit = (sum * 10) % 11;
  if (firstDigit === 10 || firstDigit === 11) firstDigit = 0;
  if (firstDigit !== parseInt(clean[9]!, 10)) return false;

  // 2nd digit verification
  sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += parseInt(clean[i]!, 10) * (11 - i);
  }
  let secondDigit = (sum * 10) % 11;
  if (secondDigit === 10 || secondDigit === 11) secondDigit = 0;
  if (secondDigit !== parseInt(clean[10]!, 10)) return false;

  return true;
}

export function validateCnpjChecksum(cnpj: string): boolean {
  let clean: string;
  try {
    clean = normalizeCnpj(cnpj);
  } catch {
    return false;
  }

  if (clean.length !== 14) return false;

  // Reject all repeated digits
  if (/^(\d)\1{13}$/.test(clean)) return false;

  // 1st digit verification
  const weights1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += parseInt(clean[i]!, 10) * weights1[i]!;
  }
  let remainder = sum % 11;
  let firstDigit = remainder < 2 ? 0 : 11 - remainder;
  if (firstDigit !== parseInt(clean[12]!, 10)) return false;

  // 2nd digit verification
  const weights2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  sum = 0;
  for (let i = 0; i < 13; i++) {
    sum += parseInt(clean[i]!, 10) * weights2[i]!;
  }
  remainder = sum % 11;
  let secondDigit = remainder < 2 ? 0 : 11 - remainder;
  if (secondDigit !== parseInt(clean[13]!, 10)) return false;

  return true;
}

export function validatePixKeyFormat(kind: CounterpartyKind, value: string): boolean {
  try {
    if (kind === 'cpf') {
      return validateCpfChecksum(value);
    }
    if (kind === 'cnpj') {
      return validateCnpjChecksum(value);
    }
    if (kind === 'domain') {
      const trimmed = value.trim().toLowerCase();
      return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(trimmed);
    }
    if (kind === 'pix_key') {
      const detected = normalizePixKey(value);
      if (detected.type === 'cpf') {
        return validateCpfChecksum(detected.normalized);
      }
      if (detected.type === 'cnpj') {
        return validateCnpjChecksum(detected.normalized);
      }
      return true; // email, phone, evp are validated during normalizePixKey
    }
    return false;
  } catch {
    return false;
  }
}
