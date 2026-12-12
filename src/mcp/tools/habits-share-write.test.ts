import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import {
  FriendApiError,
  ShareAccessError,
  ShareIdentityService,
  UnsupportedServerError,
  WriteRequestService,
  WriteSubmitError,
  type HabitOverviewService,
  type ShareSyncService,
  type WriteAckStatus,
} from '@improvemess/lib-habits-share';
import { createApp } from '../../app.js';
import { bearer, newVaultIdentity } from '../../__tests__/auth.js';
import { SCOPE_MANAGE, SCOPE_READ, SCOPE_WRITE } from '../../oauth/scopes.js';
import { MemoryVaultStore } from '../../vault/memory-vault-store.js';
import type { ShareEntry } from '../../vault/share-entry.js';
import { openShares } from '../../vault/seal.js';
import { updateVault } from '../../vault/update-shares.js';

type ToolResult = { content: { text: string }[]; isError?: boolean };

const SERVER = 'https://93.184.216.34';
const lib = ShareIdentityService.createInstance();
const own = lib.generateIdentity();
const owner = lib.generateIdentity();
const b64 = (key: Buffer): string => key.toString('base64url');
const ownerRoot = {
  x25519PublicKey: b64(owner.x25519.publicKey),
  ed25519PublicKey: b64(owner.ed25519.publicKey),
};
const SHARE_KEY = b64(Buffer.alloc(32, 7));
const TODAY = '2026-12-12';

const share: ShareEntry = {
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
function stored(body: object): object {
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

interface Habit {
  kind?: string;
  permissions?: string[] | undefined;
}

interface Setup {
  habit?: Habit;
  sync?: Record<string, unknown>;
  entry?: ShareEntry;
  scopes?: string[];
  getEntries?: () => Promise<unknown>;
}

async function setup(options: Setup = {}): Promise<{
  sync: Record<string, ReturnType<typeof vi.fn>>;
  savedUndone: () => Promise<string[] | undefined>;
  call: (
    args?: object,
    name?: string,
  ) => Promise<{ raw: string; result: ToolResult; text: string }>;
}> {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${TODAY}T12:00:00Z`) });
  const habit: Habit = { kind: 'YES_NO', permissions: ['read', 'write'], ...options.habit };
  const overview = {
    listShares: vi.fn().mockResolvedValue([{ shareId: 'a', label: 'a', name: 'Running' }]),
    getEntries: vi.fn(
      options.getEntries ??
        (() =>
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
    sync,
    savedUndone: async () => {
      const sealed = await store.get(vault.blobId);
      return openShares(sealed as Uint8Array, vault.blobKey, vault.blobId)[0]?.undoneRequestIds;
    },
    call: async (args = { done: true }, name = 'habits_share_set_entry') => {
      const res = await request(app)
        .post('/mcp')
        .set('Accept', 'application/json, text/event-stream')
        .set('Authorization', auth)
        .send({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name, arguments: { habit: 'Running', date: TODAY, ...args } },
        })
        .expect(200);
      const line = res.text.split('\n').find((l) => l.startsWith('data:'));
      const { result } = JSON.parse(line?.slice(5) ?? res.text) as { result?: ToolResult };
      const answer = result ?? { content: [] };
      return { raw: res.text, result: answer, text: answer.content.map((c) => c.text).join('\n') };
    },
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('habits_share_set_entry', () => {
  it('signs with the vault identity, submits and answers pending, never done', async () => {
    const { call, sync } = await setup();
    const { result, text } = await call({ done: true, timeOfDay: '07:15', friend: 'Anna' });
    expect(result.isError).toBeUndefined();
    expect(text).toContain('status: pending');
    expect(text).toContain(
      "Sent to the owner's phone, applied at its next sync (usually within 15 minutes).",
    );
    expect(text).toContain(`"Running" from Anna (share id a), ${TODAY}`);
    const [server, token, shareId, body] = sync['submitWriteRequestOrFail']?.mock.calls[0] as [
      string,
      string,
      string,
      { requestId: string; keyRevision: number; signature: string; payload: string },
    ];
    expect([server, token, shareId, body.keyRevision]).toEqual([SERVER, 'it_x', 'a', 2]);
    expect(body.signature).not.toBe('');
    expect(text).toContain(`requestId: ${body.requestId}`);
  });

  it('reuses the requestId of a retry and refuses it for a different entry', async () => {
    let first: object | undefined;
    const { call } = await setup({
      sync: {
        submitWriteRequestOrFail: vi.fn((_s, _t, shareId: string, body: object) => {
          first ??= stored({ shareId, ...body });
          return Promise.resolve(first);
        }),
      },
    });
    const requestId = randomUUID();
    expect((await call({ done: true, requestId })).text).toContain(`requestId: ${requestId}`);
    expect((await call({ done: true, requestId })).text).toContain('status: pending');
    const other = await call({ done: false, requestId });
    expect(other.result.isError).toBe(true);
    expect(other.text).toContain('belongs to a different entry');
  });

  it.each([
    ['MEASURABLE', { amount: 2.5 }],
    ['RECORD_ONLY', { amount: 1, mode: 'add' }],
    ['DURATION', { durationMinutes: 30 }],
    ['TIME_OF_DAY', { timeOfDay: '23:59' }],
    ['YES_NO', { done: false }],
  ])('accepts the input of a %s habit', async (kind, args) => {
    const { call } = await setup({ habit: { kind } });
    expect((await call(args)).text).toContain('status: pending');
  });

  it.each([
    ['YES_NO', { amount: 1 }, 'yes/no habit'],
    ['YES_NO', { done: false, timeOfDay: '07:00' }, 'yes/no habit'],
    ['YES_NO', { done: true, mode: 'add' }, 'mode "add" only works'],
    ['MEASURABLE', { done: true }, 'records a number'],
    ['MEASURABLE', { amount: 0, mode: 'add' }, 'greater than 0'],
    ['DURATION', { amount: 3 }, 'records a duration'],
    ['TIME_OF_DAY', { timeOfDay: '07:00', done: true }, 'records a time of day'],
    [undefined, { done: true }, 'cannot be recorded yet'],
  ])('sends nothing for a %s habit with %o', async (kind, args, message) => {
    const { call, sync } = await setup({ habit: { kind } as Habit });
    const { result, text } = await call(args);
    expect(result.isError).toBe(true);
    expect(text).toContain(message);
    expect(sync['submitWriteRequestOrFail']).not.toHaveBeenCalled();
  });

  it.each([
    ['2026-12-14', 'is in the future'],
    ['2026-12-04', 'is too long ago'],
  ])('refuses the date %s', async (date, message) => {
    const { call, sync } = await setup();
    const { text } = await call({ done: true, date });
    expect(text).toContain(message);
    expect(sync['submitWriteRequestOrFail']).not.toHaveBeenCalled();
  });

  it('refuses a day before the habit started', async () => {
    const { call } = await setup();
    vi.setSystemTime(new Date('2026-12-03T12:00:00Z'));
    const { text } = await call({ done: true, date: '2026-11-30' });
    expect(text).toContain('only starts on 2026-12-01');
  });

  it.each([
    [['read'], 'Anna has not allowed you to record entries'],
    [undefined, 'does not support recording entries yet'],
  ])('sends nothing with permissions %o', async (permissions, message) => {
    const { call, sync } = await setup({ habit: { permissions } });
    const { result, text } = await call();
    expect(result.isError).toBe(true);
    expect(text).toContain(message);
    expect(sync['submitWriteRequestOrFail']).not.toHaveBeenCalled();
  });

  it('needs a grant share of a pinned friend', async () => {
    const { call } = await setup({ entry: { ...share, source: 'invite', friendId: 'gone' } });
    expect((await call()).text).toContain('has to be shared with this assistant again');
  });

  it.each([
    [new WriteSubmitError('not-allowed', 403), 'does not allow you'],
    [new WriteSubmitError('rate-limited', 429), 'Try again later'],
    [new UnsupportedServerError('writes-v1'), 'does not support recording entries'],
    [new FriendApiError(undefined, 500), 'with the same values and requestId'],
  ])('explains a failed submit: %s', async (error, message) => {
    const { call } = await setup({
      sync: { submitWriteRequestOrFail: vi.fn().mockRejectedValue(error) },
    });
    const { result, text } = await call();
    expect(result.isError).toBe(true);
    expect(text).toContain(message);
  });

  it('warns about changed keys of the friend', async () => {
    const { call } = await setup({
      sync: { getFriendshipOrFail: vi.fn().mockResolvedValue({ peer: { devices: [] } }) },
    });
    expect((await call()).text).toContain('do not match the ones you confirmed');
  });

  it.each([
    [new ShareAccessError('access-revoked', 403), 'status: revoked'],
    [new Error('boom reader-token-SECRET'), 'could not be reached or opened'],
  ])('reports a habit that cannot be read: %s', async (error, message) => {
    const { call } = await setup({ getEntries: () => Promise.reject(error) });
    const { text, raw } = await call();
    expect(text).toContain(message);
    expect(raw).not.toContain('SECRET');
  });

  it('sends nothing if the habit is not clear', async () => {
    const { call, sync } = await setup();
    const { result, text } = await call({ done: true, habit: 'Swimming' });
    expect(result.isError).toBe(true);
    expect(text).toContain('No shared habit matches');
    expect(sync['submitWriteRequestOrFail']).not.toHaveBeenCalled();
  });

  it.each([[[SCOPE_READ, SCOPE_MANAGE]], [[SCOPE_WRITE]]])(
    'requires the write and read scopes, not only %o',
    async (scopes) => {
      const { call, sync } = await setup({ scopes });
      expect((await call()).raw).toContain('Missing scope');
      expect(sync['submitWriteRequestOrFail']).not.toHaveBeenCalled();
    },
  );
});

type Item = { requestId: string; shareId: string; ack: object | null };

/** A habits-server that keeps what was submitted and lets the owner answer it. */
function relay(): {
  sync: Record<string, unknown>;
  items: Item[];
  answer: (status: WriteAckStatus, signer?: typeof owner, reason?: string) => void;
} {
  const items: Item[] = [];
  return {
    items,
    sync: {
      submitWriteRequestOrFail: vi.fn((_s, _t, shareId: string, body: object) => {
        const item = stored({ shareId, ...body }) as Item;
        items.push(item);
        return Promise.resolve(item);
      }),
      listWriteRequestsOrFail: vi.fn(() => Promise.resolve(items)),
    },
    answer: (status, signer = owner, reason): void => {
      for (const item of items) {
        const sealed = WriteRequestService.createInstance().sealAckOrFail({
          serverBaseUrl: SERVER,
          shareKey: Buffer.from(SHARE_KEY, 'base64url'),
          shareId: item.shareId,
          keyRevision: 2,
          owner: signer,
          sender: {
            x25519PublicKey: b64(own.x25519.publicKey),
            ed25519PublicKey: b64(own.ed25519.publicKey),
          },
          ack: { requestId: item.requestId, status, reason },
        });
        item.ack = { ...sealed, signerIdentityId: 'o-1', ackedAt: `${TODAY}T11:00:00.000Z` };
      }
    },
  };
}

const STATUS = 'habits_share_write_status';

describe('habits_share_write_status', () => {
  it('reports a sent entry as pending until the owner answers', async () => {
    const server = relay();
    const { call } = await setup({ sync: server.sync });
    await call({ done: true, timeOfDay: '07:15' });
    const pending = (await call({}, STATUS)).text;
    expect(pending).toContain('"Running" from Anna (share id a)');
    expect(pending).toContain(`${TODAY}\tset done at 07:15\tpending`);
    expect(pending).toContain('pending: not recorded yet');

    server.answer('rejected', owner, 'not_allowed');
    const answered = (await call({}, STATUS)).text;
    expect(answered).toContain('\trejected\tnot_allowed\t');
    expect(answered).toContain(`${TODAY}T11:00:00.000Z`);
  });

  it('does not count an answer that the pinned owner did not sign', async () => {
    const server = relay();
    const { call } = await setup({ sync: server.sync });
    await call({ done: true });
    server.answer('applied', lib.generateIdentity());
    const { text } = await call({}, STATUS);
    expect(text).toContain('\tpending\t');
    expect(text).toContain('could not be verified');
    expect(text).not.toContain('\tapplied\t');
    expect((await call({}, 'habits_share_get_entries')).text).not.toContain('Pending, sent');
  });

  it('keeps undone final, also if the server shows applied again', async () => {
    const server = relay();
    const { call, savedUndone } = await setup({ sync: server.sync });
    const requestId = randomUUID();
    await call({ done: true, requestId });
    server.answer('applied');
    const applied = structuredClone(server.items[0]?.ack ?? null);
    expect((await call({}, STATUS)).text).toContain('\tapplied\t');
    server.answer('undone');
    expect((await call({}, STATUS)).text).toContain('\tundone\t');
    expect(await savedUndone()).toEqual([requestId]);

    (server.items[0] as Item).ack = applied;
    const again = (await call({}, STATUS)).text;
    expect(again).toContain('\tundone\t');
    expect(again).not.toContain('\tapplied\t');
  });

  it('says that an unanswered entry expired', async () => {
    const server = relay();
    const { call } = await setup({ sync: server.sync });
    // Sent eight days ago; requests live for seven.
    vi.setSystemTime(new Date('2026-12-04T12:00:00Z'));
    await call({ done: true, date: '2026-12-04' });
    vi.setSystemTime(new Date(`${TODAY}T12:00:00Z`));
    expect((await call({}, STATUS)).text).toContain('Expired without an answer');
    expect((await call({}, 'habits_share_get_entries')).text).not.toContain('Pending, sent');
  });

  it('says so if nothing is listed', async () => {
    const { call } = await setup({ sync: relay().sync });
    expect((await call({}, STATUS)).text).toContain('No sent entries are listed');
  });

  it.each([
    [new UnsupportedServerError('writes-v1'), 'does not support recording entries'],
    [new Error('boom reader-token-SECRET'), 'could not be fetched'],
  ])('explains a failed listing: %s', async (error, message) => {
    const { call } = await setup({
      sync: { listWriteRequestsOrFail: vi.fn().mockRejectedValue(error) },
    });
    const { result, text, raw } = await call({}, STATUS);
    expect(result.isError).toBe(true);
    expect(text).toContain(message);
    expect(raw).not.toContain('SECRET');
    const entries = await call({}, 'habits_share_get_entries');
    expect(entries.text).toContain('could not be checked');
  });

  it('needs the write scope', async () => {
    const { call } = await setup({ scopes: [SCOPE_READ] });
    expect((await call({}, STATUS)).raw).toContain('Missing scope');
  });
});

describe('entry results', () => {
  it('name the days with pending entries within the period', async () => {
    const { call } = await setup({ sync: relay().sync });
    await call({ done: true });
    expect((await call({}, 'habits_share_get_entries')).text).toContain(
      `not recorded yet: ${TODAY}.`,
    );
    const earlier = await call({ to: '2026-12-11' }, 'habits_share_get_entries');
    expect(earlier.text).not.toContain('Pending, sent');
  });

  it('do not ask for sent entries without the write scope', async () => {
    const { call, sync } = await setup({ sync: relay().sync, scopes: [SCOPE_READ] });
    await call({}, 'habits_share_get_entries');
    expect(sync['listWriteRequestsOrFail']).not.toHaveBeenCalled();
  });
});

describe('writable habits', () => {
  it('are marked by the list and entry tools', async () => {
    const { call } = await setup();
    expect((await call({}, 'habits_share_get_entries')).text).toContain('\tyes\t');
    const list = await call({ fields: ['shareId', 'writable'] }, 'habits_share_list');
    expect(list.text).toBe('shareId\twritable\na\tno');
  });
});
