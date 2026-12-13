import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { completeFlow } from '../__tests__/oauth-flow.js';
import { FileVaultStore } from '../vault/file-vault-store.js';
import { MemoryVaultStore } from '../vault/memory-vault-store.js';

const dirs: string[] = [];

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })));
});

async function signedIn(): Promise<{
  app: ReturnType<typeof createApp>;
  connectCode: string;
  api: (token: string) => Promise<number>;
  signOutAll: () => Promise<{ cookie: string; status: number }>;
  accessToken: string;
  refreshToken: string;
}> {
  const app = createApp({ vaultStore: new MemoryVaultStore() });
  const { tokens, connectCode } = await completeFlow(app);
  return {
    app,
    connectCode,
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    api: async (token): Promise<number> =>
      (await request(app).get('/api/v1/habits').set('Authorization', `Bearer ${token}`)).status,
    signOutAll: async (): Promise<{ cookie: string; status: number }> => {
      const login = await request(app).post('/shares/api/login').send({ code: connectCode });
      const cookie =
        ((login.headers['set-cookie'] as unknown as string[])[0] ?? '').split(';')[0] ?? '';
      const res = await request(app)
        .post('/shares/api/clients/signout')
        .set('Cookie', cookie)
        .set('X-CSRF-Token', (login.body as { csrf: string }).csrf)
        .send({});
      return { cookie, status: res.status };
    },
  };
}

describe('sign out all clients', () => {
  it('ends access tokens, refresh tokens and web sessions issued before', async () => {
    const s = await signedIn();
    expect(await s.api(s.accessToken)).toBe(200);
    const { cookie, status } = await s.signOutAll();
    expect(status).toBe(200);

    expect(await s.api(s.accessToken)).toBe(401);
    const refresh = await request(s.app)
      .post('/token')
      .type('form')
      .send({ grant_type: 'refresh_token', refresh_token: s.refreshToken });
    expect(refresh.status).toBe(400);
    const session = await request(s.app).get('/shares/api/session').set('Cookie', cookie);
    expect(session.body).toEqual({ loggedIn: false });
  });

  it('lets a client sign in again', async () => {
    const s = await signedIn();
    await s.signOutAll();
    await new Promise((resolve) => setTimeout(resolve, 5));
    const login = await request(s.app).post('/shares/api/login').send({ code: s.connectCode });
    const cookie =
      ((login.headers['set-cookie'] as unknown as string[])[0] ?? '').split(';')[0] ?? '';
    const session = await request(s.app).get('/shares/api/session').set('Cookie', cookie);
    expect(session.body).toMatchObject({ loggedIn: true });
  });

  it('is remembered in a file that survives deleting the vault', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'revoked-'));
    dirs.push(dir);
    const store = new FileVaultStore(dir);
    expect(await store.getRevokedAt('abc')).toBeUndefined();
    await store.put('abc', new Uint8Array([1]));
    await store.setRevokedAt('abc', 1234);
    await store.delete('abc');
    expect(await new FileVaultStore(dir).getRevokedAt('abc')).toBe(1234);
    expect(await store.listIds()).toEqual([]);
  });
});
