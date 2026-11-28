import type { EvaluationRequest, MandateScope, HistoricalPayment, RuleOutcome } from '../types.js';

export function evaluateVelocity(
  request: EvaluationRequest,
  scope: MandateScope,
  history: HistoricalPayment[] = []
): RuleOutcome {
  if (!scope.velocity || scope.velocity.length === 0) {
    return {
      ruleId: 'velocity',
      passed: true,
      verdictContribution: 'APPROVED',
      observed: { velocityRulesConfigured: 0 },
      detail: 'NO_VELOCITY_LIMITS_CONFIGURED'
    };
  }

  const reqTime = new Date(request.requestedAt).getTime();

  for (const limit of scope.velocity) {
    const windowStart = reqTime - limit.windowSeconds * 1000;

    const callsInWindow = history.filter((p) => {
      const pTime = new Date(p.timestamp).getTime();
      return pTime >= windowStart && pTime <= reqTime;
    }).length;

    // Current call would be callsInWindow + 1. If callsInWindow >= maxCalls, limit exceeded.
    if (callsInWindow >= limit.maxCalls) {
      return {
        ruleId: 'velocity',
        passed: false,
        verdictContribution: 'BLOCKED',
        observed: {
          windowSeconds: limit.windowSeconds,
          maxCalls: limit.maxCalls,
          callsInWindow,
          requestedAt: request.requestedAt
        },
        detail: 'VELOCITY_EXCEEDED'
      };
    }
  }

  const firstLimit = scope.velocity[0]!;
  const windowStart = reqTime - firstLimit.windowSeconds * 1000;
  const callsInWindow = history.filter((p) => {
    const pTime = new Date(p.timestamp).getTime();
    return pTime >= windowStart && pTime <= reqTime;
  }).length;

  return {
    ruleId: 'velocity',
    passed: true,
    verdictContribution: 'APPROVED',
    observed: {
      maxCalls: firstLimit.maxCalls,
      callsInWindow,
      windowSeconds: firstLimit.windowSeconds
    },
    detail: 'VELOCITY_OK'
  };
}
