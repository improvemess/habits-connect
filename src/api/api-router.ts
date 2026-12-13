import { Router } from 'express';
import { requireBearerAuth } from '@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js';
import type { OAuthTokenVerifier } from '@modelcontextprotocol/sdk/server/auth/provider.js';
import { rateLimit } from 'express-rate-limit';
import { addAccountRoute } from './account-route.js';
import { openApiDocument } from './openapi.js';
import { addReadRoutes } from './read-routes.js';
import { addRemoveRoutes } from './remove-routes.js';
import type { ApiDeps } from './shared-habit.js';
import { addWriteRoutes } from './write-routes.js';

export interface ApiRouterOptions {
  deps: ApiDeps;
  publicBaseUrl: URL;
  verifier: OAuthTokenVerifier;
  /** The OAuth resource of the tokens: the MCP endpoint, whose tokens the API shares. */
  resourceUrl: URL;
  resourceMetadataUrl: string;
}

/** Enough to poll every few seconds; every list call also asks the habits-servers. */
const REQUESTS_PER_WINDOW = 300;
const WINDOW_MS = 15 * 60 * 1000;

/** The HTTP API below `/api/v1`: what the MCP tools do, as JSON. */
export function createApiRouter(options: ApiRouterOptions): Router {
  const router = Router();
  router.use(
    rateLimit({
      windowMs: WINDOW_MS,
      limit: REQUESTS_PER_WINDOW,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: 'rate_limited', message: 'Too many requests, try again later.' },
    }),
    (_req, res, next) => {
      res.setHeader('Cache-Control', 'no-store');
      next();
    },
  );
  // Public: it describes the API, nothing of a user.
  const spec = openApiDocument(options.publicBaseUrl);
  router.get('/openapi.json', (_req, res) => {
    res.json(spec);
  });
  router.use(
    requireBearerAuth({
      verifier: options.verifier,
      resourceMetadataUrl: options.resourceMetadataUrl,
      expectedResource: options.resourceUrl,
    }),
  );
  addAccountRoute(router);
  addReadRoutes(router, options.deps);
  addWriteRoutes(router, options.deps);
  addRemoveRoutes(router, options.deps.shares);
  return router;
}
