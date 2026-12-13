import express, { type Router } from 'express';
import { describeDeregistration } from '../identity/describe-deregistration.js';
import { SCOPE_MANAGE } from '../oauth/scopes.js';
import type { ShareManagementService } from '../shares/share-management.js';
import { fail, handler } from './respond.js';
import { deleteAllBody, deleteAllResponse, removeResponse } from './schemas.js';

export function addRemoveRoutes(router: Router, shares: ShareManagementService): void {
  router.delete(
    '/habits/:shareId',
    handler([[SCOPE_MANAGE]], async (caller, req, res) => {
      // By id only: the service would also take a label.
      const stored = await shares.listShares(caller.blob);
      const match = stored.find((s) => s.shareId === req.params['shareId']);
      if (match === undefined) {
        fail(res, 404, 'unknown_habit', 'No habit with this share id is shared with you.');
        return;
      }
      const removed = await shares.removeShare(caller.blob, match.shareId);
      res.json(removeResponse.parse({ removed }));
    }),
  );

  router.delete(
    '/habits',
    express.json({ limit: '1kb' }),
    handler([[SCOPE_MANAGE]], async (caller, req, res) => {
      if (!deleteAllBody.safeParse(req.body).success) {
        fail(res, 400, 'confirmation_required', 'Send {"confirm": true} to delete everything.');
        return;
      }
      const notes = describeDeregistration(await shares.deleteAll(caller.blob));
      res.json(deleteAllResponse.parse({ deleted: true, notes }));
    }),
  );
}
