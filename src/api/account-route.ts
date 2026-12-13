import { createHash } from 'node:crypto';
import type { Router } from 'express';
import { SCOPE_MANAGE, SCOPE_READ, SCOPE_WRITE } from '../oauth/scopes.js';
import { handler } from './respond.js';
import { accountResponse } from './schemas.js';

/** Stable per vault and safe to hand out: a one-way hash, never the storage id itself. */
export function accountIdOf(blobId: string): string {
  return createHash('sha256').update(`habits-connect account v1:${blobId}`).digest('base64url');
}

export function addAccountRoute(router: Router): void {
  router.get(
    '/me',
    handler([[SCOPE_READ], [SCOPE_MANAGE], [SCOPE_WRITE]], (caller, _req, res) => {
      res.json(accountResponse.parse({ accountId: accountIdOf(caller.blob.blobId) }));
      return Promise.resolve();
    }),
  );
}
