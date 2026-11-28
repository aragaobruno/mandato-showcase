import type { EvaluationRequest, MandateScope, RuleOutcome, Counterparty } from '../types.js';
import { normalizePixKey, normalizeCpf, normalizeCnpj } from '../normalization.js';

function normalizeCounterpartyValue(cp: Counterparty): string {
  try {
    switch (cp.kind) {
      case 'pix_key':
        return normalizePixKey(cp.value).normalized;
      case 'cpf':
        return normalizeCpf(cp.value);
      case 'cnpj':
        return normalizeCnpj(cp.value);
      case 'domain':
        return cp.value.trim().toLowerCase();
    }
  } catch {
    return cp.value.trim().toLowerCase();
  }
}

export function evaluateCounterpartyAllowlist(
  request: EvaluationRequest,
  scope: MandateScope
): RuleOutcome {
  if (!scope.counterpartyAllowlist || scope.counterpartyAllowlist.length === 0) {
    return {
      ruleId: 'counterparty_allowlist',
      passed: false,
      verdictContribution: 'BLOCKED',
      observed: {
        allowlistLength: 0,
        requestedCounterparty: request.counterparty
      },
      detail: 'ALLOWLIST_EMPTY_FAIL_CLOSED'
    };
  }

  const reqNormalized = normalizeCounterpartyValue(request.counterparty);

  const matched = scope.counterpartyAllowlist.some((allowed) => {
    // Kind must match (or pix_key can match cpf/cnpj if keys are identical)
    const allowedNormalized = normalizeCounterpartyValue(allowed);
    if (allowed.kind === request.counterparty.kind) {
      return allowedNormalized === reqNormalized;
    }
    // Cross-check: if request is pix_key containing a CPF and allowlist has cpf kind (or vice-versa)
    return allowedNormalized === reqNormalized;
  });

  return {
    ruleId: 'counterparty_allowlist',
    passed: matched,
    verdictContribution: matched ? 'APPROVED' : 'BLOCKED',
    observed: {
      requestedKind: request.counterparty.kind,
      requestedValueNormalized: reqNormalized,
      matched
    },
    detail: matched ? 'COUNTERPARTY_ALLOWED' : 'COUNTERPARTY_NOT_ALLOWED'
  };
}
