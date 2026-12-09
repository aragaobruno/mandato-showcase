import { z } from 'zod';

export const VerdictSchema = z.enum(['APPROVED', 'BLOCKED', 'FLAGGED']);

export const MandateStatusSchema = z.enum(['ACTIVE', 'REVOKED', 'EXPIRED', 'SUSPENDED']);

export const CounterpartyKindSchema = z.enum(['pix_key', 'cnpj', 'cpf', 'domain']);

export const IntegerCentavosSchema = z.number().int({ message: 'Amount must be an integer (centavos)' }).min(0, { message: 'Amount cannot be negative' });

export const PositiveIntegerCentavosSchema = z.number().int({ message: 'Amount must be an integer (centavos)' }).positive({ message: 'Amount must be greater than 0' });

export const UtcTimestampSchema = z.string().refine(
  (val) => {
    // Must end with Z or +00:00 and be a valid ISO string
    if (!val.endsWith('Z') && !val.endsWith('+00:00')) {
      return false;
    }
    const d = new Date(val);
    return !isNaN(d.getTime());
  },
  { message: 'Timestamp must be a valid ISO-8601 UTC string (e.g. 2026-08-17T14:02:11.483Z)' }
);

export const CounterpartySchema = z.object({
  kind: CounterpartyKindSchema,
  value: z.string().min(1, { message: 'Counterparty value cannot be empty' })
}).strict();

export const BudgetSchema = z.object({
  amount: IntegerCentavosSchema,
  windowSeconds: z.number().int().positive({ message: 'Window seconds must be a positive integer' })
}).strict();

export const VelocityLimitSchema = z.object({
  maxCalls: z.number().int().positive({ message: 'Max calls must be a positive integer' }),
  windowSeconds: z.number().int().positive({ message: 'Window seconds must be a positive integer' })
}).strict();

export const TimeWindowSchema = z.object({
  daysOfWeek: z.array(z.number().int().min(0).max(6)).optional(),
  startHour: z.number().int().min(0).max(23),
  startMinute: z.number().int().min(0).max(59),
  endHour: z.number().int().min(0).max(23),
  endMinute: z.number().int().min(0).max(59),
  timezone: z.string().min(1, { message: 'Timezone is required' })
}).strict();

export const MandateScopeSchema = z.object({
  currency: z.literal('BRL'),
  maxPerTransaction: IntegerCentavosSchema,
  budgets: z.array(BudgetSchema),
  allowedActions: z.array(z.string().min(1)),
  counterpartyAllowlist: z.array(CounterpartySchema),
  velocity: z.array(VelocityLimitSchema),
  timeWindows: z.array(TimeWindowSchema).optional(),
  flagThreshold: IntegerCentavosSchema.optional()
}).strict();

export const MandateSchema = z.object({
  id: z.string().min(1),
  principalId: z.string().min(1),
  agentId: z.string().min(1),
  agentPublicKey: z.string().min(1),
  status: MandateStatusSchema,
  scope: MandateScopeSchema,
  createdAt: UtcTimestampSchema,
  expiresAt: UtcTimestampSchema,
  revokedAt: UtcTimestampSchema.optional(),
  engineVersion: z.string().min(1),
  signature: z.string().min(1)
}).strict();

export const EvaluationRequestSchema = z.object({
  idempotencyKey: z.string().min(1, { message: 'idempotencyKey is required' }),
  mandateId: z.string().min(1, { message: 'mandateId is required' }),
  action: z.string().min(1, { message: 'action is required' }),
  amount: PositiveIntegerCentavosSchema,
  currency: z.literal('BRL'),
  counterparty: CounterpartySchema,
  metadata: z.record(z.string()).optional(),
  requestedAt: UtcTimestampSchema
}).strict();

export const HistoricalPaymentSchema = z.object({
  id: z.string().optional(),
  timestamp: UtcTimestampSchema,
  amount: IntegerCentavosSchema,
  counterparty: CounterpartySchema,
  action: z.string().min(1),
  status: z.enum(['CONFIRMED', 'RESERVED'])
}).strict();

export const EvaluationContextSchema = z.object({
  history: z.array(HistoricalPaymentSchema).optional(),
  laudoId: z.string().optional(),
  authorizationToken: z.string().optional(),
  newPayeeThresholdCentavos: IntegerCentavosSchema.optional(),
  now: UtcTimestampSchema.optional(),
  maxClockSkewMs: z.number().int().nonnegative().optional()
}).strict();
