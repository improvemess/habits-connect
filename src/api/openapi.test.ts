import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { Validator } from '@seriousme/openapi-schema-validator';
import type { OpenAPIV3_1 } from 'openapi-types';
import { createApp } from '../app.js';
import { createApiRouter, type ApiRouterOptions } from './api-router.js';

function routes(): string[] {
  const url = new URL('http://localhost:3000/mcp');
  const router = createApiRouter({
    deps: {} as ApiRouterOptions['deps'],
    verifier: {} as ApiRouterOptions['verifier'],
    publicBaseUrl: url,
    resourceUrl: url,
    resourceMetadataUrl: url.href,
  });
  return router.stack
    .flatMap(({ route }) =>
      route === undefined
        ? []
        : (route.stack as { method: string }[]).map(
            ({ method }) => `${method} ${route.path.replace(/:(\w+)/g, '{$1}')}`,
          ),
    )
    .filter((r) => r !== 'get /openapi.json');
}

async function spec(): Promise<OpenAPIV3_1.Document> {
  const res = await request(createApp()).get('/api/v1/openapi.json').expect(200);
  return res.body as OpenAPIV3_1.Document;
}

describe('OpenAPI contract', () => {
  it('is a valid OpenAPI 3.1 document, served without a token', async () => {
    const result = await new Validator().validate(
      (await spec()) as unknown as Record<string, unknown>,
    );
    expect(result.errors).toBeUndefined();
    expect(result.valid).toBe(true);
  });

  it('documents exactly the routes of the API', async () => {
    const documented = Object.entries((await spec()).paths ?? {}).flatMap(([path, item]) =>
      Object.keys(item ?? {}).map((method) => `${method} ${path}`),
    );
    expect(documented.sort()).toEqual([...new Set(routes())].sort());
  });

  it('documents what is said about joint habits', async () => {
    const paths = JSON.stringify((await spec()).paths);
    for (const field of ['"joint"', '"jointlyDoneToday"', '"missingMembers"']) {
      expect(paths).toContain(field);
    }
  });
});
