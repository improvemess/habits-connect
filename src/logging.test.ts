import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import type { HabitOverviewService, ShareSyncService } from '@improvemess/lib-habits-share';
import { createApp } from './app.js';
import { completeFlow, pkcePair, registerClient } from './__tests__/oauth-flow.js';
import { parseConnectCode } from './connect-code/connect-code.js';
import { deriveFromConnectCode } from './vault/derive.js';
import { MemoryVaultStore } from './vault/memory-vault-store.js';
import { bearer, newVaultIdentity } from './__tests__/auth.js';
import { updateShares } from './vault/update-shares.js';
import { SCOPE_READ, SCOPE_WRITE } from './oauth/scopes.js';
import {
  JOINT_DAY,
  JOINT_ID,
  MEMBER_FINGERPRINT,
  MEMBER_NAME,
  jointFetch,
  jointShare,
} from './__tests__/joint.js';
import { createHabitOverview } from './habits/overview.js';
import { sealShares } from './vault/seal.js';

const KEY = 'SENTINELSHAREKEY0123456789';
const INVITE = `https://habits.example.com/invite/SENTINELINVITECODE#k=${KEY}&v=1`;
const SHARE_ID = 'SENTINELSHAREID';
const READER_TOKEN = 'SENTINELREADERTOKEN';
const STATE = 'SENTINELSTATE';
const BODY_SECRET = 'SENTINELBODYSECRET';

afterEach(() => {
  vi.restoreAllMocks();
});

function captureOutput(): () => string {
  const chunks: string[] = [];
  const grab =
    (): ((...args: unknown[]) => boolean) =>
    (...args: unknown[]): boolean => {
      chunks.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
      return true;
    };
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, method).mockImplementation(grab());
  }
  // morgan writes its access log straight to stdout/stderr.
  vi.spyOn(process.stdout, 'write').mockImplementation(grab() as typeof process.stdout.write);
  vi.spyOn(process.stderr, 'write').mockImplementation(grab() as typeof process.stderr.write);
  return () => chunks.join('\n');
}

describe('logging hygiene', () => {
  it('writes no invite, key, connect code, token, blob id or Authorization header to the logs', async () => {
    const output = captureOutput();
    const store = new MemoryVaultStore();
    const habitOverview = {
      listShares: vi.fn().mockResolvedValue([]),
      getEntries: vi.fn().mockRejectedValue(new Error(`boom ${KEY}`)),
    } as unknown as HabitOverviewService;
    const app = createApp({
      vaultStore: store,
      syncService: {
        registerIdentityOrFail: vi.fn().mockRejectedValue(new Error(`register said ${KEY}`)),
      } as unknown as ShareSyncService,
      habitOverview,
    });

    // Full OAuth flow (register, authorize with sentinel state, consent, token).
    const { tokens, connectCode } = await completeFlow(app);
    const clientId = await registerClient(app);
    const { challenge } = pkcePair();
    await request(app).get('/authorize').query({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: 'https://client.example/callback',
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state: STATE,
    });
    await request(app)
      .post('/token')
      .type('form')
      .send({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token });
    await request(app)
      .post('/token')
      .type('form')
      .send({ grant_type: 'authorization_code', code: BODY_SECRET });

    const blob = deriveFromConnectCode(parseConnectCode(connectCode) ?? new Uint8Array());
    const auth = `Bearer ${tokens.access_token}`;
    const call = (name: string, args: object): request.Test =>
      request(app)
        .post('/mcp')
        .set('Accept', 'application/json, text/event-stream')
        .set('Authorization', auth)
        .send({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } });
    await updateShares(store, blob.blobId, blob.blobKey, () => [
      {
        shareId: SHARE_ID,
        serverBaseUrl: 'https://habits.example.com',
        readerToken: READER_TOKEN,
        key: KEY,
        addedAt: '2026-01-01T00:00:00.000Z',
        source: 'grant',
      },
    ]);
    // Stale clients may still send an invite link to the removed tool and endpoint.
    await call('add_share', { inviteUrl: INVITE, displayName: 'Anna' });
    await call('habits_share_list', {});
    await call('habits_share_get_entries', { habit: SHARE_ID });
    // Without and with the write scope; the latter reaches the habits-server.
    const entry = { habit: SHARE_ID, date: '2026-01-01', done: true, requestId: BODY_SECRET };
    await call('habits_share_set_entry', entry);
    const writeAuth = await bearer(blob, [SCOPE_READ, SCOPE_WRITE]);
    await request(app)
      .post('/mcp')
      .set('Accept', 'application/json, text/event-stream')
      .set('Authorization', writeAuth)
      .send({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name: 'habits_share_set_entry',
          arguments: { ...entry, requestId: undefined },
        },
      });
    await request(app)
      .post('/mcp')
      .set('Accept', 'application/json, text/event-stream')
      .set('Authorization', writeAuth)
      .send({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'habits_share_write_status', arguments: { habit: SHARE_ID } },
      });
    // HTTP API.
    const api = `/api/v1/habits`;
    await request(app).get('/api/v1/me').set('Authorization', auth);
    await request(app).get(api).set('Authorization', auth);
    await request(app).get(`${api}?today=${STATE}`).set('Authorization', auth);
    await request(app).get(`${api}/${SHARE_ID}/entries?from=${STATE}`).set('Authorization', auth);
    await request(app).get(`${api}/${BODY_SECRET}/entries`).set('Authorization', auth);
    await request(app).get(api).set('Authorization', `Bearer ${BODY_SECRET}`);
    for (const bearerHeader of [auth, await bearer(blob, [SCOPE_READ, SCOPE_WRITE])]) {
      await request(app)
        .post(`${api}/${SHARE_ID}/entries`)
        .set('Authorization', bearerHeader)
        .send({ date: '2026-01-01', done: true, requestId: BODY_SECRET });
      await request(app).get(`${api}/${SHARE_ID}/writes`).set('Authorization', bearerHeader);
    }
    await request(app)
      .post(`${api}/${SHARE_ID}/entries`)
      .set('Authorization', auth)
      .set('Content-Type', 'application/json')
      .send(`{"date": "${BODY_SECRET}", broken`);
    await request(app).delete(`${api}/${BODY_SECRET}`).set('Authorization', auth);
    await request(app).delete(api).set('Authorization', auth).send({ confirm: BODY_SECRET });
    await request(app).delete(`${api}/${SHARE_ID}`).set('Authorization', auth);
    await request(app).delete(api).set('Authorization', auth).send({ confirm: true });
    await call('habits_share_remove', { share: SHARE_ID });
    await call('habits_share_delete_all', { confirm: true });
    await call('habits_share_delete_all', { confirm: BODY_SECRET });
    const garbage = await request(app)
      .post('/mcp')
      .set('Authorization', auth)
      .set('Content-Type', 'application/json')
      .send(`{"x": "${BODY_SECRET}", broken`);
    expect(garbage.status).toBe(400);
    expect(JSON.stringify(garbage.body) + garbage.text).not.toContain(BODY_SECRET);
    await request(app).post('/mcp').set('Authorization', `Bearer ${BODY_SECRET}`).send({});

    // Web page and API.
    const login = await request(app).post('/shares/api/login').send({ code: connectCode });
    const cookie =
      ((login.headers['set-cookie'] as unknown as string[])[0] ?? '').split(';')[0] ?? '';
    const csrf = (login.body as { csrf: string }).csrf;
    const authed = (r: request.Test): request.Test =>
      r.set('Cookie', cookie).set('X-CSRF-Token', csrf);
    await request(app)
      .post('/shares/api/login')
      .send({ code: `${BODY_SECRET}-wrong` });
    await request(app).get('/shares/add');
    await request(app).get('/shares/api/session').set('Cookie', cookie);
    await request(app).get('/shares/api/shares').set('Cookie', cookie);
    await authed(request(app).post('/shares/api/shares')).send({ inviteUrl: INVITE });
    await authed(request(app).delete(`/shares/api/shares/${SHARE_ID}`));
    const garbageWeb = await request(app)
      .post('/shares/api/shares')
      .set('Content-Type', 'application/json')
      .send(`{"inviteUrl": "${BODY_SECRET}", broken`);
    expect(JSON.stringify(garbageWeb.body) + garbageWeb.text).not.toContain(BODY_SECRET);
    await request(app).get('/friend');
    await request(app).get('/shares/api/friend/overview').set('Cookie', cookie);
    await authed(request(app).post('/shares/api/friend/link')).send({
      serverBaseUrl: `https://habits.example.com/${BODY_SECRET}`,
    });
    await authed(request(app).post('/shares/api/friend/accept')).send({
      serverBaseUrl: 'https://habits.example.com',
      requestId: BODY_SECRET,
      fingerprint: BODY_SECRET,
    });
    await authed(request(app).post('/shares/api/friend/decline')).send({
      serverBaseUrl: 'https://habits.example.com',
      requestId: BODY_SECRET,
    });
    await authed(request(app).post('/shares/api/friend/verify')).send({
      serverBaseUrl: 'https://habits.example.com',
      friendshipId: BODY_SECRET,
      fingerprint: BODY_SECRET,
      emojis: [1, 2, 3, 4, 5, 6, 7],
    });
    await authed(request(app).post('/shares/api/friend/remove')).send({
      serverBaseUrl: 'https://habits.example.com',
      friendshipId: BODY_SECRET,
    });
    await authed(request(app).post('/shares/api/session/extend')).send({});
    await authed(request(app).post('/shares/api/inbox')).send({});
    await authed(request(app).delete('/shares/api/blob')).send({ confirm: true });
    await authed(request(app).post('/shares/api/logout')).send({});
    await request(app).get('/health');
    await request(app).get('/version');
    await request(app).get('/docs/privacy');
    await request(app).get(`/nope?secret=${BODY_SECRET}`);
    await request(app)
      .post('/authorize/consent')
      .type('form')
      .send({ request: BODY_SECRET, mode: 'existing', code: connectCode });
    await request(app)
      .get('/mcp')
      .set('Authorization', await bearer());

    const logged = output();
    expect(logged).toContain('POST /mcp'); // the capture works and access logs are on
    const secrets = [
      INVITE,
      KEY,
      'SENTINELINVITECODE',
      READER_TOKEN,
      STATE,
      BODY_SECRET,
      SHARE_ID,
      connectCode,
      blob.blobId,
      Buffer.from(blob.blobKey).toString('hex'),
      Buffer.from(blob.blobKey).toString('base64url'),
      tokens.access_token,
      writeAuth.slice('Bearer '.length),
      tokens.refresh_token,
      cookie.split('=')[1] ?? 'x',
      csrf,
      'Bearer',
      'authorization',
    ];
    for (const secret of secrets) {
      expect(logged, `log leaked ${secret.slice(0, 12)}`).not.toContain(secret);
    }
  });

  it('writes nothing about the members of a joint habit to the logs', async () => {
    const output = captureOutput();
    const identity = newVaultIdentity();
    const store = new MemoryVaultStore();
    await store.put(identity.blobId, sealShares([jointShare], identity.blobKey, identity.blobId));
    const app = createApp({ vaultStore: store, habitOverview: createHabitOverview(jointFetch()) });
    const auth = await bearer(identity);
    for (const [name, args] of [
      ['habits_share_list', {}],
      ['habits_share_get_entries', { habit: jointShare.shareId }],
    ] as const) {
      await request(app)
        .post('/mcp')
        .set('Accept', 'application/json, text/event-stream')
        .set('Authorization', auth)
        .send({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } });
    }
    await request(app).get(`/api/v1/habits?today=${JOINT_DAY}`).set('Authorization', auth);
    await request(app).get(`/api/v1/habits/j/entries`).set('Authorization', auth);

    const logged = output();
    expect(logged).toContain('POST /mcp');
    for (const secret of [JOINT_ID, MEMBER_NAME, MEMBER_FINGERPRINT, jointShare.readerToken]) {
      expect(logged, `log leaked ${secret}`).not.toContain(secret);
    }
  });
});
