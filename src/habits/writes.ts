import type {
  ShareConfig,
  SubmittedWrite,
  WriteClientService,
  WriteTarget,
} from '@improvemess/lib-habits-share';
import type { IdentityService } from '../identity/identity-service.js';
import type { VaultBlob } from '../shares/share-management.js';
import type { VaultLimits } from '../vault/seal.js';
import type { ShareEntry } from '../vault/share-entry.js';
import { updateShares } from '../vault/update-shares.js';
import type { VaultDocument } from '../vault/vault-document.js';
import type { VaultStore } from '../vault/vault-store.js';

/** `undone` requestIds kept per share; counted against the size budget of the vault. */
const MAX_UNDONE_PER_SHARE = 10;

export interface WriteDeps {
  vaultStore: VaultStore;
  identities: IdentityService;
  writes: WriteClientService;
  limits?: VaultLimits;
}

type Friend = VaultDocument['friends'][number];

interface PinnedShare {
  entry: ShareEntry;
  friend: Friend;
}

/** The vault entry of a share and the pinned friend who owns it, if both are known. */
export function pinnedShare(doc: VaultDocument, share: ShareConfig): PinnedShare | undefined {
  const entry = doc.shares.find((s) => s.shareId === share.shareId);
  const friend = doc.friends.find(
    (f) => f.serverBaseUrl === share.serverBaseUrl && f.friendId === entry?.friendId,
  );
  return entry === undefined || friend === undefined ? undefined : { entry, friend };
}

/** Signs in with the vault's identity and describes the shared habit for the write client. */
export async function writeTarget(
  identities: IdentityService,
  blob: VaultBlob,
  share: ShareConfig,
  friend: Friend,
): Promise<WriteTarget> {
  const { identity, sessionToken } = await identities.signIn(blob, share.serverBaseUrl);
  return {
    serverBaseUrl: share.serverBaseUrl,
    sessionToken,
    identity,
    friendshipId: friend.friendId,
    ownerRoot: {
      x25519PublicKey: friend.x25519PublicKey,
      ed25519PublicKey: friend.ed25519PublicKey,
    },
    shareId: share.shareId,
    shareKey: Buffer.from(share.key, 'base64url'),
  };
}

/**
 * `undone` is final, but the server could show the earlier `applied` again: keeps the requestIds
 * in the vault. A failed save only loses that protection, not the answer at hand.
 */
export async function rememberUndone(
  deps: WriteDeps,
  blob: VaultBlob,
  entry: ShareEntry,
  writes: SubmittedWrite[],
): Promise<void> {
  const known = new Set(entry.undoneRequestIds);
  const added = writes
    .filter((w) => w.status === 'undone' && !known.has(w.requestId))
    .map((w) => w.requestId);
  if (added.length === 0) {
    return;
  }
  try {
    await updateShares(
      deps.vaultStore,
      blob.blobId,
      blob.blobKey,
      (shares) =>
        shares.map((s) =>
          s.shareId === entry.shareId
            ? {
                ...s,
                undoneRequestIds: [...new Set([...(s.undoneRequestIds ?? []), ...added])].slice(
                  -MAX_UNDONE_PER_SHARE,
                ),
              }
            : s,
        ),
      deps.limits,
    );
  } catch {
    // see above
  }
}

/**
 * The own requests of a share as the habits-server lists them, oldest first; `undefined` without a
 * pinned owner, whose answers are the only ones that count.
 */
export async function listWrites(
  deps: WriteDeps,
  blob: VaultBlob,
  doc: VaultDocument,
  share: ShareConfig,
): Promise<SubmittedWrite[] | undefined> {
  const pinned = pinnedShare(doc, share);
  if (pinned === undefined) {
    return undefined;
  }
  const target = await writeTarget(deps.identities, blob, share, pinned.friend);
  const writes = await deps.writes.listOrFail({
    ...target,
    undoneRequestIds: pinned.entry.undoneRequestIds,
  });
  await rememberUndone(deps, blob, pinned.entry, writes);
  return writes;
}

/** Neither answered nor past its expiry: the owner's phone may still apply it. */
export function isWaiting(write: SubmittedWrite, now: number): boolean {
  return (
    write.status === 'pending' &&
    !write.unverifiedAnswer &&
    !(write.request !== undefined && Date.parse(write.request.expiresAt) <= now)
  );
}
