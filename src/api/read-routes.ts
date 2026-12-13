import type { Router } from 'express';
import type { HabitOverviewService } from '@improvemess/lib-habits-share';
import type { InboxService } from '../inbox/inbox-service.js';
import {
  listHabits,
  loadShares,
  pendingDays,
  readHabit,
  runInbox,
  type LoadedShares,
  type ShareProblem,
} from '../habits/read.js';
import type { HabitDetails } from '../habits/overview.js';
import { SCOPE_MANAGE, SCOPE_READ, SCOPE_WRITE } from '../oauth/scopes.js';
import type { WriteDeps } from '../habits/writes.js';
import { fail, handler, type Caller } from './respond.js';
import { entriesQuery, entriesResponse, habitListResponse } from './schemas.js';

export interface ReadDeps extends WriteDeps {
  habitOverview: HabitOverviewService;
  inbox: InboxService;
}

const PROBLEM_MESSAGE: Record<ShareProblem, string> = {
  revoked: 'This habit is no longer shared with you.',
  'stale-key': 'This habit has to be shared with this assistant again.',
};

async function load(deps: ReadDeps, caller: Caller): Promise<LoadedShares> {
  await runInbox(deps.inbox, caller.blob, caller.has);
  return loadShares(deps.vaultStore, caller.blob, deps.limits);
}

function habitOf(details: HabitDetails, loaded: LoadedShares): Record<string, unknown> {
  const { metadata } = details;
  return {
    ...loaded.stored.get(details.shareId),
    ...details,
    writable: details.permissions?.includes('write') === true,
    name: metadata?.name,
    type: metadata?.type,
    unit: metadata?.unit,
    target: metadata?.target,
    targetType: metadata?.targetType,
    targetUpper: metadata?.targetUpper,
    frequencyNumerator: metadata?.frequencyNumerator,
    frequencyDenominator: metadata?.frequencyDenominator,
  };
}

export function addReadRoutes(router: Router, deps: ReadDeps): void {
  router.get(
    '/habits',
    handler([[SCOPE_READ], [SCOPE_MANAGE]], async (caller, _req, res) => {
      const loaded = await load(deps, caller);
      const habits = caller.has(SCOPE_READ)
        ? await listHabits(deps.habitOverview, loaded)
        : loaded.shares.map(({ shareId, label, sharedBy }) => ({
            shareId,
            label,
            sharedBy,
            ...loaded.stored.get(shareId),
          }));
      res.json(habitListResponse.parse({ habits }));
    }),
  );

  router.get(
    '/habits/:shareId/entries',
    handler([[SCOPE_READ]], async (caller, req, res) => {
      const query = entriesQuery.safeParse(req.query);
      if (!query.success) {
        fail(res, 400, 'bad_request', 'from and to must be one date each, as YYYY-MM-DD.');
        return;
      }
      const loaded = await load(deps, caller);
      const share = loaded.shares.find((s) => s.shareId === req.params['shareId']);
      if (share === undefined) {
        fail(res, 404, 'unknown_habit', 'No habit with this share id is shared with you.');
        return;
      }
      const read = await readHabit(deps.habitOverview, loaded, share, query.data);
      switch (read.kind) {
        case 'invalid-range':
          fail(res, 400, 'invalid_range', read.message);
          return;
        case 'problem':
          fail(res, 409, read.problem.replace('-', '_'), PROBLEM_MESSAGE[read.problem]);
          return;
        case 'unreachable':
          fail(res, 502, 'unreachable', 'The habit could not be reached or opened.');
          return;
        case 'unknown':
          fail(res, 404, 'unknown_habit', 'No habit with this share id is shared with you.');
          return;
        case 'ok':
          break;
      }
      const { details } = read;
      let pendingDates: string[] | undefined;
      if (caller.has(SCOPE_WRITE) && details.permissions?.includes('write') === true) {
        try {
          pendingDates = await pendingDays(deps, caller.blob, loaded.doc, share, query.data);
        } catch {
          // left out: whether something is still pending is then unknown
        }
      }
      res.json(
        entriesResponse.parse({
          habit: habitOf(details, loaded),
          entries: details.entries,
          pendingDates,
        }),
      );
    }),
  );
}
