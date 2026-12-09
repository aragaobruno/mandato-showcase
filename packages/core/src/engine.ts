import { ENGINE_VERSION } from './types.js';
import type {
  Mandate,
  EvaluationRequest,
  EvaluationResult,
  EvaluationContext,
  RuleOutcome,
  Verdict
} from './types.js';
import { MandateSchema, EvaluationRequestSchema } from './schemas.js';
import { evaluateAllowedActions } from './rules/allowed-actions.js';
import { evaluatePerTxCap } from './rules/per-tx-cap.js';
import { evaluateBudgetWindow } from './rules/budget-window.js';
import { evaluateCounterpartyAllowlist } from './rules/counterparty-allowlist.js';
import { evaluateVelocity } from './rules/velocity.js';
import { evaluateTimeWindow } from './rules/time-window.js';
import { evaluateFlagThreshold } from './rules/flag-threshold.js';
import { evaluateNewPayeeFriction } from './rules/new-payee-friction.js';
import { evaluatePixFormat } from './rules/pix-format.js';

export function evaluateMandate(
  mandate: Mandate,
  request: EvaluationRequest,
  context: EvaluationContext = {}
): EvaluationResult {
  const laudoId = context.laudoId ?? `laudo-${request.idempotencyKey || 'eval'}`;

  // 1. Strict boundary schema validation (Fail-Closed)
  const reqValidation = EvaluationRequestSchema.safeParse(request);
  if (!reqValidation.success) {
    return {
      verdict: 'BLOCKED',
      reasons: [
        {
          ruleId: 'input_invalid',
          passed: false,
          verdictContribution: 'BLOCKED',
          observed: { errors: reqValidation.error.format() },
          detail: 'INVALID_EVALUATION_REQUEST'
        }
      ],
      laudoId,
      engineVersion: ENGINE_VERSION
    };
  }

  const mandateValidation = MandateSchema.safeParse(mandate);
  if (!mandateValidation.success) {
    return {
      verdict: 'BLOCKED',
      reasons: [
        {
          ruleId: 'input_invalid',
          passed: false,
          verdictContribution: 'BLOCKED',
          observed: { errors: mandateValidation.error.format() },
          detail: 'INVALID_MANDATE_SCHEMA'
        }
      ],
      laudoId,
      engineVersion: ENGINE_VERSION
    };
  }

  const claimedReq = reqValidation.data as EvaluationRequest;
  const validMandate = mandateValidation.data as Mandate;
  const reasons: RuleOutcome[] = [];

  // 1b. Authoritative clock. When the host supplies `now`, every time-based rule runs on it and the
  // client's `requestedAt` is only a claim. Without `now` (offline/pure mode) `requestedAt` is used.
  const hasAuthoritativeClock = typeof context.now === 'string' && !isNaN(new Date(context.now).getTime());
  const evaluationTime = hasAuthoritativeClock ? (context.now as string) : claimedReq.requestedAt;
  const validReq: EvaluationRequest = { ...claimedReq, requestedAt: evaluationTime };

  if (hasAuthoritativeClock && context.maxClockSkewMs !== undefined) {
    const skewMs = Math.abs(new Date(claimedReq.requestedAt).getTime() - new Date(evaluationTime).getTime());
    const withinSkew = skewMs <= context.maxClockSkewMs;
    reasons.push({
      ruleId: 'request_clock_skew',
      passed: withinSkew,
      verdictContribution: withinSkew ? 'APPROVED' : 'BLOCKED',
      observed: {
        claimedRequestedAt: claimedReq.requestedAt,
        serverTime: evaluationTime,
        skewMs,
        maxClockSkewMs: context.maxClockSkewMs
      },
      detail: withinSkew ? 'CLOCK_WITHIN_TOLERANCE' : 'CLOCK_SKEW_EXCEEDED'
    });
  }

  // 2. Mandate Status check
  const isStatusActive = validMandate.status === 'ACTIVE';
  reasons.push({
    ruleId: 'mandate_status',
    passed: isStatusActive,
    verdictContribution: isStatusActive ? 'APPROVED' : 'BLOCKED',
    observed: { status: validMandate.status },
    detail: isStatusActive ? 'MANDATE_ACTIVE' : `MANDATE_${validMandate.status}`
  });

  // 3. Mandate Validity Period check
  const reqTime = new Date(validReq.requestedAt).getTime();
  const createdTime = new Date(validMandate.createdAt).getTime();
  const expiresTime = new Date(validMandate.expiresAt).getTime();
  const isRevoked = validMandate.revokedAt ? reqTime >= new Date(validMandate.revokedAt).getTime() : false;

  const isWithinPeriod = reqTime >= createdTime && reqTime <= expiresTime && !isRevoked;
  reasons.push({
    ruleId: 'mandate_validity_period',
    passed: isWithinPeriod,
    verdictContribution: isWithinPeriod ? 'APPROVED' : 'BLOCKED',
    observed: {
      requestedAt: claimedReq.requestedAt,
      evaluatedAt: validReq.requestedAt,
      clockSource: hasAuthoritativeClock ? 'server' : 'request',
      createdAt: validMandate.createdAt,
      expiresAt: validMandate.expiresAt,
      revokedAt: validMandate.revokedAt
    },
    detail: isWithinPeriod ? 'WITHIN_VALIDITY_PERIOD' : 'OUTSIDE_VALIDITY_PERIOD'
  });

  // 4. Rule Pack Evaluation (No Short-Circuit: evaluate all rules)
  reasons.push(evaluateAllowedActions(validReq, validMandate.scope));
  reasons.push(evaluatePerTxCap(validReq, validMandate.scope));
  reasons.push(evaluateBudgetWindow(validReq, validMandate.scope, context.history));
  reasons.push(evaluateCounterpartyAllowlist(validReq, validMandate.scope));
  reasons.push(evaluateVelocity(validReq, validMandate.scope, context.history));
  reasons.push(evaluatePixFormat(validReq));
  reasons.push(evaluateTimeWindow(validReq, validMandate.scope));
  reasons.push(evaluateFlagThreshold(validReq, validMandate.scope));

  // R-PIX-3 New Payee friction (optional threshold from context)
  if (context.newPayeeThresholdCentavos !== undefined) {
    reasons.push(evaluateNewPayeeFriction(validReq, context.history, context.newPayeeThresholdCentavos));
  }

  // 5. Verdict Precedence Resolution (Deterministic Order):
  // BLOCKED > FLAGGED > APPROVED
  let finalVerdict: Verdict = 'APPROVED';

  const hasBlocked = reasons.some((r) => r.verdictContribution === 'BLOCKED' || (!r.passed && r.verdictContribution !== 'FLAGGED'));
  const hasFlagged = reasons.some((r) => r.verdictContribution === 'FLAGGED');

  if (hasBlocked) {
    finalVerdict = 'BLOCKED';
  } else if (hasFlagged) {
    finalVerdict = 'FLAGGED';
  } else {
    finalVerdict = 'APPROVED';
  }

  return {
    verdict: finalVerdict,
    // FASE1: substituir por token CSPRNG single-use, hasheado em repouso (SHA-256), ver MASTER_BRIEF §8.4
    authorizationToken: finalVerdict === 'APPROVED' ? (context.authorizationToken ?? `auth-${validReq.idempotencyKey}`) : undefined,
    reasons,
    laudoId,
    engineVersion: ENGINE_VERSION
  };
}
