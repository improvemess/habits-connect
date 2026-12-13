import { vi } from 'vitest';
import {
  ShareIdentityService,
  type HabitOverviewService,
  type ShareSyncService,
} from '@improvemess/lib-habits-share';
import { createApp } from '../app.js';
import { bearer, newVaultIdentity } from './auth.js';
import { SCOPE_READ, SCOPE_WRITE } from '../oauth/scopes.js';
import { MemoryVaultStore } from '../vault/memory-vault-store.js';
import type { ShareEntry } from '../vault/share-entry.js';
import { openShares } from '../vault/seal.js';
import { updateVault } from '../vault/update-shares.js';

/** A vault with one writable shared habit of a friend, and a fake habits-server. */

export const SERVER = 'https://93.184.216.34';
export const lib = ShareIdentityService.createInstance();
export const own = lib.generateIdentity();
export const owner = lib.generateIdentity();
export const b64 = (key: Buffer): string => key.toString('base64url');
const ownerRoot = {
  x25519PublicKey: b64(owner.x25519.publicKey),
  ed25519PublicKey: b64(owner.ed25519.publicKey),
};
export const SHARE_KEY = b64(Buffer.alloc(32, 7));
export const TODAY = '2026-12-12';

export const share: ShareEntry = {
  shareId: 'a',
  serverBaseUrl: SERVER,
  readerToken: 'reader-token-SECRET',
  key: SHARE_KEY,
  addedAt: '2026-01-01T00:00:00.000Z',
  source: 'grant',
  friendId: 'fr-1',
  revision: 2,
};

/** The stored request as habits-server lists it, still unanswered. */
export function stored(body: object): object {
  return { writeRequestId: 'w-1', createdAt: `${TODAY}T10:00:00.000Z`, ack: null, ...body };
}

function fakeSync(over: Record<string, unknown> = {}): Record<string, ReturnType<typeof vi.fn>> {
  return {
    signInOrFail: vi
      .fn()
      .mockResolvedValue({ sessionToken: 'it_x', expiresAt: '2099-01-01T00:00:00Z' }),
    getServerFeaturesOrFail: vi.fn().mockResolvedValue(['writes-v1']),
    getFriendshipOrFail: vi.fn().mockResolvedValue({
      peer: {
        devices: [{ identityId: 'o-1', ...ownerRoot, endorsements: [], state: 'active' }],
      },
    }),
    submitWriteRequestOrFail: vi.fn((_server, _token, shareId: string, body: object) =>
      Promise.resolve(stored({ shareId, ...body })),
    ),
    ...(over as Record<string, ReturnType<typeof vi.fn>>),
  };
}

export interface Habit {
  kind?: string;
  permissions?: string[] | undefined;
}

export interface Setup {
  habit?: Habit;
  sync?: Record<string, unknown>;
  entry?: ShareEntry;
  scopes?: string[];
  getEntries?: () => Promise<unknown>;
}

export async function writeApp(options: Setup = {}): Promise<{
  app: ReturnType<typeof createApp>;
  auth: string;
  sync: Record<string, ReturnType<typeof vi.fn>>;
  savedUndone: () => Promise<string[] | undefined>;
}> {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${TODAY}T12:00:00Z`) });
  const habit: Habit = { kind: 'YES_NO', permissions: ['read', 'write'], ...options.habit };
  const overview = {
    listShares: vi.fn().mockResolvedValue([{ shareId: 'a', label: 'a', name: 'Running' }]),
    getEntries: vi.fn(
      options.getEntries ??
        ((): Promise<unknown> =>
          Promise.resolve({
            shareId: 'a',
            entries: [],
            permissions: habit.permissions,
            metadata: { name: 'Running', kind: habit.kind, historyStart: '2026-12-01' },
          })),
    ),
  } as unknown as HabitOverviewService;
  const sync = fakeSync(options.sync);
  const store = new MemoryVaultStore();
  const vault = newVaultIdentity();
  await updateVault(store, vault.blobId, vault.blobKey, (doc) => ({
    ...doc,
    identities: [
      {
        serverBaseUrl: SERVER,
        identityId: 'me-1',
        fingerprint: lib.fingerprintOf(own),
        x25519PublicKey: b64(own.x25519.publicKey),
        ed25519PublicKey: b64(own.ed25519.publicKey),
        x25519PrivateKey: b64(own.x25519.privateKey),
        ed25519PrivateKey: b64(own.ed25519.privateKey),
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    friends: [
      {
        friendId: 'fr-1',
        serverBaseUrl: SERVER,
        fingerprint: lib.fingerprintOf(owner),
        ...ownerRoot,
        addedAt: '2026-01-01T00:00:00.000Z',
        label: 'Anna',
      },
    ],
    shares: [options.entry ?? share],
  }));
  const app = createApp({
    vaultStore: store,
    habitOverview: overview,
    syncService: sync as unknown as ShareSyncService,
  });
  const auth = await bearer(vault, options.scopes ?? [SCOPE_READ, SCOPE_WRITE]);
  return {
    app,
    auth,
    sync,
    savedUndone: async (): Promise<string[] | undefined> => {
      const sealed = await store.get(vault.blobId);
      return openShares(sealed as Uint8Array, vault.blobKey, vault.blobId)[0]?.undoneRequestIds;
    },
  };
}
