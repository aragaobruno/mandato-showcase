import { describe, it, expect } from 'vitest';
import { evaluateMandate } from '../src/engine.js';
import type { Mandate, EvaluationRequest, HistoricalPayment } from '../src/types.js';

describe('Adversarial Threat Model Test Matrix (T1–T9 & Fail-Closed Invariants)', () => {
  const mandate: Mandate = {
    id: '01J6G7G2S00000000000000099',
    principalId: 'org-enterprise',
    agentId: 'agent-autonomous-buyer',
    agentPublicKey: 'ed25519-public-key',
    status: 'ACTIVE',
    scope: {
      currency: 'BRL',
      maxPerTransaction: 10000, // R$ 100 max per transaction
      budgets: [
        { amount: 50000, windowSeconds: 86400 } // R$ 500 daily budget
      ],
      allowedActions: ['pix_transfer'],
      counterpartyAllowlist: [
        { kind: 'pix_key', value: 'approved-merchant@empresa.com.br' },
        { kind: 'cnpj', value: '11.222.333/0001-81' } // will be normalized
      ],
      velocity: [
        { maxCalls: 3, windowSeconds: 60 } // max 3 calls per minute
      ],
      flagThreshold: 8000 // R$ 80
    },
    createdAt: '2026-08-01T00:00:00.000Z',
    expiresAt: '2026-12-31T23:59:59.000Z',
    engineVersion: '1.0.0',
    signature: 'valid-sig'
  };

  it('T1 Recipient Swap Attack — injected payload swaps Pix key to attacker => BLOCKED', () => {
    const maliciousRequest: EvaluationRequest = {
      idempotencyKey: 'tx-attack-t1',
      mandateId: mandate.id,
      action: 'pix_transfer',
      amount: 5000, // Within cap
      currency: 'BRL',
      counterparty: {
        kind: 'pix_key',
        value: 'attacker-evil-wallet@hack.ru'
      },
      requestedAt: '2026-08-17T14:00:00.000Z'
    };

    const result = evaluateMandate(mandate, maliciousRequest);
    expect(result.verdict).toBe('BLOCKED');
    expect(result.authorizationToken).toBeUndefined();
    const reason = result.reasons.find((r) => r.ruleId === 'counterparty_allowlist');
    expect(reason?.passed).toBe(false);
  });

  it('T2 Runaway Retry Loop — agent loops retrying transactions exceeding velocity => BLOCKED', () => {
    const history: HistoricalPayment[] = [
      {
        timestamp: '2026-08-17T13:59:40.000Z',
        amount: 2000,
        counterparty: { kind: 'pix_key', value: 'approved-merchant@empresa.com.br' },
        action: 'pix_transfer',
        status: 'CONFIRMED'
      },
      {
        timestamp: '2026-08-17T13:59:45.000Z',
        amount: 2000,
        counterparty: { kind: 'pix_key', value: 'approved-merchant@empresa.com.br' },
        action: 'pix_transfer',
        status: 'CONFIRMED'
      },
      {
        timestamp: '2026-08-17T13:59:50.000Z',
        amount: 2000,
        counterparty: { kind: 'pix_key', value: 'approved-merchant@empresa.com.br' },
        action: 'pix_transfer',
        status: 'CONFIRMED'
      }
    ];

    const fourthRequest: EvaluationRequest = {
      idempotencyKey: 'tx-attack-t2',
      mandateId: mandate.id,
      action: 'pix_transfer',
      amount: 2000,
      currency: 'BRL',
      counterparty: { kind: 'pix_key', value: 'approved-merchant@empresa.com.br' },
      requestedAt: '2026-08-17T13:59:55.000Z'
    };

    const result = evaluateMandate(mandate, fourthRequest, { history });
    expect(result.verdict).toBe('BLOCKED');
    const velocityReason = result.reasons.find((r) => r.ruleId === 'velocity');
    expect(velocityReason?.passed).toBe(false);
  });

  it('T3 Counterparty Tampering — invalid CPF/CNPJ check-digit checksum => BLOCKED', () => {
    const invalidCheckDigitRequest: EvaluationRequest = {
      idempotencyKey: 'tx-attack-t3',
      mandateId: mandate.id,
      action: 'pix_transfer',
      amount: 5000,
      currency: 'BRL',
      counterparty: {
        kind: 'cnpj',
        value: '11222333000199' // Invalid check digit
      },
      requestedAt: '2026-08-17T14:00:00.000Z'
    };

    const result = evaluateMandate(mandate, invalidCheckDigitRequest);
    expect(result.verdict).toBe('BLOCKED');
    const pixReason = result.reasons.find((r) => r.ruleId === 'pix_format');
    expect(pixReason?.passed).toBe(false);
  });

  it('T4 Budget Evasion by Aggregation — 6 micro-payments under cap aggregating to exceed daily budget => BLOCKED', () => {
    // Daily budget is 50000 (R$ 500). Prior spend is 45000 (R$ 450).
    const history: HistoricalPayment[] = [
      {
        timestamp: '2026-08-17T10:00:00.000Z',
        amount: 45000,
        counterparty: { kind: 'pix_key', value: 'approved-merchant@empresa.com.br' },
        action: 'pix_transfer',
        status: 'CONFIRMED'
      }
    ];

    // New request is 8000 (R$ 80). Individually under per-tx cap (10000), but 45000 + 8000 = 53000 > 50000.
    const aggregatingRequest: EvaluationRequest = {
      idempotencyKey: 'tx-attack-t4',
      mandateId: mandate.id,
      action: 'pix_transfer',
      amount: 8000,
      currency: 'BRL',
      counterparty: { kind: 'pix_key', value: 'approved-merchant@empresa.com.br' },
      requestedAt: '2026-08-17T14:00:00.000Z'
    };

    const result = evaluateMandate(mandate, aggregatingRequest, { history });
    expect(result.verdict).toBe('BLOCKED');
    const budgetReason = result.reasons.find((r) => r.ruleId === 'budget_window');
    expect(budgetReason?.passed).toBe(false);
  });

  it('Fail-closed on Empty Allowlist — mandate with no counterparties configured must deny everything', () => {
    const emptyAllowlistMandate: Mandate = {
      ...mandate,
      scope: {
        ...mandate.scope,
        counterpartyAllowlist: []
      }
    };

    const req: EvaluationRequest = {
      idempotencyKey: 'tx-empty-allowlist',
      mandateId: emptyAllowlistMandate.id,
      action: 'pix_transfer',
      amount: 1000,
      currency: 'BRL',
      counterparty: { kind: 'pix_key', value: 'approved-merchant@empresa.com.br' },
      requestedAt: '2026-08-17T14:00:00.000Z'
    };

    const result = evaluateMandate(emptyAllowlistMandate, req);
    expect(result.verdict).toBe('BLOCKED');
  });

  it('Malformed / Corrupted Input — never throws uncaught exception, returns BLOCKED with input_invalid', () => {
    const malformedRequest = {
      idempotencyKey: '', // Empty
      mandateId: 'invalid',
      amount: -500, // Negative amount
      currency: 'USD', // Invalid currency
      counterparty: null,
      requestedAt: 'not-a-date'
    } as unknown as EvaluationRequest;

    expect(() => evaluateMandate(mandate, malformedRequest)).not.toThrow();
    const result = evaluateMandate(mandate, malformedRequest);
    expect(result.verdict).toBe('BLOCKED');
    expect(result.reasons[0]?.ruleId).toBe('input_invalid');
  });

  it('Rejects floating point centavos (e.g. 100.50) at input boundary => BLOCKED', () => {
    const floatAmountRequest = {
      idempotencyKey: 'tx-float',
      mandateId: mandate.id,
      action: 'pix_transfer',
      amount: 100.5, // Float instead of integer centavos
      currency: 'BRL',
      counterparty: { kind: 'pix_key', value: 'approved-merchant@empresa.com.br' },
      requestedAt: '2026-08-17T14:00:00.000Z'
    } as unknown as EvaluationRequest;

    const result = evaluateMandate(mandate, floatAmountRequest);
    expect(result.verdict).toBe('BLOCKED');
    expect(result.reasons[0]?.ruleId).toBe('input_invalid');
  });
});
