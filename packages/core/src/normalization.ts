import type { PixKeyType } from './types.js';

const EMAIL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function normalizeEmail(email: string): string {
  const trimmed = email.trim().toLowerCase();
  if (!EMAIL_REGEX.test(trimmed)) {
    throw new Error(`Invalid email format: "${email}"`);
  }
  return trimmed;
}

export function normalizePhoneE164(phone: string): string {
  const trimmed = phone.trim();
  const digitsOnly = trimmed.replace(/\D/g, '');

  if (trimmed.startsWith('+55') || digitsOnly.startsWith('55')) {
    const rawNumber = digitsOnly.startsWith('55') ? digitsOnly.slice(2) : digitsOnly;
    if (rawNumber.length !== 10 && rawNumber.length !== 11) {
      throw new Error(`Invalid Brazilian phone number length: "${phone}"`);
    }
    return `+55${rawNumber}`;
  }

  // National format without +55 (10 or 11 digits: DDD + 8 or 9 digits)
  if (digitsOnly.length === 10 || digitsOnly.length === 11) {
    return `+55${digitsOnly}`;
  }

  throw new Error(`Invalid phone number format for Brazilian E.164: "${phone}"`);
}

export function normalizeCpf(cpf: string): string {
  const digits = cpf.replace(/\D/g, '');
  if (digits.length !== 11) {
    throw new Error(`Invalid CPF length (expected 11 digits): "${cpf}"`);
  }
  return digits;
}

export function normalizeCnpj(cnpj: string): string {
  const digits = cnpj.replace(/\D/g, '');
  if (digits.length !== 14) {
    throw new Error(`Invalid CNPJ length (expected 14 digits): "${cnpj}"`);
  }
  return digits;
}

export function detectPixKeyType(value: string): PixKeyType {
  const trimmed = value.trim();

  // 1. EVP / UUID Check
  if (UUID_REGEX.test(trimmed)) {
    return 'evp';
  }

  // 2. Email Check
  if (EMAIL_REGEX.test(trimmed.toLowerCase())) {
    return 'email';
  }

  const digitsOnly = trimmed.replace(/\D/g, '');

  // 3. Phone Check (+55 prefix or explicit phone punctuation like (XX) 9XXXX-XXXX)
  if (trimmed.startsWith('+') || trimmed.includes('(') || trimmed.includes(')')) {
    return 'phone';
  }

  // 4. Digits-based differentiation
  if (digitsOnly.length === 11) {
    // If it has CPF punctuation (dots and dash), it's definitely CPF
    if (trimmed.includes('.') && trimmed.includes('-')) {
      return 'cpf';
    }
    // Ambiguity between 11-digit national phone and 11-digit CPF:
    // In Brazil, 11 digits without formatting could be CPF or Mobile Phone.
    // If not starting with +, standard default is CPF.
    return 'cpf';
  }

  if (digitsOnly.length === 14) {
    return 'cnpj';
  }

  if (digitsOnly.length === 10 || (digitsOnly.length >= 12 && digitsOnly.length <= 13 && digitsOnly.startsWith('55'))) {
    return 'phone';
  }

  throw new Error(`Unrecognized Pix key format: "${value}"`);
}

export function normalizePixKey(value: string): { type: PixKeyType; normalized: string } {
  const type = detectPixKeyType(value);
  switch (type) {
    case 'email':
      return { type, normalized: normalizeEmail(value) };
    case 'phone':
      return { type, normalized: normalizePhoneE164(value) };
    case 'cpf':
      return { type, normalized: normalizeCpf(value) };
    case 'cnpj':
      return { type, normalized: normalizeCnpj(value) };
    case 'evp':
      return { type, normalized: value.trim().toLowerCase() };
  }
}
