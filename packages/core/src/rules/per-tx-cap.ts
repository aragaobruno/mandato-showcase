import type { EvaluationRequest, MandateScope, RuleOutcome } from '../types.js';

export function evaluatePerTxCap(
  request: EvaluationRequest,
  scope: MandateScope
): RuleOutcome {
  const passed = request.amount <= scope.maxPerTransaction;

  return {
    ruleId: 'per_tx_cap',
    passed,
    verdictContribution: passed ? 'APPROVED' : 'BLOCKED',
    observed: {
      requestedAmount: request.amount,
      maxPerTransaction: scope.maxPerTransaction
    },
    detail: passed ? 'PASS_WITHIN_CAP' : 'EXCEEDS_PER_TX_CAP'
  };
}
