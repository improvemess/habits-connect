import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { codeFromRedirect, openConsent, pkcePair, submitConsent } from '../__tests__/oauth-flow.js';
import { MemoryVaultStore } from '../vault/memory-vault-store.js';
import {
  HOME_ASSISTANT_CLIENT_ID,
  HOME_ASSISTANT_REDIRECT_URI,
  StatelessClientStore,
} from './client-store.js';

const app = createApp({ vaultStore: new MemoryVaultStore() });

describe('the fixed Home Assistant client', () => {
  it('is a public client with one redirect URI, without registration', async () => {
    const client = await new StatelessClientStore().getClient(HOME_ASSISTANT_CLIENT_ID);

    expect(client).toMatchObject({
      client_name: 'Home Assistant',
      redirect_uris: [HOME_ASSISTANT_REDIRECT_URI],
      token_endpoint_auth_method: 'none',
    });
    expect(client?.client_secret).toBeUndefined();
  });

  function authorize(params: Record<string, string>): request.Test {
    return request(app)
      .get('/authorize')
      .query({
        response_type: 'code',
        client_id: HOME_ASSISTANT_CLIENT_ID,
        redirect_uri: HOME_ASSISTANT_REDIRECT_URI,
        ...params,
      });
  }

  it('shows the consent page under its name', async () => {
    const res = await authorize({
      code_challenge: pkcePair().challenge,
      code_challenge_method: 'S256',
    }).expect(200);

    expect(res.text).toContain('Home Assistant');
  });

  it('gets tokens without a client secret', async () => {
    const { verifier, challenge } = pkcePair();
    const page = await openConsent(app, HOME_ASSISTANT_CLIENT_ID, challenge, {
      redirect_uri: HOME_ASSISTANT_REDIRECT_URI,
    });
    const consent = await submitConsent(app, page, { mode: 'create', confirm: 'yes' }).expect(302);
    const token = await request(app)
      .post('/token')
      .type('form')
      .send({
        grant_type: 'authorization_code',
        client_id: HOME_ASSISTANT_CLIENT_ID,
        code: codeFromRedirect(consent.headers['location'] ?? ''),
        code_verifier: verifier,
        redirect_uri: HOME_ASSISTANT_REDIRECT_URI,
      })
      .expect(200);

    expect(token.body).toMatchObject({ token_type: 'Bearer' });
  });

  it('accepts no other redirect URI', async () => {
    await authorize({
      redirect_uri: 'https://evil.example/cb',
      code_challenge: pkcePair().challenge,
      code_challenge_method: 'S256',
    }).expect(400);
  });

  it('requires PKCE', async () => {
    const res = await authorize({}).expect(302);

    expect(new URL(res.headers['location'] ?? '').searchParams.get('error')).toBe(
      'invalid_request',
    );
  });
});
