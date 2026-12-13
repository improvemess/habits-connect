import { randomUUID } from 'node:crypto';
import {
  OwnerKeyChangedError,
  UnsupportedServerError,
  WriteContentInvalidError,
  WriteSubmitError,
  type HabitKind,
  type ShareConfig,
  type SubmittedWrite,
  type WriteOperation,
  type WriteState,
  type WriteSubmitFailureReason,
} from '@improvemess/lib-habits-share';
import { IdentityGoneError, NoIdentityError } from '../identity/identity-service.js';
import type { VaultBlob } from '../shares/share-management.js';
import type { VaultDocument } from '../vault/vault-document.js';
import type { HabitDetails } from './overview.js';
import { pinnedShare, rememberUndone, writeTarget, type WriteDeps } from './writes.js';

/** The longest window an owner can open; how many of these days count is only known there. */
const MAX_DAYS_BACK = 7;
const DAY_MS = 86_400_000;

interface EntryInput {
  done?: boolean | undefined;
  amount?: number | undefined;
  durationMinutes?: number | undefined;
  timeOfDay?: string | undefined;
  mode: WriteOperation;
}

interface EntryContent {
  op: WriteOperation;
  state: WriteState;
  value?: number | undefined;
  timeOfDay?: number | undefined;
}

/** Which of `done`, `amount`, `durationMinutes` and `timeOfDay` a habit of a kind takes. */
const EXPECTED: Record<HabitKind, string> = {
  YES_NO: 'This is a yes/no habit: pass done (and optionally timeOfDay if done is true).',
  MEASURABLE: 'This habit records a number: pass amount (and optionally timeOfDay).',
  RECORD_ONLY: 'This habit records a number: pass amount (and optionally timeOfDay).',
  DURATION: 'This habit records a duration: pass durationMinutes (and optionally timeOfDay).',
  TIME_OF_DAY: 'This habit records a time of day: pass only timeOfDay.',
};

function minutesOfDay(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

/** The write for a habit of this kind, or the reason why the input does not fit it. */
function entryContent(kind: HabitKind, input: EntryInput): EntryContent | string {
  const { done, amount, durationMinutes, mode: op } = input;
  const timeOfDay = input.timeOfDay === undefined ? undefined : minutesOfDay(input.timeOfDay);
  if (op === 'add' && kind !== 'MEASURABLE' && kind !== 'RECORD_ONLY') {
    return 'mode "add" only works for habits that record a number. Use mode "set".';
  }
  const given = [done, amount, durationMinutes].filter((v) => v !== undefined).length;
  switch (kind) {
    case 'YES_NO':
      return done === undefined || given !== 1 || (!done && timeOfDay !== undefined)
        ? EXPECTED[kind]
        : { op, state: done ? 'YES' : 'NO', timeOfDay };
    case 'MEASURABLE':
    case 'RECORD_ONLY':
      if (amount === undefined || given !== 1) {
        return EXPECTED[kind];
      }
      return op === 'add' && amount === 0
        ? 'Pass an amount greater than 0 to add.'
        : { op, state: 'VALUE', value: amount, timeOfDay };
    case 'DURATION':
      return durationMinutes === undefined || given !== 1
        ? EXPECTED[kind]
        : { op, state: 'VALUE', value: durationMinutes, timeOfDay };
    case 'TIME_OF_DAY':
      return timeOfDay === undefined || given !== 0
        ? EXPECTED[kind]
        : { op, state: 'VALUE', value: timeOfDay };
  }
}

/**
 * The owner's time zone is unknown, so one day of slack on both sides of the window. Returns the
 * reason if no owner could accept the date.
 */
function dateProblem(date: string, historyStart: string, now: number): string | undefined {
  const day = (offset: number): string =>
    new Date(now + offset * DAY_MS).toISOString().slice(0, 10);
  if (date > day(1)) {
    return `${date} is in the future. Entries can only be recorded for today or past days.`;
  }
  if (date < day(-MAX_DAYS_BACK)) {
    return (
      `${date} is too long ago. Entries can be recorded for today and yesterday, or up to ` +
      `${MAX_DAYS_BACK} days back if the owner allows it.`
    );
  }
  return date < historyStart ? `The habit only starts on ${historyStart}.` : undefined;
}

/** The failures of talking to the habits-server that submit and status share. */
export type AccessFailure = 'server-unsupported' | 'owner-key-changed' | 'identity-gone';

export function accessFailure(error: unknown): AccessFailure | undefined {
  if (error instanceof UnsupportedServerError) {
    return 'server-unsupported';
  }
  if (error instanceof OwnerKeyChangedError) {
    return 'owner-key-changed';
  }
  return error instanceof NoIdentityError || error instanceof IdentityGoneError
    ? 'identity-gone'
    : undefined;
}

export type SubmitOutcome =
  /** Sent, or sent earlier: `write.status` says what became of it. */
  | { kind: 'sent'; write: SubmittedWrite }
  /** The `requestId` belongs to an entry with other values; nothing was sent. */
  | { kind: 'request-id-mismatch'; requestId: string }
  | { kind: 'server-unsupported' }
  | { kind: 'not-allowed' }
  | { kind: 'kind-unsupported' }
  | { kind: 'share-again' }
  | { kind: 'invalid-input'; message: string }
  | { kind: 'date-out-of-range'; message: string }
  | { kind: 'refused'; reason: WriteSubmitFailureReason }
  | { kind: 'content-invalid' }
  | { kind: 'access'; failure: AccessFailure }
  /** It may or may not have arrived: retry with the same `requestId`. */
  | { kind: 'unknown'; requestId: string };

export type SubmitInput = EntryInput & { date: string; requestId?: string | undefined };

function failed(error: unknown, requestId: string): SubmitOutcome {
  if (error instanceof WriteSubmitError) {
    return { kind: 'refused', reason: error.reason };
  }
  if (error instanceof WriteContentInvalidError) {
    return { kind: 'content-invalid' };
  }
  const failure = accessFailure(error);
  return failure === undefined ? { kind: 'unknown', requestId } : { kind: 'access', failure };
}

function sameContent(write: SubmittedWrite, date: string, content: EntryContent): boolean {
  const sent = write.request;
  return (
    sent === undefined ||
    (sent.date === date &&
      sent.op === content.op &&
      sent.state === content.state &&
      sent.value === content.value &&
      sent.timeOfDay === content.timeOfDay)
  );
}

/** Asks the owner's phone to record one day of the habit `details` of `share`. */
export async function submitEntry(
  deps: WriteDeps,
  blob: VaultBlob,
  doc: VaultDocument,
  share: ShareConfig,
  details: HabitDetails,
  input: SubmitInput,
): Promise<SubmitOutcome> {
  const { metadata, permissions } = details;
  if (permissions === undefined) {
    return { kind: 'server-unsupported' };
  }
  if (!permissions.includes('write')) {
    return { kind: 'not-allowed' };
  }
  if (metadata?.kind === undefined) {
    return { kind: 'kind-unsupported' };
  }
  const content = entryContent(metadata.kind, input);
  if (typeof content === 'string') {
    return { kind: 'invalid-input', message: content };
  }
  const problem = dateProblem(input.date, metadata.historyStart, Date.now());
  if (problem !== undefined) {
    return { kind: 'date-out-of-range', message: problem };
  }
  const pinned = pinnedShare(doc, share);
  if (pinned?.entry.revision === undefined) {
    return { kind: 'share-again' };
  }
  const { entry, friend } = pinned;
  const keyRevision = pinned.entry.revision;
  const requestId = input.requestId ?? randomUUID();
  try {
    const target = await writeTarget(deps.identities, blob, share, friend);
    const write = await deps.writes.submitOrFail({
      ...target,
      keyRevision,
      kind: metadata.kind,
      requestId,
      date: input.date,
      ...content,
    });
    // A retry may show an older answer of a request the owner undid since.
    const current: SubmittedWrite = new Set(entry.undoneRequestIds).has(write.requestId)
      ? { ...write, status: 'undone', reason: undefined }
      : write;
    await rememberUndone(deps, blob, entry, [current]);
    return sameContent(current, input.date, content)
      ? { kind: 'sent', write: current }
      : { kind: 'request-id-mismatch', requestId: current.requestId };
  } catch (error) {
    return failed(error, requestId);
  }
}
