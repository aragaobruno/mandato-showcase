import type { EvaluationRequest, RuleOutcome } from '../types.js';
import { validateCpfChecksum, validateCnpjChecksum } from '../validators.js';
import { normalizePixKey, normalizeCpf, normalizeCnpj } from '../normalization.js';

export function evaluatePixFormat(request: EvaluationRequest): RuleOutcome {
  const { kind, value } = request.counterparty;

  try {
    if (kind === 'cpf') {
      const clean = normalizeCpf(value);
      if (!validateCpfChecksum(clean)) {
        return {
          ruleId: 'pix_format',
          passed: false,
          verdictContribution: 'BLOCKED',
          observed: { kind, value, normalized: clean },
          detail: 'INVALID_CHECK_DIGITS'
        };
      }
      return {
        ruleId: 'pix_format',
        passed: true,
        verdictContribution: 'APPROVED',
        observed: { kind, value, normalized: clean },
        detail: 'PIX_FORMAT_VALID'
      };
    }

    if (kind === 'cnpj') {
      const clean = normalizeCnpj(value);
      if (!validateCnpjChecksum(clean)) {
        return {
          ruleId: 'pix_format',
          passed: false,
          verdictContribution: 'BLOCKED',
          observed: { kind, value, normalized: clean },
          detail: 'INVALID_CHECK_DIGITS'
        };
      }
      return {
        ruleId: 'pix_format',
        passed: true,
        verdictContribution: 'APPROVED',
        observed: { kind, value, normalized: clean },
        detail: 'PIX_FORMAT_VALID'
      };
    }

    if (kind === 'pix_key') {
      const detected = normalizePixKey(value);
      if (detected.type === 'cpf' && !validateCpfChecksum(detected.normalized)) {
        return {
          ruleId: 'pix_format',
          passed: false,
          verdictContribution: 'BLOCKED',
          observed: { kind, value, detectedType: detected.type, normalized: detected.normalized },
          detail: 'INVALID_CHECK_DIGITS'
        };
      }
      if (detected.type === 'cnpj' && !validateCnpjChecksum(detected.normalized)) {
        return {
          ruleId: 'pix_format',
          passed: false,
          verdictContribution: 'BLOCKED',
          observed: { kind, value, detectedType: detected.type, normalized: detected.normalized },
          detail: 'INVALID_CHECK_DIGITS'
        };
      }
      return {
        ruleId: 'pix_format',
        passed: true,
        verdictContribution: 'APPROVED',
        observed: { kind, value, detectedType: detected.type, normalized: detected.normalized },
        detail: 'PIX_FORMAT_VALID'
      };
    }

    if (kind === 'domain') {
      const trimmed = value.trim().toLowerCase();
      const valid = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(trimmed);
      return {
        ruleId: 'pix_format',
        passed: valid,
        verdictContribution: valid ? 'APPROVED' : 'BLOCKED',
        observed: { kind, value, trimmed },
        detail: valid ? 'PIX_FORMAT_VALID' : 'INVALID_DOMAIN_FORMAT'
      };
    }

    return {
      ruleId: 'pix_format',
      passed: false,
      verdictContribution: 'BLOCKED',
      observed: { kind, value },
      detail: 'UNKNOWN_COUNTERPARTY_KIND'
    };
  } catch (err: unknown) {
    return {
      ruleId: 'pix_format',
      passed: false,
      verdictContribution: 'BLOCKED',
      observed: { kind, value, error: (err as Error).message },
      detail: 'INVALID_PIX_FORMAT'
    };
  }
}
