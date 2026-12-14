import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { ShareAccessError } from '@improvemess/lib-habits-share';
import type { HabitOverviewService } from '@improvemess/lib-habits-share';
import { createApp } from '../app.js';
import { bearer, newVaultIdentity } from '../__tests__/auth.js';
import { SCOPE_MANAGE, SCOPE_READ, SCOPE_WRITE } from '../oauth/scopes.js';
import { sealShares } from '../vault/seal.js';
import { MemoryVaultStore } from '../vault/memory-vault-store.js';

const TOKEN = 'reader-token-SECRET';
const KEY = 'share-key-SECRET';

const listed = {
  shareId: 'a',
  label: 'Running',
  status: 'active',
  name: 'Running',
  currentStatus: 'YES',
  currentStreakDays: 3,
  completionRateLast30Days: 0.5,
  permissions: ['write'],
  color: 3,
  error: undefined,
};

const read = {
  shareId: 'a',
  label: 'Running',
  status: 'active',
  revision: 2,
  currentStatus: 'YES',
  currentStreakDays: 3,
  completionRateLast30Days: 0.5,
  entries: [{ date: '2026-02-01', state: 'YES', value: undefined }],
  metadata: { name: 'Running', unit: '', frequencyNumerator: 1, frequencyDenominator: 1 },
};

async function setup(
  over: Partial<Record<'listShares' | 'getEntries', () => Promise<unknown>>> = {},
): Promise<{
  app: ReturnType<typeof createApp>;
  auth: (scopes?: string[]) => Promise<string>;
  getEntries: ReturnType<typeof vi.fn>;
}> {
  const identity = newVaultIdentity();
  const store = new MemoryVaultStore();
  await store.put(
    identity.blobId,
    sealShares(
      [
        {
          shareId: 'a',
          label: 'Running',
          serverBaseUrl: 'https://habits.example.com',
          readerToken: TOKEN,
          key: KEY,
          addedAt: '2026-01-01T00:00:00.000Z',
          source: 'grant',
        },
      ],
      identity.blobKey,
      identity.blobId,
    ),
  );
  const listShares = vi.fn(over.listShares ?? ((): Promise<unknown> => Promise.resolve([listed])));
  const getEntries = vi.fn(over.getEntries ?? ((): Promise<unknown> => Promise.resolve(read)));
  const app = createApp({
    vaultStore: store,
    habitOverview: { listShares, getEntries } as unknown as HabitOverviewService,
  });
  return {
    app,
    auth: (scopes = [SCOPE_READ]): Promise<string> => bearer(identity, scopes),
    getEntries,
  };
}

describe('GET /api/v1/habits', () => {
  it('needs a token and says where to get one', async () => {
    const { app } = await setup();
    const res = await request(app).get('/api/v1/habits');
    expect(res.status).toBe(401);
    expect(res.headers['www-authenticate']).toContain('oauth-protected-resource');
  });

  it('lists the habits with their status and nothing secret', async () => {
    const { app, auth } = await setup();
    const res = await request(app)
      .get('/api/v1/habits')
      .set('Authorization', await auth());
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({
      habits: [
        {
          shareId: 'a',
          label: 'Running',
          serverHost: 'habits.example.com',
          addedAt: '2026-01-01T00:00:00.000Z',
          status: 'active',
          writable: true,
          joint: false,
          name: 'Running',
          currentStatus: 'YES',
          currentStreakDays: 3,
          completionRateLast30Days: 0.5,
        },
      ],
    });
    expect(res.text).not.toContain('SECRET');
  });

  it('reports a revoked habit by its status', async () => {
    const { app, auth } = await setup({
      listShares: () =>
        Promise.resolve([{ ...listed, status: 'error', errorReason: 'access-revoked' }]),
    });
    const res = await request(app)
      .get('/api/v1/habits')
      .set('Authorization', await auth());
    expect(res.body).toMatchObject({ habits: [{ status: 'revoked' }] });
  });

  it('gives a manage-only token what is stored', async () => {
    const { app, auth } = await setup();
    const res = await request(app)
      .get('/api/v1/habits')
      .set('Authorization', await auth([SCOPE_MANAGE]));
    expect(Object.keys((res.body as { habits: object[] }).habits[0] ?? {}).sort()).toEqual([
      'addedAt',
      'label',
      'serverHost',
      'shareId',
    ]);
  });

  it('refuses a token with neither read nor manage', async () => {
    const { app, auth } = await setup();
    const res = await request(app)
      .get('/api/v1/habits')
      .set('Authorization', await auth([SCOPE_WRITE]));
    expect(res.status).toBe(403);
  });

  it('answers 409 if the vault cannot be decrypted', async () => {
    const identity = newVaultIdentity();
    const store = new MemoryVaultStore();
    await store.put(identity.blobId, new Uint8Array(40).fill(2));
    const app = createApp({ vaultStore: store });
    const res = await request(app)
      .get('/api/v1/habits')
      .set('Authorization', await bearer(identity));
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: 'vault_unreadable' });
  });
});

describe('today', () => {
  it('is handed to the list and the entries as the reference date', async () => {
    const listShares = vi.fn(() => Promise.resolve([listed]));
    const s = await setup({ listShares });
    const auth = await s.auth();
    await request(s.app)
      .get('/api/v1/habits?today=2026-02-02')
      .set('Authorization', auth)
      .expect(200);
    await request(s.app)
      .get('/api/v1/habits/a/entries?today=2026-02-02')
      .set('Authorization', auth)
      .expect(200);

    expect(listShares).toHaveBeenCalledWith(expect.anything(), '2026-02-02');
    expect(s.getEntries).toHaveBeenCalledWith(
      expect.anything(),
      'a',
      undefined,
      expect.anything(),
      '2026-02-02',
    );
  });

  it.each(['habits?today=02.02.2026', 'habits/a/entries?today=2026-13-01'])(
    'must be a date: %s',
    async (path) => {
      const s = await setup();
      const res = await request(s.app)
        .get(`/api/v1/${path}`)
        .set('Authorization', await s.auth());
      expect(res.status).toBe(400);
    },
  );
});

describe('GET /api/v1/habits/:shareId/entries', () => {
  const get = async (
    s: Awaited<ReturnType<typeof setup>>,
    path = 'a/entries',
    scopes?: string[],
  ): Promise<request.Response> =>
    request(s.app)
      .get(`/api/v1/habits/${path}`)
      .set('Authorization', await s.auth(scopes));

  it('returns the habit and its entries of the asked period', async () => {
    const s = await setup();
    const res = await get(s, 'a/entries?from=2026-02-01&to=2026-02-02');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      habit: { shareId: 'a', name: 'Running', revision: 2, writable: false },
      entries: [{ date: '2026-02-01', state: 'YES' }],
    });
    expect(res.body).not.toHaveProperty('pendingDates');
    expect(s.getEntries).toHaveBeenCalledWith(
      expect.anything(),
      'a',
      undefined,
      {
        from: '2026-02-01',
        to: '2026-02-02',
      },
      undefined,
    );
  });

  it('answers 404 for an unknown share id', async () => {
    const res = await get(await setup(), 'nope/entries');
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ error: 'unknown_habit' });
  });

  it('needs the read scope', async () => {
    const res = await get(await setup(), 'a/entries', [SCOPE_MANAGE]);
    expect(res.status).toBe(403);
  });

  it('rejects a parameter given twice', async () => {
    const res = await get(await setup(), 'a/entries?from=1&from=2');
    expect(res.status).toBe(400);
  });

  it('answers 409 for a revoked habit', async () => {
    const s = await setup({
      getEntries: () => Promise.reject(new ShareAccessError('access-revoked', 403)),
    });
    const res = await get(s);
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: 'revoked' });
  });

  it('answers 502 without the upstream message if the habit cannot be reached', async () => {
    const s = await setup({ getEntries: () => Promise.reject(new Error(`boom ${KEY}`)) });
    const res = await get(s);
    expect(res.status).toBe(502);
    expect(res.text).not.toContain(KEY);
  });
});
