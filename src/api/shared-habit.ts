import type { Response } from 'express';
import type { HabitOverviewService, ShareConfig } from '@improvemess/lib-habits-share';
import {
  loadShares,
  readHabit,
  runInbox,
  type LoadedShares,
  type ShareProblem,
} from '../habits/read.js';
import type { HabitDetails } from '../habits/overview.js';
import type { WriteDeps } from '../habits/writes.js';
import type { InboxService } from '../inbox/inbox-service.js';
import type { ShareManagementService } from '../shares/share-management.js';
import { fail, type Caller } from './respond.js';

export interface ApiDeps extends WriteDeps {
  habitOverview: HabitOverviewService;
  inbox: InboxService;
  shares: ShareManagementService;
}

const PROBLEM_MESSAGE: Record<ShareProblem, string> = {
  revoked: 'This habit is no longer shared with you.',
  'stale-key': 'This habit has to be shared with this assistant again.',
};

/** The caller's shares, after new grants of friends were applied. */
export async function load(deps: ApiDeps, caller: Caller): Promise<LoadedShares> {
  await runInbox(deps.inbox, caller.blob, caller.has);
  return loadShares(deps.vaultStore, caller.blob, deps.limits);
}

function unknownHabit(res: Response): undefined {
  fail(res, 404, 'unknown_habit', 'No habit with this share id is shared with you.');
  return undefined;
}

/** The share with this id, or `undefined` after answering 404. */
export function findShare(
  res: Response,
  loaded: LoadedShares,
  shareId: unknown,
): ShareConfig | undefined {
  return loaded.shares.find((s) => s.shareId === shareId) ?? unknownHabit(res);
}

/** The habit with its entries, or `undefined` after answering why not. */
export async function readOrFail(
  res: Response,
  deps: ApiDeps,
  loaded: LoadedShares,
  share: ShareConfig,
  range: { from?: string | undefined; to?: string | undefined },
  today?: string,
): Promise<HabitDetails | undefined> {
  const read = await readHabit(deps.habitOverview, loaded, share, range, today);
  switch (read.kind) {
    case 'ok':
      return read.details;
    case 'invalid-range':
      fail(res, 400, 'invalid_range', read.message);
      return undefined;
    case 'problem':
      fail(res, 409, read.problem.replace('-', '_'), PROBLEM_MESSAGE[read.problem]);
      return undefined;
    case 'unreachable':
      fail(res, 502, 'unreachable', 'The habit could not be reached or opened.');
      return undefined;
    case 'unknown':
      return unknownHabit(res);
  }
}
