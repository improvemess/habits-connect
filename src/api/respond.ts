import type { Request, Response } from 'express';
import type { VaultBlob } from '../shares/share-management.js';
import { VaultDecryptError } from '../vault/seal.js';

/** Who is calling, from the verified access token. */
export interface Caller {
  blob: VaultBlob;
  has: (scope: string) => boolean;
}

export function fail(res: Response, status: number, error: string, message: string): void {
  res.status(status).json({ error, message });
}

/**
 * A handler for an authenticated request. `requires` lists scope sets: the token needs every scope
 * of at least one of them.
 */
export function handler(
  requires: readonly (readonly string[])[],
  run: (caller: Caller, req: Request, res: Response) => Promise<void>,
): (req: Request, res: Response) => Promise<void> {
  return async (req, res) => {
    const blobId = req.auth?.extra?.['blobId'];
    const blobKey = req.auth?.extra?.['blobKey'];
    if (typeof blobId !== 'string' || !(blobKey instanceof Uint8Array)) {
      fail(res, 401, 'invalid_token', 'The access token is not valid.');
      return;
    }
    const scopes = req.auth?.scopes ?? [];
    const has = (scope: string): boolean => scopes.includes(scope);
    if (!requires.some((set) => set.every(has))) {
      const needed = requires.map((set) => set.join(' and ')).join(', or ');
      fail(res, 403, 'insufficient_scope', `Needs the scope ${needed}.`);
      return;
    }
    try {
      await run({ blob: { blobId, blobKey }, has }, req, res);
    } catch (error) {
      if (!(error instanceof VaultDecryptError)) {
        throw error;
      }
      fail(res, 409, 'vault_unreadable', 'The list of shared habits could not be decrypted.');
    }
  };
}
