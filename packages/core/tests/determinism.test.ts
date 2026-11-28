import { describe, it, expect } from 'vitest';
import { evaluateMandate } from '../src/engine.js';
import { canonicalJsonStringify } from '../src/canonical-json.js';
import type { Mandate, EvaluationRequest } from '../src/types.js';

/**
 * DETERMINISM CONTRACT (audit-critical)
 * The engine must NEVER read the system clock internally.
 * Given the same Mandate + same EvaluationRequest + same Context,
 * the output must be byte-identical regardless of when the calculation runs.
 */
describe('MANDATO Core Engine — Determinism Contract', () => {
  const mandate: Mandate = {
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

  const createRequest = (requestedAt: string): EvaluationRequest => ({
    idempotencyKey: 'idemp-det-01',
    mandateId: mandate.id,
    action: 'pix_transfer',
    amount: 10000,
    currency: 'BRL',
    counterparty: { kind: 'pix_key', value: 'loja@exemplo.com' },
    requestedAt
  });

  it('same input + same requestedAt -> byte-identical output across repeated runs', () => {
    const req = createRequest('2026-08-17T14:00:00.000Z');
    const ctx = { laudoId: 'laudo-fixed-01', authorizationToken: 'token-fixed-01' };

    const run1 = evaluateMandate(mandate, req, ctx);
    const run2 = evaluateMandate(mandate, req, ctx);

    const json1 = canonicalJsonStringify(run1);
    const json2 = canonicalJsonStringify(run2);

    expect(json1).toBe(json2);
  });

  it('different requestedAt results in distinct timestamp observations without touching Date.now()', () => {
    const req1 = createRequest('2026-08-17T14:00:00.000Z');
    const req2 = createRequest('2026-08-18T14:00:00.000Z');
    const ctx = { laudoId: 'laudo-fixed-01', authorizationToken: 'token-fixed-01' };

    const run1 = evaluateMandate(mandate, req1, ctx);
    const run2 = evaluateMandate(mandate, req2, ctx);

    const exp1 = run1.reasons.find((r) => r.ruleId === 'mandate_validity_period');
    const exp2 = run2.reasons.find((r) => r.ruleId === 'mandate_validity_period');

    expect(exp1?.observed.requestedAt).toBe('2026-08-17T14:00:00.000Z');
    expect(exp2?.observed.requestedAt).toBe('2026-08-18T14:00:00.000Z');
  });
});
