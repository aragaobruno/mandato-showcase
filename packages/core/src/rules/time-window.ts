import type { EvaluationRequest, MandateScope, RuleOutcome, TimeWindow } from '../types.js';

function getLocalTimeInTimezone(utcDate: Date, timeZone: string): { dayOfWeek: number; hour: number; minute: number } {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    weekday: 'short',
    hour: 'numeric',
    minute: 'numeric'
  });

  const parts = formatter.formatToParts(utcDate);
  let hour = 0;
  let minute = 0;
  let weekdayStr = '';

  for (const part of parts) {
    if (part.type === 'hour') {
      hour = parseInt(part.value, 10);
      if (hour === 24) hour = 0;
    } else if (part.type === 'minute') {
      minute = parseInt(part.value, 10);
    } else if (part.type === 'weekday') {
      weekdayStr = part.value;
    }
  }

  const daysMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6
  };

  const dayOfWeek = daysMap[weekdayStr] ?? 0;
  return { dayOfWeek, hour, minute };
}

function isInsideWindow(utcDate: Date, window: TimeWindow): boolean {
  try {
    const { dayOfWeek, hour, minute } = getLocalTimeInTimezone(utcDate, window.timezone);

    if (window.daysOfWeek && window.daysOfWeek.length > 0) {
      if (!window.daysOfWeek.includes(dayOfWeek)) {
        return false;
      }
    }

    const currentMinutes = hour * 60 + minute;
    const startMinutes = window.startHour * 60 + window.startMinute;
    const endMinutes = window.endHour * 60 + window.endMinute;

    if (startMinutes <= endMinutes) {
      return currentMinutes >= startMinutes && currentMinutes <= endMinutes;
    } else {
      // Overnight window (e.g. 22:00 to 06:00)
      return currentMinutes >= startMinutes || currentMinutes <= endMinutes;
    }
  } catch {
    return false;
  }
}

export function evaluateTimeWindow(
  request: EvaluationRequest,
  scope: MandateScope
): RuleOutcome {
  if (!scope.timeWindows || scope.timeWindows.length === 0) {
    return {
      ruleId: 'time_window',
      passed: true,
      verdictContribution: 'APPROVED',
      observed: { timeWindowsConfigured: 0 },
      detail: 'NO_TIME_WINDOWS_CONFIGURED'
    };
  }

  const reqDate = new Date(request.requestedAt);
  const matched = scope.timeWindows.some((w) => isInsideWindow(reqDate, w));

  return {
    ruleId: 'time_window',
    passed: matched,
    verdictContribution: matched ? 'APPROVED' : 'FLAGGED',
    observed: {
      requestedAt: request.requestedAt,
      matchedWindow: matched
    },
    detail: matched ? 'INSIDE_TIME_WINDOW' : 'OUTSIDE_TIME_WINDOW'
  };
}
