import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import {
  JOINT_DAY,
  JOINT_ID,
  MEMBER_FINGERPRINT,
  MEMBER_NAME,
  jointFetch,
  jointShare,
} from '../__tests__/joint.js';
import { bearer, newVaultIdentity } from '../__tests__/auth.js';
import { createApp } from '../app.js';
import { sealShares } from '../vault/seal.js';
import { MemoryVaultStore } from '../vault/memory-vault-store.js';
import { createHabitOverview, jointFields } from './overview.js';

async function setup(): Promise<{ app: ReturnType<typeof createApp>; auth: string }> {
  const identity = newVaultIdentity();
  const store = new MemoryVaultStore();
  await store.put(identity.blobId, sealShares([jointShare], identity.blobKey, identity.blobId));
  const app = createApp({ vaultStore: store, habitOverview: createHabitOverview(jointFetch()) });
  return { app, auth: await bearer(identity) };
}

async function tool(name: string, args: object = {}): Promise<string> {
  const { app, auth } = await setup();
  const res = await request(app)
    .post('/mcp')
    .set('Accept', 'application/json, text/event-stream')
    .set('Authorization', auth)
    .send({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })
    .expect(200);
  const line = res.text.split('\n').find((l) => l.startsWith('data:'));
  const body = JSON.parse(line?.slice(5) ?? res.text) as {
    result: { content: { text: string }[] };
  };
  expect(res.text).not.toContain(MEMBER_NAME);
  expect(res.text).not.toContain(MEMBER_FINGERPRINT);
  expect(res.text).not.toContain(JOINT_ID);
  return body.result.content.map((c) => c.text).join('\n');
}

async function api(path: string): Promise<unknown> {
  const { app, auth } = await setup();
  const res = await request(app).get(path).set('Authorization', auth).expect(200);
  expect(res.text).not.toContain(MEMBER_NAME);
  expect(res.text).not.toContain(MEMBER_FINGERPRINT);
  expect(res.text).not.toContain(JOINT_ID);
  return res.body;
}

describe('a joint habit', () => {
  it('says in the list what all members did today', async () => {
    const body = await api(`/api/v1/habits?today=${JOINT_DAY}`);

    expect(body).toMatchObject({
      habits: [{ joint: true, jointlyDoneToday: false, missingMembers: 1 }],
    });
  });

  it('says it with the entries, too', async () => {
    const body = await api(`/api/v1/habits/j/entries?today=${JOINT_DAY}`);

    expect(body).toMatchObject({
      habit: { joint: true, jointlyDoneToday: false, missingMembers: 1 },
      entries: [{ date: JOINT_DAY, state: 'UNKNOWN' }],
    });
  });

  it('gives no result for a day without one', async () => {
    const body = (await api('/api/v1/habits?today=2026-02-03')) as {
      habits: Record<string, unknown>[];
    };

    expect(body.habits[0]?.['joint']).toBe(true);
    expect(body.habits[0]).not.toHaveProperty('jointlyDoneToday');
    expect(body.habits[0]).not.toHaveProperty('missingMembers');
  });

  it('shows the joint columns in the list tool', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${JOINT_DAY}T12:00:00Z`) });
    try {
      const [header, row] = (await tool('habits_share_list')).split('\n');

      expect(header).toContain('joint\tjointlyDoneToday\tmissingMembers');
      expect(row).toContain('yes\tno\t1');
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows the joint columns in the summary of the entries tool', async () => {
    const text = await tool('habits_share_get_entries', { habit: 'j' });

    expect(text).toContain('joint\tjointlyDoneToday\tmissingMembers');
    expect(text).toContain(`${JOINT_DAY}\tUNKNOWN\t`);
  });

  it('counts nobody as missing when more are done than counted', () => {
    expect(
      jointFields({ id: JOINT_ID, doneToday: true, doneCount: 3, memberCount: 2 }),
    ).toMatchObject({ missingMembers: 0 });
  });
});
