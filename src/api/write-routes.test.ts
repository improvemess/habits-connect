import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { WriteSubmitError } from '@improvemess/lib-habits-share';
import { share, TODAY, writeApp, type Setup } from '../__tests__/writes.js';
import { SCOPE_READ } from '../oauth/scopes.js';

const PATH = '/api/v1/habits/a/entries';

async function post(
  body: object,
  options: Setup = {},
): Promise<{ res: request.Response; sync: Record<string, ReturnType<typeof vi.fn>> }> {
  const { app, auth, sync } = await writeApp(options);
  const res = await request(app).post(PATH).set('Authorization', auth).send(body);
  return { res, sync };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('POST /api/v1/habits/:shareId/entries', () => {
  it('submits and answers 202 pending', async () => {
    const { res, sync } = await post({ date: TODAY, done: true });
    expect(res.status).toBe(202);
    expect(res.body).toEqual({ status: 'pending', requestId: expect.any(String) as string });
    expect(sync['submitWriteRequestOrFail']).toHaveBeenCalledTimes(1);
  });

  it('needs the write scope', async () => {
    const { res, sync } = await post({ date: TODAY, done: true }, { scopes: [SCOPE_READ] });
    expect(res.status).toBe(403);
    expect(sync['submitWriteRequestOrFail']).not.toHaveBeenCalled();
  });

  it.each([
    [{ done: true }],
    [{ date: TODAY, done: 'yes' }],
    [{ date: TODAY, done: true, extra: 1 }],
  ])('rejects the body %o', async (body) => {
    const { res } = await post(body);
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ error: 'bad_request' });
  });

  it.each([
    [{ date: TODAY, amount: 1 }, {}, 400, 'invalid_input'],
    [{ date: '2026-01-01', done: true }, {}, 400, 'date_out_of_range'],
    [{ date: TODAY, done: true }, { habit: { permissions: ['read'] } }, 403, 'not_allowed'],
    [{ date: TODAY, done: true }, { habit: { permissions: undefined } }, 409, 'server_unsupported'],
    [{ date: TODAY, done: true }, { entry: { ...share, friendId: 'gone' } }, 409, 'stale_key'],
  ] as const)('answers %o with its error', async (body, options, status, error) => {
    const { res } = await post(body, options as Setup);
    expect(res.status).toBe(status);
    expect(res.body).toMatchObject({ error });
  });

  it('passes on a refusal of the server', async () => {
    const sync = {
      submitWriteRequestOrFail: vi
        .fn()
        .mockRejectedValue(new WriteSubmitError('rate-limited', 429)),
    };
    const { res } = await post({ date: TODAY, done: true }, { sync });
    expect(res.status).toBe(429);
    expect(res.body).toMatchObject({ error: 'rate_limited' });
  });

  it('returns the requestId to retry with if the answer got lost', async () => {
    const sync = {
      submitWriteRequestOrFail: vi.fn().mockRejectedValue(new Error('socket secret')),
    };
    const { res } = await post({ date: TODAY, done: true }, { sync });
    expect(res.status).toBe(502);
    expect(res.body).toMatchObject({ error: 'not_confirmed' });
    expect((res.body as { requestId?: string }).requestId).toBeDefined();
    expect(res.text).not.toContain('secret');
  });
});

describe('GET /api/v1/habits/:shareId/writes', () => {
  it('lists the sent requests with their status', async () => {
    const sent: object[] = [];
    const sync = {
      submitWriteRequestOrFail: vi.fn((_s: string, _t: string, shareId: string, body: object) => {
        const item = {
          writeRequestId: 'w-1',
          createdAt: `${TODAY}T10:00:00.000Z`,
          ack: null,
          shareId,
          ...body,
        };
        sent.push(item);
        return Promise.resolve(item);
      }),
      listWriteRequestsOrFail: vi.fn(() => Promise.resolve(sent)),
    };
    const { app, auth } = await writeApp({ sync });
    await request(app).post(PATH).set('Authorization', auth).send({ date: TODAY, done: true });
    const res = await request(app).get('/api/v1/habits/a/writes').set('Authorization', auth);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      writes: [{ status: 'pending', waiting: true, request: { date: TODAY, state: 'YES' } }],
    });
    expect(res.text).not.toContain('shareId');
  });

  it('answers 502 if the status cannot be fetched', async () => {
    const sync = { listWriteRequestsOrFail: vi.fn().mockRejectedValue(new Error('down')) };
    const { app, auth } = await writeApp({ sync });
    const res = await request(app).get('/api/v1/habits/a/writes').set('Authorization', auth);
    expect(res.status).toBe(502);
  });
});
