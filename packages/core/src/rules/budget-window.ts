import type { EvaluationRequest, MandateScope, HistoricalPayment, RuleOutcome } from '../types.js';

export function evaluateBudgetWindow(
  request: EvaluationRequest,
  scope: MandateScope,
  history: HistoricalPayment[] = []
): RuleOutcome {
  if (!scope.budgets || scope.budgets.length === 0) {
    return {
      ruleId: 'budget_window',
      passed: true,
      verdictContribution: 'APPROVED',
      observed: { budgetsConfigured: 0 },
      detail: 'NO_BUDGETS_CONFIGURED'
    };
  }

  const reqTime = new Date(request.requestedAt).getTime();

  for (const budget of scope.budgets) {
    const windowStart = reqTime - budget.windowSeconds * 1000;

    const spentInWindow = history
      .filter((p) => {
        const pTime = new Date(p.timestamp).getTime();
        return pTime >= windowStart && pTime <= reqTime && (p.status === 'CONFIRMED' || p.status === 'RESERVED');
      })
      .reduce((sum, p) => sum + p.amount, 0);

    const budgetRemaining = Math.max(0, budget.amount - spentInWindow);
    const passed = spentInWindow + request.amount <= budget.amount;

    if (!passed) {
      return {
        ruleId: 'budget_window',
        passed: false,
        verdictContribution: 'BLOCKED',
        observed: {
          windowSeconds: budget.windowSeconds,
          budgetAmount: budget.amount,
          spentInWindow,
          budgetRemaining,
          requestedAmount: request.amount
        },
        detail: 'BUDGET_EXCEEDED'
      };
    }
  }

  // If all budgets pass, report observed metrics of the first/most constrained budget
  const firstBudget = scope.budgets[0]!;
  const windowStart = reqTime - firstBudget.windowSeconds * 1000;
  const spentInWindow = history
    .filter((p) => {
      const pTime = new Date(p.timestamp).getTime();
      return pTime >= windowStart && pTime <= reqTime && (p.status === 'CONFIRMED' || p.status === 'RESERVED');
    })
    .reduce((sum, p) => sum + p.amount, 0);

  return {
    ruleId: 'budget_window',
    passed: true,
    verdictContribution: 'APPROVED',
    observed: {
      budgetAmount: firstBudget.amount,
      spentInWindow,
      budgetRemaining: firstBudget.amount - spentInWindow,
      requestedAmount: request.amount
    },
    detail: 'BUDGET_OK'
  };
}
