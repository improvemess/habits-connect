import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { bearer, newVaultIdentity } from '../__tests__/auth.js';
import { SCOPE_READ } from '../oauth/scopes.js';
import { openShares, sealShares } from '../vault/seal.js';
import { MemoryVaultStore } from '../vault/memory-vault-store.js';
import type { ShareEntry } from '../vault/share-entry.js';

function entry(shareId: string, label: string): ShareEntry {
  return {
    shareId,
    label,
    serverBaseUrl: 'https://habits.example.com',
    readerToken: 'reader-token-SECRET',
    key: 'share-key-SECRET',
    addedAt: '2026-01-01T00:00:00.000Z',
    source: 'grant',
  };
}

async function setup(): Promise<{
  app: ReturnType<typeof createApp>;
  auth: string;
  ids: () => Promise<string[]>;
  identity: ReturnType<typeof newVaultIdentity>;
}> {
  const identity = newVaultIdentity();
  const store = new MemoryVaultStore();
  await store.put(
    identity.blobId,
    sealShares([entry('a', 'Running'), entry('b', 'a')], identity.blobKey, identity.blobId),
  );
  return {
    app: createApp({ vaultStore: store }),
    auth: await bearer(identity),
    identity,
    ids: async (): Promise<string[]> => {
      const sealed = await store.get(identity.blobId);
      return sealed === undefined
        ? []
        : openShares(sealed, identity.blobKey, identity.blobId).map((s) => s.shareId);
    },
  };
}

describe('DELETE /api/v1/habits/:shareId', () => {
  it('removes the share with this id', async () => {
    const { app, auth, ids } = await setup();
    const res = await request(app).delete('/api/v1/habits/a').set('Authorization', auth);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ removed: { shareId: 'a', label: 'Running' } });
    expect(await ids()).toEqual(['b']);
  });

  it('does not take a label', async () => {
    const { app, auth, ids } = await setup();
    const res = await request(app).delete('/api/v1/habits/Running').set('Authorization', auth);
    expect(res.status).toBe(404);
    expect(await ids()).toEqual(['a', 'b']);
  });

  it('needs the manage scope', async () => {
    const { app, identity, ids } = await setup();
    const res = await request(app)
      .delete('/api/v1/habits/a')
      .set('Authorization', await bearer(identity, [SCOPE_READ]));
    expect(res.status).toBe(403);
    expect(await ids()).toEqual(['a', 'b']);
  });
});

describe('DELETE /api/v1/habits', () => {
  it.each([[undefined], [{}], [{ confirm: false }], [{ confirm: 'true' }]])(
    'deletes nothing for the body %o',
    async (body) => {
      const { app, auth, ids } = await setup();
      const res = await request(app).delete('/api/v1/habits').set('Authorization', auth).send(body);
      expect(res.status).toBe(400);
      expect(await ids()).toEqual(['a', 'b']);
    },
  );

  it('deletes everything if confirmed', async () => {
    const { app, auth, ids } = await setup();
    const res = await request(app)
      .delete('/api/v1/habits')
      .set('Authorization', auth)
      .send({ confirm: true });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ deleted: true, notes: [] });
    expect(await ids()).toEqual([]);
  });
});
