import type { EvaluationRequest, HistoricalPayment, RuleOutcome } from '../types.js';
import { normalizePixKey, normalizeCpf, normalizeCnpj } from '../normalization.js';

function normalizeValue(kind: string, val: string): string {
  try {
    switch (kind) {
      case 'pix_key':
        return normalizePixKey(val).normalized;
      case 'cpf':
        return normalizeCpf(val);
      case 'cnpj':
        return normalizeCnpj(val);
      default:
        return val.trim().toLowerCase();
    }
  } catch {
    return val.trim().toLowerCase();
  }
}

export function evaluateNewPayeeFriction(
  request: EvaluationRequest,
  history: HistoricalPayment[] = [],
  thresholdCentavos?: number
): RuleOutcome {
  if (thresholdCentavos === undefined || thresholdCentavos <= 0) {
    return {
      ruleId: 'new_payee_friction',
      passed: true,
      verdictContribution: 'APPROVED',
      observed: { newPayeeFrictionEnabled: false },
      detail: 'NEW_PAYEE_FRICTION_DISABLED'
    };
  }

  const reqNorm = normalizeValue(request.counterparty.kind, request.counterparty.value);

  const hasPaidBefore = history.some((p) => {
    if (p.status !== 'CONFIRMED') return false;
    const pNorm = normalizeValue(p.counterparty.kind, p.counterparty.value);
    return pNorm === reqNorm;
  });

  if (hasPaidBefore) {
    return {
      ruleId: 'new_payee_friction',
      passed: true,
      verdictContribution: 'APPROVED',
      observed: {
        counterparty: reqNorm,
        hasPriorConfirmedPayment: true
      },
      detail: 'KNOWN_PAYEE'
    };
  }

  // New payee: check threshold
  const isAboveThreshold = request.amount >= thresholdCentavos;

  return {
    ruleId: 'new_payee_friction',
    passed: !isAboveThreshold,
    verdictContribution: isAboveThreshold ? 'FLAGGED' : 'APPROVED',
    observed: {
      counterparty: reqNorm,
      hasPriorConfirmedPayment: false,
      requestedAmount: request.amount,
      thresholdCentavos
    },
    detail: isAboveThreshold ? 'NEW_PAYEE_ABOVE_THRESHOLD' : 'NEW_PAYEE_UNDER_THRESHOLD'
  };
}
