import {
  DecryptionFailedError,
  InvalidDateRangeError,
  ShareAccessError,
  type EntryDateRange,
  type HabitListItem,
  type HabitOverviewService,
  type ShareConfig,
} from '@improvemess/lib-habits-share';
import type { InboxReport, InboxService } from '../inbox/inbox-service.js';
import { SCOPE_MANAGE, SCOPE_READ } from '../oauth/scopes.js';
import type { VaultBlob } from '../shares/share-management.js';
import { openVault, type VaultLimits } from '../vault/seal.js';
import { emptyVault, type VaultDocument } from '../vault/vault-document.js';
import type { VaultStore } from '../vault/vault-store.js';
import {
  jointFields,
  redactSecrets,
  toShareConfigs,
  type HabitDetails,
  type JointFields,
} from './overview.js';
import { isWaiting, listWrites, type WriteDeps } from './writes.js';

/** Why a shared habit cannot be read, in the cases the user can act on. */
export type ShareProblem = 'revoked' | 'stale-key';

/** What the vault knows about a share besides its credentials. */
type Stored = Map<string, { serverHost: string; addedAt: string }>;

export interface LoadedShares {
  shares: ShareConfig[];
  stored: Stored;
  doc: VaultDocument;
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
}

/** The shares of a vault; counts as use of it. Throws `VaultDecryptError`. */
export async function loadShares(
  vaultStore: VaultStore,
  { blobId, blobKey }: VaultBlob,
  limits?: VaultLimits,
): Promise<LoadedShares> {
  const sealed = await vaultStore.get(blobId);
  if (sealed === undefined) {
    return { shares: [], stored: new Map(), doc: emptyVault() };
  }
  const doc = openVault(sealed, blobKey, blobId, limits);
  await vaultStore.touch(blobId);
  const stored: Stored = new Map(
    doc.shares.map((s) => [s.shareId, { serverHost: hostOf(s.serverBaseUrl), addedAt: s.addedAt }]),
  );
  return { shares: toShareConfigs(doc), stored, doc };
}

/**
 * Applies waiting grants of friends, for a caller that may read or manage shares. Never throws: a
 * failing inbox must not break what the user asked for.
 */
export async function runInbox(
  inbox: InboxService,
  blob: VaultBlob,
  scopes: (scope: string) => boolean,
): Promise<InboxReport | undefined> {
  if (!scopes(SCOPE_READ) && !scopes(SCOPE_MANAGE)) {
    return undefined;
  }
  try {
    return await inbox.process(blob);
  } catch {
    return undefined;
  }
}

function problemOfReason(reason: string | undefined): ShareProblem | undefined {
  switch (reason) {
    case 'access-revoked':
      return 'revoked';
    case 'stale-key':
    case 'reader-expired':
      return 'stale-key';
    case undefined:
    default:
      return undefined;
  }
}

/** The failure of reading one habit that the user can act on, if it is one. */
function problemOfError(err: unknown): ShareProblem | undefined {
  if (err instanceof ShareAccessError) {
    return problemOfReason(err.reason);
  }
  return err instanceof DecryptionFailedError ? 'stale-key' : undefined;
}

export type ListedHabit = Omit<HabitListItem, 'status' | 'error' | 'joint'> &
  Partial<JointFields> & {
    serverHost?: string;
    addedAt?: string;
    status: HabitListItem['status'] | ShareProblem;
    error?: string | undefined;
    /** Set if the user can do something about the failure. */
    problem?: ShareProblem | undefined;
    /** Whether the friend allows recording entries in this habit. */
    writable: boolean;
  };

/** Every shared habit with its status, read from the habits-servers. */
export async function listHabits(
  overview: HabitOverviewService,
  { shares, stored }: LoadedShares,
  today?: string,
): Promise<ListedHabit[]> {
  const habits = await overview.listShares(shares, today);
  return habits.map(({ joint, ...h }) => {
    const problem = problemOfReason(h.errorReason);
    return {
      ...h,
      ...stored.get(h.shareId),
      // of a habit that could not be read it is unknown whether it is done together
      ...(h.error === undefined ? jointFields(joint) : {}),
      problem,
      writable: h.permissions?.includes('write') === true,
      status: problem ?? h.status,
      error: h.error === undefined ? undefined : redactSecrets(h.error, shares),
    };
  });
}

export type HabitRead =
  | { kind: 'ok'; details: HabitDetails }
  | { kind: 'problem'; problem: ShareProblem }
  | { kind: 'invalid-range'; message: string }
  /** `detail` has no secrets in it. */
  | { kind: 'unreachable'; detail: string }
  | { kind: 'unknown' };

/** One habit of `loaded` with its entries in the asked period. */
export async function readHabit(
  overview: HabitOverviewService,
  { shares }: LoadedShares,
  share: ShareConfig,
  range: EntryDateRange,
  today?: string,
): Promise<HabitRead> {
  try {
    const details = await overview.getEntries([share], share.shareId, undefined, range, today);
    return details === undefined ? { kind: 'unknown' } : { kind: 'ok', details };
  } catch (err) {
    if (err instanceof InvalidDateRangeError) {
      return { kind: 'invalid-range', message: err.message };
    }
    const problem = problemOfError(err);
    if (problem !== undefined) {
      return { kind: 'problem', problem };
    }
    const detail = err instanceof Error ? redactSecrets(err.message, shares) : 'Unknown error';
    return { kind: 'unreachable', detail };
  }
}

/** Days of a period with a sent entry the owner's phone has not answered yet, sorted. */
export async function pendingDays(
  deps: WriteDeps,
  blob: VaultBlob,
  doc: VaultDocument,
  share: ShareConfig,
  { from, to }: EntryDateRange,
): Promise<string[]> {
  const writes = (await listWrites(deps, blob, doc, share)) ?? [];
  const now = Date.now();
  const days = writes
    .filter((w) => isWaiting(w, now))
    .flatMap((w) => w.request?.date ?? [])
    .filter((d) => (from === undefined || d >= from) && (to === undefined || d <= to));
  return [...new Set(days)].sort();
}
