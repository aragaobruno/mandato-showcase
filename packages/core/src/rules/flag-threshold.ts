import type { EvaluationRequest, MandateScope, RuleOutcome } from '../types.js';

export function evaluateFlagThreshold(
  request: EvaluationRequest,
  scope: MandateScope
): RuleOutcome {
  if (scope.flagThreshold === undefined) {
    return {
      ruleId: 'flag_threshold',
      passed: true,
      verdictContribution: 'APPROVED',
      observed: { flagThresholdConfigured: false },
      detail: 'NO_FLAG_THRESHOLD_CONFIGURED'
    };
  }

  const triggered = request.amount >= scope.flagThreshold;

  return {
    ruleId: 'flag_threshold',
    passed: !triggered,
    verdictContribution: triggered ? 'FLAGGED' : 'APPROVED',
    observed: {
      requestedAmount: request.amount,
      flagThreshold: scope.flagThreshold,
      triggered
    },
    detail: triggered ? 'ABOVE_FLAG_THRESHOLD' : 'BELOW_FLAG_THRESHOLD'
  };
}
