import { z } from 'zod';

/**
 * What the HTTP API accepts and answers. Responses are parsed with these schemas, so that a field
 * not named here (a key or token of a share, say) can never leave the server.
 */

const entryState = z.enum(['YES', 'NO', 'SKIP', 'UNKNOWN', 'VALUE']);
const habitKind = z.enum(['YES_NO', 'MEASURABLE', 'DURATION', 'TIME_OF_DAY', 'RECORD_ONLY']);

export const accountResponse = z.object({
  accountId: z.string().describe('Stable per connect code; not a secret, not reversible'),
});

/** What the server stores about a share; all a `habits-share:manage` token gets. */
const storedShare = z.object({
  shareId: z.string(),
  label: z.string(),
  sharedBy: z.string().optional(),
  serverHost: z.string().optional(),
  addedAt: z.string().optional(),
});

/** With `habits-share:read`, plus what is read from the habits-server during the request. */
const listedHabit = storedShare.extend({
  status: z
    .enum(['active', 'inactive', 'ended', 'error', 'revoked', 'stale-key'])
    .optional()
    .describe('revoked: no longer shared with you; stale-key: has to be shared again'),
  writable: z.boolean().optional().describe('The friend allows recording entries'),
  name: z.string().optional(),
  kind: habitKind.optional(),
  unit: z.string().optional(),
  currentStatus: z.union([entryState, z.literal('NONE')]).optional(),
  lastCheckInDate: z.string().optional(),
  currentStreakDays: z.number().optional(),
  completionRateLast30Days: z.number().optional(),
  target: z.number().optional(),
  targetType: z.string().optional(),
  targetUpper: z.number().optional(),
  todayState: z
    .union([entryState, z.literal('NONE')])
    .optional()
    .describe('The entry of `today`; only in the list'),
  todayValue: z.number().optional(),
  joint: z.boolean().optional().describe('A joint habit: done only when every member did it'),
  jointlyDoneToday: z
    .boolean()
    .optional()
    .describe(
      'Joint habits: whether every member did it, for the day, week, month or year containing `today`. Absent: no result, which does not mean missed',
    ),
  missingMembers: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe(
      'Joint habits: how many members have not (yet) done it; absent together with jointlyDoneToday',
    ),
});

export const habitListResponse = z.object({ habits: z.array(listedHabit) });

const today = z.iso
  .date()
  .optional()
  .describe("The caller's current day for streak and rate, YYYY-MM-DD (default: UTC date)");

export const habitsQuery = z.object({ today });

export const entriesQuery = z.object({
  today,
  from: z.string().max(10).optional().describe('First day, YYYY-MM-DD (inclusive)'),
  to: z.string().max(10).optional().describe('Last day, YYYY-MM-DD (inclusive)'),
});

export const entriesResponse = z.object({
  habit: listedHabit.extend({
    revision: z.number(),
    type: z.union([z.string(), z.number()]).optional(),
    frequencyNumerator: z.number().optional(),
    frequencyDenominator: z.number().optional(),
  }),
  entries: z.array(z.object({ date: z.string(), state: entryState, value: z.number().optional() })),
  pendingDates: z
    .array(z.string())
    .optional()
    .describe("Days with a sent entry the owner's phone has not answered yet"),
});

export const entryBody = z.strictObject({
  date: z.iso.date().describe("Day of the entry in the owner's calendar, YYYY-MM-DD"),
  done: z.boolean().optional().describe('Yes/no habits: done or not'),
  amount: z.number().min(0).max(1_000_000).optional().describe('Value in the habit unit'),
  durationMinutes: z.number().min(0).max(1_000_000).optional().describe('Duration'),
  timeOfDay: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .optional()
    .describe('HH:MM. The value of a time-of-day habit, else when the habit was done'),
  mode: z
    .enum(['set', 'add'])
    .default('set')
    .describe('"set" replaces the day, "add" adds the amount to it'),
  requestId: z
    .uuidv4()
    .toLowerCase()
    .optional()
    .describe('Only to retry: the requestId of the earlier answer'),
});

const writeStatus = z.enum([
  'pending',
  'applied',
  'rejected',
  'conflict',
  'superseded',
  'expired',
  'undone',
]);

export const submitResponse = z.object({
  requestId: z.string(),
  status: writeStatus.describe("pending: not recorded yet, the owner's phone decides"),
  reason: z.string().optional(),
});

export const writesResponse = z.object({
  writes: z.array(
    z.object({
      requestId: z.string(),
      status: writeStatus,
      waiting: z.boolean().describe('Pending and not expired: it may still be applied'),
      unverifiedAnswer: z.boolean(),
      reason: z.string().optional(),
      appliedValue: z.number().optional(),
      sentAt: z.string().optional(),
      answeredAt: z.string().optional(),
      request: z
        .object({
          date: z.string(),
          op: z.enum(['set', 'add']),
          state: z.enum(['YES', 'NO', 'UNKNOWN', 'VALUE']),
          value: z.number().optional(),
          timeOfDay: z.number().optional().describe('Minutes since midnight'),
        })
        .optional(),
    }),
  ),
});

export const removeResponse = z.object({
  removed: storedShare.pick({ shareId: true, label: true }).partial({ label: true }),
});

export const deleteAllBody = z.strictObject({
  confirm: z.literal(true).describe('Must be true: the deletion cannot be undone'),
});

export const deleteAllResponse = z.object({
  deleted: z.literal(true),
  notes: z.array(z.string()).describe('What happened on the habits-servers, in plain words'),
});
