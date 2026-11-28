import { describe, it, expect } from 'vitest';
import {
  evaluateMandate,
  evaluatePixFormat,
  evaluateTimeWindow,
  evaluateVelocity,
  evaluateBudgetWindow,
  evaluateNewPayeeFriction,
  evaluateCounterpartyAllowlist,
  canonicalJsonStringify,
  normalizePhoneE164,
  normalizePixKey,
  validatePixKeyFormat,
  validateCpfChecksum,
  validateCnpjChecksum,
  type Mandate,
  type EvaluationRequest,
  type MandateScope
} from '../src/index.js';

describe('Comprehensive Branch Coverage & Edge Cases', () => {
  const baseMandate: Mandate = {
    id: '01J6G7G2S00000000000000001',
    principalId: 'org-1',
    agentId: 'agent-1',
    agentPublicKey: 'ed25519-key-hex',
    status: 'ACTIVE',
    scope: {
      currency: 'BRL',
      maxPerTransaction: 50000,
      budgets: [{ amount: 200000, windowSeconds: 86400 }],
      allowedActions: ['pix_transfer'],
      counterpartyAllowlist: [{ kind: 'pix_key', value: 'loja@exemplo.com' }],
      velocity: [{ maxCalls: 10, windowSeconds: 60 }]
    },
    createdAt: '2026-08-01T00:00:00.000Z',
    expiresAt: '2026-12-31T23:59:59.000Z',
    engineVersion: '1.0.0',
    signature: 'sig-hex'
  };

  const baseReq: EvaluationRequest = {
    idempotencyKey: 'req-cov-1',
    mandateId: baseMandate.id,
    action: 'pix_transfer',
    amount: 10000,
    currency: 'BRL',
    counterparty: { kind: 'pix_key', value: 'loja@exemplo.com' },
    requestedAt: '2026-08-17T14:00:00.000Z'
  };

  describe('engine.ts branches', () => {
    it('handles invalid mandate schema safely', () => {
      const badMandate = { ...baseMandate, scope: null } as unknown as Mandate;
      const res = evaluateMandate(badMandate, baseReq);
      expect(res.verdict).toBe('BLOCKED');
      expect(res.reasons[0]?.detail).toBe('INVALID_MANDATE_SCHEMA');
    });

    it('evaluates newPayeeThresholdCentavos when supplied in context', () => {
      const res = evaluateMandate(baseMandate, baseReq, { newPayeeThresholdCentavos: 5000 });
      expect(res.reasons.some((r) => r.ruleId === 'new_payee_friction')).toBe(true);
    });

    it('handles mandate with revokedAt date in past', () => {
      const revokedDatedMandate: Mandate = {
        ...baseMandate,
        revokedAt: '2026-08-10T00:00:00.000Z'
      };
      const res = evaluateMandate(revokedDatedMandate, baseReq);
      expect(res.verdict).toBe('BLOCKED');
      const periodReason = res.reasons.find((r) => r.ruleId === 'mandate_validity_period');
      expect(periodReason?.passed).toBe(false);
    });
  });

  describe('pix-format.ts branches', () => {
    it('validates CPF kind when valid and when check digit fails', () => {
      const validCpfReq: EvaluationRequest = {
        ...baseReq,
        counterparty: { kind: 'cpf', value: '529.982.247-25' }
      };
      expect(evaluatePixFormat(validCpfReq).passed).toBe(true);

      const invalidCheckDigitCpfReq: EvaluationRequest = {
        ...baseReq,
        counterparty: { kind: 'cpf', value: '52998224724' }
      };
      const res = evaluatePixFormat(invalidCheckDigitCpfReq);
      expect(res.passed).toBe(false);
      expect(res.detail).toBe('INVALID_CHECK_DIGITS');
    });

    it('validates CNPJ kind successfully and when invalid', () => {
      const validCnpjReq: EvaluationRequest = {
        ...baseReq,
        counterparty: { kind: 'cnpj', value: '11.222.333/0001-81' }
      };
      const validRes = evaluatePixFormat(validCnpjReq);
      expect(validRes.passed).toBe(true);

      const invalidCnpjReq: EvaluationRequest = {
        ...baseReq,
        counterparty: { kind: 'cnpj', value: '11.222.333/0001-00' }
      };
      const invalidRes = evaluatePixFormat(invalidCnpjReq);
      expect(invalidRes.passed).toBe(false);
      expect(invalidRes.detail).toBe('INVALID_CHECK_DIGITS');
    });

    it('validates domain kind successfully and when invalid', () => {
      const validDomainReq: EvaluationRequest = {
        ...baseReq,
        counterparty: { kind: 'domain', value: 'api.merchant.com.br' }
      };
      const validRes = evaluatePixFormat(validDomainReq);
      expect(validRes.passed).toBe(true);

      const invalidDomainReq: EvaluationRequest = {
        ...baseReq,
        counterparty: { kind: 'domain', value: '-invalid-domain-' }
      };
      const invalidRes = evaluatePixFormat(invalidDomainReq);
      expect(invalidRes.passed).toBe(false);
      expect(invalidRes.detail).toBe('INVALID_DOMAIN_FORMAT');
    });

    it('validates pix_key containing valid and invalid CPF / CNPJ', () => {
      const validPixCpf: EvaluationRequest = {
        ...baseReq,
        counterparty: { kind: 'pix_key', value: '52998224725' }
      };
      expect(evaluatePixFormat(validPixCpf).passed).toBe(true);

      const invalidPixCpf: EvaluationRequest = {
        ...baseReq,
        counterparty: { kind: 'pix_key', value: '52998224724' }
      };
      expect(evaluatePixFormat(invalidPixCpf).passed).toBe(false);

      const validPixCnpj: EvaluationRequest = {
        ...baseReq,
        counterparty: { kind: 'pix_key', value: '11222333000181' }
      };
      expect(evaluatePixFormat(validPixCnpj).passed).toBe(true);

      const invalidPixCnpj: EvaluationRequest = {
        ...baseReq,
        counterparty: { kind: 'pix_key', value: '11222333000199' }
      };
      expect(evaluatePixFormat(invalidPixCnpj).passed).toBe(false);
    });

    it('handles unknown counterparty kind gracefully', () => {
      const unknownReq: EvaluationRequest = {
        ...baseReq,
        counterparty: { kind: 'unknown_kind' as any, value: 'something' }
      };
      const res = evaluatePixFormat(unknownReq);
      expect(res.passed).toBe(false);
      expect(res.detail).toBe('UNKNOWN_COUNTERPARTY_KIND');
    });

    it('tests catch block and error formatting in pix-format.ts', () => {
      const malformedPixKeyReq: EvaluationRequest = {
        ...baseReq,
        counterparty: { kind: 'pix_key', value: 'invalid-chave!!' }
      };
      const res = evaluatePixFormat(malformedPixKeyReq);
      expect(res.passed).toBe(false);
      expect(res.detail).toBe('INVALID_PIX_FORMAT');

      // Test invalid CPF/CNPJ throwing in normalize
      const badCpfReq: EvaluationRequest = {
        ...baseReq,
        counterparty: { kind: 'cpf', value: '123' }
      };
      expect(evaluatePixFormat(badCpfReq).passed).toBe(false);

      const badCnpjReq: EvaluationRequest = {
        ...baseReq,
        counterparty: { kind: 'cnpj', value: '123' }
      };
      expect(evaluatePixFormat(badCnpjReq).passed).toBe(false);
    });
  });

  describe('time-window.ts branches', () => {
    it('returns NO_TIME_WINDOWS_CONFIGURED if timeWindows is empty', () => {
      const scope: MandateScope = {
        ...baseMandate.scope,
        timeWindows: []
      };
      const res = evaluateTimeWindow(baseReq, scope);
      expect(res.passed).toBe(true);
      expect(res.detail).toBe('NO_TIME_WINDOWS_CONFIGURED');
    });

    it('handles daysOfWeek filtering (day matches vs day does not match)', () => {
      // 2026-08-17 is a Monday (dayOfWeek = 1)
      const scopeMatchingDay: MandateScope = {
        ...baseMandate.scope,
        timeWindows: [
          {
            daysOfWeek: [1, 2, 3], // Mon, Tue, Wed
            startHour: 8,
            startMinute: 0,
            endHour: 18,
            endMinute: 0,
            timezone: 'America/Sao_Paulo'
          }
        ]
      };
      expect(evaluateTimeWindow(baseReq, scopeMatchingDay).passed).toBe(true);

      const scopeNonMatchingDay: MandateScope = {
        ...baseMandate.scope,
        timeWindows: [
          {
            daysOfWeek: [0, 6], // Sun, Sat only
            startHour: 8,
            startMinute: 0,
            endHour: 18,
            endMinute: 0,
            timezone: 'America/Sao_Paulo'
          }
        ]
      };
      expect(evaluateTimeWindow(baseReq, scopeNonMatchingDay).passed).toBe(false);
    });

    it('handles overnight time windows (e.g. 22:00 to 06:00)', () => {
      // 14:00 UTC = 11:00 BRT
      const overnightScope: MandateScope = {
        ...baseMandate.scope,
        timeWindows: [
          {
            startHour: 22,
            startMinute: 0,
            endHour: 6,
            endMinute: 0,
            timezone: 'America/Sao_Paulo'
          }
        ]
      };
      expect(evaluateTimeWindow(baseReq, overnightScope).passed).toBe(false);

      // Request at 23:30 BRT (02:30 UTC next day)
      const nightReq: EvaluationRequest = {
        ...baseReq,
        requestedAt: '2026-08-18T02:30:00.000Z'
      };
      expect(evaluateTimeWindow(nightReq, overnightScope).passed).toBe(true);
    });

    it('handles invalid timezone string in time-window gracefully', () => {
      const badTzScope: MandateScope = {
        ...baseMandate.scope,
        timeWindows: [
          {
            startHour: 9,
            startMinute: 0,
            endHour: 18,
            endMinute: 0,
            timezone: 'Invalid/Timezone'
          }
        ]
      };
      expect(evaluateTimeWindow(baseReq, badTzScope).passed).toBe(false);
    });
  });

  describe('velocity.ts & budget-window.ts empty configurations', () => {
    it('handles empty velocity limits gracefully', () => {
      const scope: MandateScope = { ...baseMandate.scope, velocity: [] };
      const res = evaluateVelocity(baseReq, scope);
      expect(res.passed).toBe(true);
      expect(res.detail).toBe('NO_VELOCITY_LIMITS_CONFIGURED');
    });

    it('handles empty budgets gracefully', () => {
      const scope: MandateScope = { ...baseMandate.scope, budgets: [] };
      const res = evaluateBudgetWindow(baseReq, scope);
      expect(res.passed).toBe(true);
      expect(res.detail).toBe('NO_BUDGETS_CONFIGURED');
    });

    it('tests budget-window history filtering branches with unconfirmed payments', () => {
      const historyWithVariousPayments = [
        {
          timestamp: '2026-08-01T10:00:00.000Z', // Far in the past (outside 24h window)
          amount: 5000,
          counterparty: { kind: 'pix_key' as const, value: 'loja@exemplo.com' },
          action: 'pix_transfer',
          status: 'CONFIRMED' as const
        },
        {
          timestamp: '2026-08-17T13:00:00.000Z',
          amount: 5000,
          counterparty: { kind: 'pix_key' as const, value: 'loja@exemplo.com' },
          action: 'pix_transfer',
          status: 'CONFIRMED' as const
        },
        {
          timestamp: '2026-08-17T13:30:00.000Z',
          amount: 5000,
          counterparty: { kind: 'pix_key' as const, value: 'loja@exemplo.com' },
          action: 'pix_transfer',
          status: 'OTHER' as any // not CONFIRMED or RESERVED
        }
      ];
      const res = evaluateBudgetWindow(baseReq, baseMandate.scope, historyWithVariousPayments);
      expect(res.passed).toBe(true);
      expect(res.observed.spentInWindow).toBe(5000);
    });
  });

  describe('new-payee-friction.ts branches', () => {
    it('returns NEW_PAYEE_FRICTION_DISABLED when threshold <= 0 or undefined', () => {
      expect(evaluateNewPayeeFriction(baseReq, [], undefined).detail).toBe('NEW_PAYEE_FRICTION_DISABLED');
      expect(evaluateNewPayeeFriction(baseReq, [], 0).detail).toBe('NEW_PAYEE_FRICTION_DISABLED');
    });

    it('returns NEW_PAYEE_UNDER_THRESHOLD when amount is under threshold', () => {
      const res = evaluateNewPayeeFriction(baseReq, [], 50000); // 10000 < 50000
      expect(res.passed).toBe(true);
      expect(res.detail).toBe('NEW_PAYEE_UNDER_THRESHOLD');
    });

    it('tests new-payee-friction with domain kind and unconfirmed status', () => {
      const historyWithUnconfirmed = [
        {
          timestamp: '2026-08-01T10:00:00.000Z',
          amount: 5000,
          counterparty: { kind: 'cpf' as const, value: '529.982.247-25' },
          action: 'pix_transfer',
          status: 'RESERVED' as const
        },
        {
          timestamp: '2026-08-01T10:00:00.000Z',
          amount: 5000,
          counterparty: { kind: 'domain' as const, value: 'store.com' },
          action: 'purchase',
          status: 'CONFIRMED' as const
        }
      ];

      const domainReq: EvaluationRequest = {
        ...baseReq,
        counterparty: { kind: 'domain', value: 'store.com' }
      };
      expect(evaluateNewPayeeFriction(domainReq, historyWithUnconfirmed, 5000).detail).toBe('KNOWN_PAYEE');

      const otherDomainReq: EvaluationRequest = {
        ...baseReq,
        counterparty: { kind: 'domain', value: 'other.com' }
      };
      expect(evaluateNewPayeeFriction(otherDomainReq, historyWithUnconfirmed, 5000).detail).toBe('NEW_PAYEE_ABOVE_THRESHOLD');
    });
  });

  describe('counterparty-allowlist.ts cross-matching and kind normalization', () => {
    it('matches CPF and CNPJ counterparties in allowlist', () => {
      const scope: MandateScope = {
        ...baseMandate.scope,
        counterpartyAllowlist: [
          { kind: 'cpf', value: '529.982.247-25' },
          { kind: 'cnpj', value: '11.222.333/0001-81' },
          { kind: 'domain', value: 'STORE.COM' }
        ]
      };

      const cpfReq: EvaluationRequest = {
        ...baseReq,
        counterparty: { kind: 'cpf', value: '52998224725' }
      };
      expect(evaluateCounterpartyAllowlist(cpfReq, scope).passed).toBe(true);

      const cnpjReq: EvaluationRequest = {
        ...baseReq,
        counterparty: { kind: 'cnpj', value: '11222333000181' }
      };
      expect(evaluateCounterpartyAllowlist(cnpjReq, scope).passed).toBe(true);

      const domainReq: EvaluationRequest = {
        ...baseReq,
        counterparty: { kind: 'domain', value: 'store.com' }
      };
      expect(evaluateCounterpartyAllowlist(domainReq, scope).passed).toBe(true);
    });
  });

  describe('normalization.ts & validators.ts edge branches', () => {
    it('normalizes international and national phone representations', () => {
      expect(normalizePhoneE164('+5511987654321')).toBe('+5511987654321');
      expect(normalizePhoneE164('5511987654321')).toBe('+5511987654321');
      expect(normalizePhoneE164('1187654321')).toBe('+551187654321'); // 10-digit landline
    });

    it('detects 10-digit phone in normalizePixKey', () => {
      const res = normalizePixKey('1133334444');
      expect(res.type).toBe('phone');
      expect(res.normalized).toBe('+551133334444');
    });

    it('tests validatePixKeyFormat with domain and various kinds', () => {
      expect(validatePixKeyFormat('domain', 'sub.example.com.br')).toBe(true);
      expect(validatePixKeyFormat('domain', 'invalid..domain')).toBe(false);
      expect(validatePixKeyFormat('unknown' as any, 'val')).toBe(false);
      expect(validatePixKeyFormat('pix_key', '11222333000199')).toBe(false); // invalid CNPJ key
      expect(validatePixKeyFormat('pix_key', '11222333000181')).toBe(true); // valid CNPJ key
    });

    it('tests CPF / CNPJ remainder < 2 calculations', () => {
      // 000.000.001-91 has remainder calculation < 2 producing 0
      expect(validateCpfChecksum('00000000191')).toBe(true);
      expect(validateCnpjChecksum('00000000000191')).toBe(true);
    });

    it('tests validators.ts catch blocks and error paths', () => {
      expect(validateCpfChecksum('invalid-cpf-string')).toBe(false);
      expect(validateCnpjChecksum('invalid-cnpj-string')).toBe(false);
      expect(validatePixKeyFormat('cpf', 'bad')).toBe(false);
      expect(validatePixKeyFormat('cnpj', 'bad')).toBe(false);
      expect(validatePixKeyFormat('pix_key', 'bad-format')).toBe(false);
    });

    it('tests normalization error for phone without +55 of invalid length', () => {
      expect(() => normalizePhoneE164('12345')).toThrow();
    });
  });

  describe('canonical-json.ts edge branches', () => {
    it('handles primitive numbers, booleans, arrays and empty values', () => {
      expect(canonicalJsonStringify(42)).toBe('42');
      expect(canonicalJsonStringify(true)).toBe('true');
      expect(canonicalJsonStringify(false)).toBe('false');
      expect(canonicalJsonStringify([1, 2, 3])).toBe('[1,2,3]');
      expect(() => canonicalJsonStringify(undefined)).toThrow();
      expect(() => canonicalJsonStringify([undefined, 1])).toThrow();
    });
  });
});
