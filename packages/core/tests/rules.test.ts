import { describe, it, expect } from 'vitest';
import { evaluatePerTxCap } from '../src/rules/per-tx-cap.js';
import { evaluateBudgetWindow } from '../src/rules/budget-window.js';
import { evaluateCounterpartyAllowlist } from '../src/rules/counterparty-allowlist.js';
import { evaluateVelocity } from '../src/rules/velocity.js';
import { evaluateAllowedActions } from '../src/rules/allowed-actions.js';
import { evaluateTimeWindow } from '../src/rules/time-window.js';
import { evaluateFlagThreshold } from '../src/rules/flag-threshold.js';
import { evaluateNewPayeeFriction } from '../src/rules/new-payee-friction.js';
import { evaluatePixFormat } from '../src/rules/pix-format.js';
import type { EvaluationRequest, MandateScope, HistoricalPayment } from '../src/types.js';

describe('Isolated Rule Evaluation', () => {
  const baseRequest: EvaluationRequest = {
    idempotencyKey: 'req-001',
    mandateId: 'mandate-001',
    action: 'pix_transfer',
    amount: 15000, // R$ 150,00
    currency: 'BRL',
    counterparty: {
      kind: 'pix_key',
      value: 'loja@exemplo.com.br'
    },
    requestedAt: '2026-08-17T14:00:00.000Z'
  };

  describe('Rule: per_tx_cap', () => {
    it('passes when amount <= maxPerTransaction', () => {
      const scope: MandateScope = {
        currency: 'BRL',
        maxPerTransaction: 20000,
        budgets: [],
        allowedActions: ['pix_transfer'],
        counterpartyAllowlist: [{ kind: 'pix_key', value: 'loja@exemplo.com.br' }],
        velocity: []
      };
      const outcome = evaluatePerTxCap(baseRequest, scope);
      expect(outcome.passed).toBe(true);
      expect(outcome.ruleId).toBe('per_tx_cap');
      expect(outcome.detail).toBe('PASS_WITHIN_CAP');
    });

    it('fails (BLOCKED) when amount > maxPerTransaction', () => {
      const scope: MandateScope = {
        currency: 'BRL',
        maxPerTransaction: 10000,
        budgets: [],
        allowedActions: ['pix_transfer'],
        counterpartyAllowlist: [{ kind: 'pix_key', value: 'loja@exemplo.com.br' }],
        velocity: []
      };
      const outcome = evaluatePerTxCap(baseRequest, scope);
      expect(outcome.passed).toBe(false);
      expect(outcome.verdictContribution).toBe('BLOCKED');
      expect(outcome.detail).toBe('EXCEEDS_PER_TX_CAP');
    });
  });

  describe('Rule: budget_window', () => {
    it('passes when accumulated spend + request <= budget amount', () => {
      const scope: MandateScope = {
        currency: 'BRL',
        maxPerTransaction: 50000,
        budgets: [{ amount: 100000, windowSeconds: 86400 }], // R$ 1.000 / dia
        allowedActions: ['pix_transfer'],
        counterpartyAllowlist: [],
        velocity: []
      };
      const history: HistoricalPayment[] = [
        {
          timestamp: '2026-08-17T10:00:00.000Z',
          amount: 30000,
          counterparty: { kind: 'pix_key', value: 'a@b.com' },
          action: 'pix_transfer',
          status: 'CONFIRMED'
        }
      ];
      const outcome = evaluateBudgetWindow(baseRequest, scope, history);
      expect(outcome.passed).toBe(true);
      expect(outcome.observed.spentInWindow).toBe(30000);
      expect(outcome.observed.budgetRemaining).toBe(70000);
    });

    it('fails (BLOCKED) when accumulated spend + request > budget amount', () => {
      const scope: MandateScope = {
        currency: 'BRL',
        maxPerTransaction: 50000,
        budgets: [{ amount: 40000, windowSeconds: 86400 }],
        allowedActions: ['pix_transfer'],
        counterpartyAllowlist: [],
        velocity: []
      };
      const history: HistoricalPayment[] = [
        {
          timestamp: '2026-08-17T12:00:00.000Z',
          amount: 30000,
          counterparty: { kind: 'pix_key', value: 'a@b.com' },
          action: 'pix_transfer',
          status: 'CONFIRMED'
        }
      ];
      const outcome = evaluateBudgetWindow(baseRequest, scope, history);
      expect(outcome.passed).toBe(false);
      expect(outcome.verdictContribution).toBe('BLOCKED');
      expect(outcome.detail).toBe('BUDGET_EXCEEDED');
    });
  });

  describe('Rule: counterparty_allowlist', () => {
    it('passes when counterparty matches normalized allowlist item', () => {
      const scope: MandateScope = {
        currency: 'BRL',
        maxPerTransaction: 50000,
        budgets: [],
        allowedActions: ['pix_transfer'],
        counterpartyAllowlist: [{ kind: 'pix_key', value: 'LOJA@exemplo.com.br' }],
        velocity: []
      };
      const outcome = evaluateCounterpartyAllowlist(baseRequest, scope);
      expect(outcome.passed).toBe(true);
      expect(outcome.detail).toBe('COUNTERPARTY_ALLOWED');
    });

    it('fails (BLOCKED) when counterparty is not in allowlist', () => {
      const scope: MandateScope = {
        currency: 'BRL',
        maxPerTransaction: 50000,
        budgets: [],
        allowedActions: ['pix_transfer'],
        counterpartyAllowlist: [{ kind: 'pix_key', value: 'outro@exemplo.com.br' }],
        velocity: []
      };
      const outcome = evaluateCounterpartyAllowlist(baseRequest, scope);
      expect(outcome.passed).toBe(false);
      expect(outcome.verdictContribution).toBe('BLOCKED');
      expect(outcome.detail).toBe('COUNTERPARTY_NOT_ALLOWED');
    });

    it('fails (BLOCKED) when allowlist is empty (fail-closed)', () => {
      const scope: MandateScope = {
        currency: 'BRL',
        maxPerTransaction: 50000,
        budgets: [],
        allowedActions: ['pix_transfer'],
        counterpartyAllowlist: [],
        velocity: []
      };
      const outcome = evaluateCounterpartyAllowlist(baseRequest, scope);
      expect(outcome.passed).toBe(false);
      expect(outcome.verdictContribution).toBe('BLOCKED');
      expect(outcome.detail).toBe('ALLOWLIST_EMPTY_FAIL_CLOSED');
    });
  });

  describe('Rule: velocity', () => {
    it('passes when call count within window is under maxCalls', () => {
      const scope: MandateScope = {
        currency: 'BRL',
        maxPerTransaction: 50000,
        budgets: [],
        allowedActions: [],
        counterpartyAllowlist: [],
        velocity: [{ maxCalls: 5, windowSeconds: 60 }]
      };
      const history: HistoricalPayment[] = [
        {
          timestamp: '2026-08-17T13:59:30.000Z',
          amount: 1000,
          counterparty: { kind: 'pix_key', value: 'a@b.com' },
          action: 'pix_transfer',
          status: 'CONFIRMED'
        }
      ];
      const outcome = evaluateVelocity(baseRequest, scope, history);
      expect(outcome.passed).toBe(true);
      expect(outcome.detail).toBe('VELOCITY_OK');
    });

    it('fails (BLOCKED) when calls in window >= maxCalls', () => {
      const scope: MandateScope = {
        currency: 'BRL',
        maxPerTransaction: 50000,
        budgets: [],
        allowedActions: [],
        counterpartyAllowlist: [],
        velocity: [{ maxCalls: 2, windowSeconds: 60 }]
      };
      const history: HistoricalPayment[] = [
        {
          timestamp: '2026-08-17T13:59:30.000Z',
          amount: 1000,
          counterparty: { kind: 'pix_key', value: 'a@b.com' },
          action: 'pix_transfer',
          status: 'CONFIRMED'
        },
        {
          timestamp: '2026-08-17T13:59:45.000Z',
          amount: 1000,
          counterparty: { kind: 'pix_key', value: 'a@b.com' },
          action: 'pix_transfer',
          status: 'CONFIRMED'
        }
      ];
      const outcome = evaluateVelocity(baseRequest, scope, history);
      expect(outcome.passed).toBe(false);
      expect(outcome.verdictContribution).toBe('BLOCKED');
      expect(outcome.detail).toBe('VELOCITY_EXCEEDED');
    });
  });

  describe('Rule: allowed_actions', () => {
    it('passes when action is in allowedActions', () => {
      const scope: MandateScope = {
        currency: 'BRL',
        maxPerTransaction: 50000,
        budgets: [],
        allowedActions: ['pix_transfer', 'pix_qr'],
        counterpartyAllowlist: [],
        velocity: []
      };
      const outcome = evaluateAllowedActions(baseRequest, scope);
      expect(outcome.passed).toBe(true);
      expect(outcome.detail).toBe('ACTION_ALLOWED');
    });

    it('fails (BLOCKED) when action is not in allowedActions', () => {
      const scope: MandateScope = {
        currency: 'BRL',
        maxPerTransaction: 50000,
        budgets: [],
        allowedActions: ['purchase'],
        counterpartyAllowlist: [],
        velocity: []
      };
      const outcome = evaluateAllowedActions(baseRequest, scope);
      expect(outcome.passed).toBe(false);
      expect(outcome.verdictContribution).toBe('BLOCKED');
      expect(outcome.detail).toBe('ACTION_NOT_ALLOWED');
    });
  });

  describe('Rule: time_window', () => {
    it('passes when requestedAt is within time window', () => {
      // 14:00 UTC = 11:00 BRT (America/Sao_Paulo)
      const scope: MandateScope = {
        currency: 'BRL',
        maxPerTransaction: 50000,
        budgets: [],
        allowedActions: [],
        counterpartyAllowlist: [],
        velocity: [],
        timeWindows: [
          {
            startHour: 9,
            startMinute: 0,
            endHour: 18,
            endMinute: 0,
            timezone: 'America/Sao_Paulo'
          }
        ]
      };
      const outcome = evaluateTimeWindow(baseRequest, scope);
      expect(outcome.passed).toBe(true);
    });

    it('triggers FLAGGED (soft rule) when requestedAt is outside time window', () => {
      // 14:00 UTC = 11:00 BRT. Window is 20:00 to 23:00 BRT.
      const scope: MandateScope = {
        currency: 'BRL',
        maxPerTransaction: 50000,
        budgets: [],
        allowedActions: [],
        counterpartyAllowlist: [],
        velocity: [],
        timeWindows: [
          {
            startHour: 20,
            startMinute: 0,
            endHour: 23,
            endMinute: 0,
            timezone: 'America/Sao_Paulo'
          }
        ]
      };
      const outcome = evaluateTimeWindow(baseRequest, scope);
      expect(outcome.passed).toBe(false);
      expect(outcome.verdictContribution).toBe('FLAGGED');
      expect(outcome.detail).toBe('OUTSIDE_TIME_WINDOW');
    });
  });

  describe('Rule: flag_threshold', () => {
    it('passes (no flag) when amount < flagThreshold', () => {
      const scope: MandateScope = {
        currency: 'BRL',
        maxPerTransaction: 50000,
        budgets: [],
        allowedActions: [],
        counterpartyAllowlist: [],
        velocity: [],
        flagThreshold: 20000 // R$ 200
      };
      const outcome = evaluateFlagThreshold(baseRequest, scope);
      expect(outcome.passed).toBe(true);
    });

    it('triggers FLAGGED when amount >= flagThreshold', () => {
      const scope: MandateScope = {
        currency: 'BRL',
        maxPerTransaction: 50000,
        budgets: [],
        allowedActions: [],
        counterpartyAllowlist: [],
        velocity: [],
        flagThreshold: 10000 // R$ 100 -> request is 15000 (R$ 150)
      };
      const outcome = evaluateFlagThreshold(baseRequest, scope);
      expect(outcome.passed).toBe(false);
      expect(outcome.verdictContribution).toBe('FLAGGED');
      expect(outcome.detail).toBe('ABOVE_FLAG_THRESHOLD');
    });
  });

  describe('Rule: R-PIX-3 new_payee_friction', () => {
    it('passes if payee was already paid before', () => {
      const history: HistoricalPayment[] = [
        {
          timestamp: '2026-08-01T10:00:00.000Z',
          amount: 5000,
          counterparty: { kind: 'pix_key', value: 'loja@exemplo.com.br' },
          action: 'pix_transfer',
          status: 'CONFIRMED'
        }
      ];
      const outcome = evaluateNewPayeeFriction(baseRequest, history, 5000);
      expect(outcome.passed).toBe(true);
      expect(outcome.detail).toBe('KNOWN_PAYEE');
    });

    it('triggers FLAGGED if first payment ever to counterparty above threshold', () => {
      const history: HistoricalPayment[] = []; // No previous payment to this payee
      const outcome = evaluateNewPayeeFriction(baseRequest, history, 10000); // threshold 10000 < 15000
      expect(outcome.passed).toBe(false);
      expect(outcome.verdictContribution).toBe('FLAGGED');
      expect(outcome.detail).toBe('NEW_PAYEE_ABOVE_THRESHOLD');
    });
  });

  describe('Rule: R-PIX-1 & R-PIX-2 pix_format', () => {
    it('passes for valid chave Pix', () => {
      const outcome = evaluatePixFormat(baseRequest);
      expect(outcome.passed).toBe(true);
      expect(outcome.detail).toBe('PIX_FORMAT_VALID');
    });

    it('fails (BLOCKED) for invalid CPF check-digit in pix_key or cpf kind', () => {
      const req: EvaluationRequest = {
        ...baseRequest,
        counterparty: { kind: 'cpf', value: '52998224724' }
      };
      const outcome = evaluatePixFormat(req);
      expect(outcome.passed).toBe(false);
      expect(outcome.verdictContribution).toBe('BLOCKED');
      expect(outcome.detail).toBe('INVALID_CHECK_DIGITS');
    });
  });
});
