import type { EvaluationRequest, MandateScope, RuleOutcome } from '../types.js';

export function evaluateAllowedActions(
  request: EvaluationRequest,
  scope: MandateScope
): RuleOutcome {
  const passed = scope.allowedActions.includes(request.action);

  return {
    ruleId: 'allowed_actions',
    passed,
    verdictContribution: passed ? 'APPROVED' : 'BLOCKED',
    observed: {
      requestedAction: request.action,
      allowedActions: scope.allowedActions
    },
    detail: passed ? 'ACTION_ALLOWED' : 'ACTION_NOT_ALLOWED'
  };
}
