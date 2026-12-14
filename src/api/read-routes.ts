import type { Router } from 'express';
import { listHabits, pendingDays, type LoadedShares } from '../habits/read.js';
import { jointFields, type HabitDetails } from '../habits/overview.js';
import { SCOPE_MANAGE, SCOPE_READ, SCOPE_WRITE } from '../oauth/scopes.js';
import { fail, handler } from './respond.js';
import { entriesQuery, entriesResponse, habitListResponse, habitsQuery } from './schemas.js';
import { findShare, load, readOrFail, type ApiDeps } from './shared-habit.js';

function habitOf(details: HabitDetails, loaded: LoadedShares): Record<string, unknown> {
  const { metadata } = details;
  return {
    ...loaded.stored.get(details.shareId),
    ...details,
    ...jointFields(details.joint),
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

export function addReadRoutes(router: Router, deps: ApiDeps): void {
  router.get(
    '/habits',
    handler([[SCOPE_READ], [SCOPE_MANAGE]], async (caller, req, res) => {
      const query = habitsQuery.safeParse(req.query);
      if (!query.success) {
        fail(res, 400, 'bad_request', 'today must be one date, as YYYY-MM-DD.');
        return;
      }
      const loaded = await load(deps, caller);
      const habits = caller.has(SCOPE_READ)
        ? await listHabits(deps.habitOverview, loaded, query.data.today)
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
        fail(res, 400, 'bad_request', 'from, to and today must be one date each, as YYYY-MM-DD.');
        return;
      }
      const loaded = await load(deps, caller);
      const share = findShare(res, loaded, req.params['shareId']);
      if (share === undefined) {
        return;
      }
      const details = await readOrFail(res, deps, loaded, share, query.data, query.data.today);
      if (details === undefined) {
        return;
      }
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
