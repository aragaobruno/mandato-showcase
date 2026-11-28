import { describe, it, expect } from 'vitest';
import { evaluateMandate } from '../src/engine.js';
import type { Mandate, EvaluationRequest } from '../src/types.js';

describe('Verdict Precedence & Full Evaluation Matrix', () => {
  const validMandate: Mandate = {
    id: '01J6G7G2S00000000000000001',
    principalId: 'org-1',
    agentId: 'agent-1',
    agentPublicKey: 'ed25519-key-hex',
    status: 'ACTIVE',
    scope: {
      currency: 'BRL',
      maxPerTransaction: 50000, // R$ 500
      budgets: [{ amount: 200000, windowSeconds: 86400 }], // R$ 2.000 / dia
      allowedActions: ['pix_transfer', 'pix_qr'],
      counterpartyAllowlist: [{ kind: 'pix_key', value: 'fornecedor@empresa.com' }],
      velocity: [{ maxCalls: 10, windowSeconds: 60 }],
      flagThreshold: 30000 // R$ 300
    },
    createdAt: '2026-08-01T00:00:00.000Z',
    expiresAt: '2026-12-31T23:59:59.000Z',
    engineVersion: '1.0.0',
    signature: 'sig-hex'
  };

  const validRequest: EvaluationRequest = {
    idempotencyKey: 'idemp-123',
    mandateId: validMandate.id,
    action: 'pix_transfer',
    amount: 10000, // R$ 100
    currency: 'BRL',
    counterparty: { kind: 'pix_key', value: 'fornecedor@empresa.com' },
    requestedAt: '2026-08-17T14:00:00.000Z'
  };

  it('1. Returns APPROVED when all rules pass', () => {
    const result = evaluateMandate(validMandate, validRequest);
    expect(result.verdict).toBe('APPROVED');
    expect(result.authorizationToken).toBeDefined();
    expect(result.reasons.length).toBeGreaterThan(0);
    expect(result.reasons.every((r) => r.passed)).toBe(true);
    expect(result.engineVersion).toBe('1.0.0');
  });

  it('2. Mandate status != ACTIVE => BLOCKED', () => {
    const revokedMandate: Mandate = { ...validMandate, status: 'REVOKED' };
    const result = evaluateMandate(revokedMandate, validRequest);
    expect(result.verdict).toBe('BLOCKED');
    expect(result.authorizationToken).toBeUndefined();
    const statusReason = result.reasons.find((r) => r.ruleId === 'mandate_status');
    expect(statusReason?.passed).toBe(false);
  });

  it('3. Mandate expired (requestedAt > expiresAt) => BLOCKED', () => {
    const req: EvaluationRequest = {
      ...validRequest,
      requestedAt: '2027-01-01T00:00:00.000Z'
    };
    const result = evaluateMandate(validMandate, req);
    expect(result.verdict).toBe('BLOCKED');
    const expReason = result.reasons.find((r) => r.ruleId === 'mandate_validity_period');
    expect(expReason?.passed).toBe(false);
  });

  it('4. FLAGGED wins over APPROVED when soft rule triggers', () => {
    const reqAboveFlag: EvaluationRequest = {
      ...validRequest,
      amount: 35000 // R$ 350 > flagThreshold R$ 300, but < maxPerTransaction R$ 500
    };
    const result = evaluateMandate(validMandate, reqAboveFlag);
    expect(result.verdict).toBe('FLAGGED');
    expect(result.authorizationToken).toBeUndefined();
    const flagReason = result.reasons.find((r) => r.ruleId === 'flag_threshold');
    expect(flagReason?.passed).toBe(false);
  });

  it('5. BLOCKED wins over FLAGGED (no short-circuit: all reasons captured)', () => {
    // Both triggers:
    // - amount 60000 exceeds maxPerTransaction (50000) -> BLOCKED
    // - amount 60000 exceeds flagThreshold (30000) -> FLAGGED
    // - counterparty not in allowlist -> BLOCKED
    const reqBoth: EvaluationRequest = {
      ...validRequest,
      amount: 60000,
      counterparty: { kind: 'pix_key', value: 'desconhecido@bad.com' }
    };
    const result = evaluateMandate(validMandate, reqBoth);
    expect(result.verdict).toBe('BLOCKED');
    expect(result.authorizationToken).toBeUndefined();

    // Check that reasons contain BOTH violations and all evaluated rules
    const capReason = result.reasons.find((r) => r.ruleId === 'per_tx_cap');
    const allowlistReason = result.reasons.find((r) => r.ruleId === 'counterparty_allowlist');
    const flagReason = result.reasons.find((r) => r.ruleId === 'flag_threshold');

    expect(capReason?.passed).toBe(false);
    expect(allowlistReason?.passed).toBe(false);
    expect(flagReason?.passed).toBe(false);
  });

  it('6. Evaluates all rules without short-circuiting', () => {
    const req: EvaluationRequest = {
      ...validRequest,
      action: 'unauthorized_action',
      amount: 99999999
    };
    const result = evaluateMandate(validMandate, req);
    expect(result.verdict).toBe('BLOCKED');
    // Ensure all standard rules are present in reasons
    const ruleIds = result.reasons.map((r) => r.ruleId);
    expect(ruleIds).toContain('mandate_status');
    expect(ruleIds).toContain('mandate_validity_period');
    expect(ruleIds).toContain('allowed_actions');
    expect(ruleIds).toContain('per_tx_cap');
    expect(ruleIds).toContain('counterparty_allowlist');
    expect(ruleIds).toContain('pix_format');
  });
});
