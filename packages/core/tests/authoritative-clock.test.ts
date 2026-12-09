import { describe, it, expect } from 'vitest';
import { evaluateMandate } from '../src/engine.js';
import type { Mandate, EvaluationRequest, HistoricalPayment } from '../src/types.js';

// Security regression (audit C1): the agent must not control the clock used by time-based rules.
const mandate: Mandate = {
  id: 'M1',
  principalId: 'org',
  agentId: 'agent',
  agentPublicKey: 'k',
  status: 'ACTIVE',
  scope: {
    currency: 'BRL',
    maxPerTransaction: 100000,
    budgets: [{ amount: 100000, windowSeconds: 86400 }],
    allowedActions: ['pix_transfer'],
    counterpartyAllowlist: [{ kind: 'pix_key', value: 'fornecedor@empresa.com' }],
    velocity: [{ maxCalls: 2, windowSeconds: 3600 }]
  },
  createdAt: '2026-01-01T00:00:00.000Z',
  expiresAt: '2026-06-01T00:00:00.000Z',
  engineVersion: '1.0.0',
  signature: 's'
};

const NOW = '2026-05-10T12:00:00.000Z';
const req = (requestedAt: string, amount = 50000): EvaluationRequest => ({
  idempotencyKey: 'k1',
  mandateId: 'M1',
  action: 'pix_transfer',
  amount,
  currency: 'BRL',
  counterparty: { kind: 'pix_key', value: 'fornecedor@empresa.com' },
  requestedAt
});
const spent: HistoricalPayment[] = [
  { timestamp: '2026-05-10T11:00:00.000Z', amount: 50000, counterparty: { kind: 'pix_key', value: 'fornecedor@empresa.com' }, action: 'pix_transfer', status: 'CONFIRMED' },
  { timestamp: '2026-05-10T11:30:00.000Z', amount: 50000, counterparty: { kind: 'pix_key', value: 'fornecedor@empresa.com' }, action: 'pix_transfer', status: 'CONFIRMED' }
];

describe('Authoritative clock (audit C1)', () => {
  it('a future requestedAt cannot escape the budget window when the server clock is supplied', () => {
    const forged = req('2026-05-20T12:00:00.000Z');
    const withoutClock = evaluateMandate(mandate, forged, { history: spent });
    const withClock = evaluateMandate(mandate, forged, { history: spent, now: NOW });

    expect(withoutClock.verdict).toBe('APPROVED'); // pure/offline mode trusts requestedAt
    expect(withClock.verdict).toBe('BLOCKED');
    expect(withClock.reasons.find((r) => r.ruleId === 'budget_window')?.detail).toBe('BUDGET_EXCEEDED');
  });

  it('a backdated requestedAt cannot revive an expired mandate', () => {
    const result = evaluateMandate(mandate, req('2026-05-01T00:00:00.000Z'), { now: '2026-07-01T00:00:00.000Z' });
    expect(result.verdict).toBe('BLOCKED');
    const validity = result.reasons.find((r) => r.ruleId === 'mandate_validity_period');
    expect(validity?.passed).toBe(false);
    expect(validity?.observed.clockSource).toBe('server');
  });

  it('blocks a request whose claimed time differs from the server clock beyond the tolerance', () => {
    const result = evaluateMandate(mandate, req('2026-05-10T12:05:00.000Z', 1000), { now: NOW, maxClockSkewMs: 60000 });
    const skew = result.reasons.find((r) => r.ruleId === 'request_clock_skew');
    expect(result.verdict).toBe('BLOCKED');
    expect(skew?.detail).toBe('CLOCK_SKEW_EXCEEDED');
    expect(skew?.observed.skewMs).toBe(300000);
  });

  it('accepts a request within the tolerance and records both times', () => {
    const result = evaluateMandate(mandate, req('2026-05-10T12:00:20.000Z', 1000), { now: NOW, maxClockSkewMs: 60000 });
    expect(result.verdict).toBe('APPROVED');
    const validity = result.reasons.find((r) => r.ruleId === 'mandate_validity_period');
    expect(validity?.observed.requestedAt).toBe('2026-05-10T12:00:20.000Z');
    expect(validity?.observed.evaluatedAt).toBe(NOW);
  });
});
