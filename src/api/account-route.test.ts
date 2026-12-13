import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { bearer, newVaultIdentity } from '../__tests__/auth.js';
import { SCOPE_MANAGE, SCOPE_READ } from '../oauth/scopes.js';
import { MemoryVaultStore } from '../vault/memory-vault-store.js';

const app = createApp({ vaultStore: new MemoryVaultStore() });

async function accountId(identity: ReturnType<typeof newVaultIdentity>, scope: string) {
  const res = await request(app)
    .get('/api/v1/me')
    .set('Authorization', await bearer(identity, [scope]))
    .expect(200);
  return (res.body as { accountId: string }).accountId;
}

describe('GET /api/v1/me', () => {
  it('is stable per connect code, differs between codes and hides the storage id', async () => {
    const identity = newVaultIdentity();
    const first = await accountId(identity, SCOPE_READ);

    expect(await accountId(identity, SCOPE_MANAGE)).toBe(first);
    expect(await accountId(newVaultIdentity(), SCOPE_READ)).not.toBe(first);
    expect(first).not.toContain(identity.blobId);
  });

  it('needs a token', async () => {
    await request(app).get('/api/v1/me').expect(401);
  });
});
