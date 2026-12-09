export const ENGINE_VERSION = '1.0.0';

export type Verdict = 'APPROVED' | 'BLOCKED' | 'FLAGGED';

export type MandateStatus = 'ACTIVE' | 'REVOKED' | 'EXPIRED' | 'SUSPENDED';

export type PaymentAction = 'pix_transfer' | 'pix_qr' | 'purchase' | (string & {});

export type CounterpartyKind = 'pix_key' | 'cnpj' | 'cpf' | 'domain';

export type PixKeyType = 'cpf' | 'cnpj' | 'email' | 'phone' | 'evp';

export interface Counterparty {
  kind: CounterpartyKind;
  value: string; // normalized
}

export interface Budget {
  amount: number; // centavos (integer)
  windowSeconds: number; // e.g. 86400 = daily
}

export interface VelocityLimit {
  maxCalls: number;
  windowSeconds: number;
}

export interface TimeWindow {
  daysOfWeek?: number[]; // 0 = Sunday, 1 = Monday, ... 6 = Saturday
  startHour: number; // 0-23
  startMinute: number; // 0-59
  endHour: number; // 0-23
  endMinute: number; // 0-59
  timezone: string; // IANA timezone e.g. "America/Sao_Paulo"
}

export interface MandateScope {
  currency: 'BRL';
  maxPerTransaction: number; // centavos (integer)
  budgets: Budget[]; // rolling windows
  allowedActions: PaymentAction[];
  counterpartyAllowlist: Counterparty[]; // empty list => deny all (fail-closed)
  velocity: VelocityLimit[];
  timeWindows?: TimeWindow[]; // outside window => FLAGGED
  flagThreshold?: number; // >= threshold => FLAGGED (HITL), centavos
}

export interface Mandate {
  id: string; // ULID
  principalId: string; // human/org that authorizes
  agentId: string; // agent bound to this mandate
  agentPublicKey: string; // Ed25519, hex
  status: MandateStatus;
  scope: MandateScope;
  createdAt: string; // ISO-8601 UTC
  expiresAt: string; // ISO-8601 UTC
  revokedAt?: string; // ISO-8601 UTC
  engineVersion: string; // semver of rule engine at issuance
  signature: string; // Ed25519 over canonical JSON of the mandate
}

export interface EvaluationRequest {
  idempotencyKey: string; // client-generated, REQUIRED
  mandateId: string;
  action: PaymentAction;
  amount: number; // centavos (integer)
  currency: 'BRL';
  counterparty: Counterparty;
  metadata?: Record<string, string>; // free-form, stored, never evaluated
  requestedAt: string; // ISO-8601 UTC
}

export interface RuleOutcome {
  ruleId: string; // "per_tx_cap" | "budget_daily" | "counterparty" | ...
  passed: boolean;
  verdictContribution?: Verdict; // BLOCKED, FLAGGED, or APPROVED
  observed: Record<string, unknown>; // OBSERVED facts used
  detail: string; // machine-readable reason code, not prose
}

export interface EvaluationResult {
  verdict: Verdict;
  authorizationToken?: string; // present iff APPROVED; single-use; TTL 300s
  reasons: RuleOutcome[]; // EVERY rule evaluated, pass or fail
  laudoId: string;
  engineVersion: string;
}

export interface HistoricalPayment {
  id?: string;
  timestamp: string; // ISO-8601 UTC
  amount: number; // centavos
  counterparty: Counterparty;
  action: PaymentAction;
  status: 'CONFIRMED' | 'RESERVED';
}

export interface EvaluationContext {
  history?: HistoricalPayment[];
  laudoId?: string;
  authorizationToken?: string;
  newPayeeThresholdCentavos?: number;
  /**
   * Authoritative evaluation time (ISO-8601 UTC), supplied by the trusted host (server clock).
   * When present, every time-based rule (validity, budget, velocity, time window) uses it and
   * the client-supplied `requestedAt` is treated as a claim only. When absent, the engine falls
   * back to `requestedAt` (pure/offline mode, used by deterministic tests and the showcase).
   */
  now?: string;
  /**
   * Maximum tolerated difference, in milliseconds, between the claimed `requestedAt` and `now`.
   * Only applied when `now` is present. Exceeding it BLOCKS the request (rule `request_clock_skew`).
   */
  maxClockSkewMs?: number;
}
