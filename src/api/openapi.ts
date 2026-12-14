import { z } from 'zod';
import type { OpenAPIV3_1 } from 'openapi-types';
import { SCOPE_MANAGE, SCOPE_READ, SCOPE_WRITE } from '../oauth/scopes.js';
import {
  accountResponse,
  deleteAllBody,
  deleteAllResponse,
  entriesQuery,
  entriesResponse,
  entryBody,
  habitListResponse,
  habitsQuery,
  removeResponse,
  submitResponse,
  writesResponse,
} from './schemas.js';

function schema(type: z.ZodType, io: 'input' | 'output' = 'output'): OpenAPIV3_1.SchemaObject {
  const json = z.toJSONSchema(type, { io, target: 'draft-2020-12' }) as Record<string, unknown>;
  delete json['$schema'];
  return json as OpenAPIV3_1.SchemaObject;
}

function json(description: string, content: OpenAPIV3_1.SchemaObject): OpenAPIV3_1.ResponseObject {
  return { description, content: { 'application/json': { schema: content } } };
}

const error: OpenAPIV3_1.SchemaObject = {
  type: 'object',
  required: ['error', 'message'],
  properties: {
    error: { type: 'string', description: 'Stable code' },
    message: { type: 'string', description: 'For people' },
    requestId: { type: 'string', description: 'Only with not_confirmed: retry with it' },
  },
};

function errors(codes: Record<string, string>): OpenAPIV3_1.ResponsesObject {
  const all = {
    401: 'invalid_token: missing, invalid or expired access token',
    403: 'insufficient_scope',
    409: 'vault_unreadable',
    429: 'rate_limited',
    ...codes,
  };
  return Object.fromEntries(
    Object.entries(all).map(([status, description]) => [status, json(description, error)]),
  );
}

interface Operation {
  summary: string;
  /** Alternatives; each inner list is needed as a whole. */
  scopes: string[][];
  ok: OpenAPIV3_1.ResponsesObject;
  errors?: Record<string, string>;
  query?: z.ZodObject;
  body?: z.ZodType;
}

const SHARE_ID: OpenAPIV3_1.ParameterObject = {
  name: 'shareId',
  in: 'path',
  required: true,
  schema: { type: 'string' },
};

function operation(path: string, op: Operation): OpenAPIV3_1.OperationObject {
  const query = Object.entries(op.query?.shape ?? {}).map(
    ([name, type]): OpenAPIV3_1.ParameterObject => ({
      name,
      in: 'query',
      required: false,
      schema: schema(type as z.ZodType, 'input') as object,
    }),
  );
  const parameters = [...(path.includes('{shareId}') ? [SHARE_ID] : []), ...query];
  return {
    summary: op.summary,
    security: op.scopes.map((scopes) => ({ oauth: scopes })),
    ...(parameters.length === 0 ? {} : { parameters }),
    ...(op.body === undefined
      ? {}
      : {
          requestBody: {
            required: true,
            content: { 'application/json': { schema: schema(op.body, 'input') } },
          },
        }),
    responses: { ...errors(op.errors ?? {}), ...op.ok },
  } as OpenAPIV3_1.OperationObject;
}

const UNKNOWN = 'unknown_habit';
const UNREADABLE = 'vault_unreadable, revoked or stale_key';

const OPERATIONS: Record<string, Record<string, Operation>> = {
  '/me': {
    get: {
      summary: 'Which account the token belongs to',
      scopes: [[SCOPE_READ], [SCOPE_MANAGE], [SCOPE_WRITE]],
      ok: { 200: json('The account', schema(accountResponse)) },
    },
  },
  '/habits': {
    get: {
      summary:
        'List the habits friends share with you, with a status summary; for joint habits also whether all members did it',
      scopes: [[SCOPE_READ], [SCOPE_MANAGE]],
      query: habitsQuery,
      ok: { 200: json('With the manage scope only, the stored fields', schema(habitListResponse)) },
      errors: { 400: 'bad_request' },
    },
    delete: {
      summary: 'Delete everything shared with you',
      scopes: [[SCOPE_MANAGE]],
      body: deleteAllBody,
      ok: { 200: json('Deleted', schema(deleteAllResponse)) },
      errors: { 400: 'confirmation_required' },
    },
  },
  '/habits/{shareId}': {
    delete: {
      summary: 'Remove one shared habit',
      scopes: [[SCOPE_MANAGE]],
      ok: { 200: json('Removed', schema(removeResponse)) },
      errors: { 404: UNKNOWN },
    },
  },
  '/habits/{shareId}/entries': {
    get: {
      summary:
        'The days of one shared habit, with its unit, target and status summary; for joint habits also whether all members did it',
      scopes: [[SCOPE_READ]],
      query: entriesQuery,
      ok: { 200: json('Days without an item have no entry', schema(entriesResponse)) },
      errors: {
        400: 'bad_request or invalid_range',
        404: UNKNOWN,
        409: UNREADABLE,
        502: 'unreachable',
      },
    },
    post: {
      summary: "Ask the owner's phone to record a day",
      scopes: [[SCOPE_READ, SCOPE_WRITE]],
      body: entryBody,
      ok: {
        202: json('Sent, not recorded yet', schema(submitResponse)),
        200: json('This request was sent before and has been answered', schema(submitResponse)),
      },
      errors: {
        400: 'bad_request, invalid_input or date_out_of_range',
        403: 'insufficient_scope or not_allowed',
        404: UNKNOWN,
        409: `${UNREADABLE}, server_unsupported, kind_unsupported, request_id_conflict, key_rotated, signature_invalid, share_ended, owner_key_changed or identity_gone`,
        502: 'unreachable, or not_confirmed (retry with the returned requestId)',
      },
    },
  },
  '/habits/{shareId}/writes': {
    get: {
      summary: 'What became of the entries sent to a shared habit',
      scopes: [[SCOPE_READ, SCOPE_WRITE]],
      ok: { 200: json('Oldest first', schema(writesResponse)) },
      errors: {
        404: UNKNOWN,
        409: 'vault_unreadable, stale_key, server_unsupported, owner_key_changed or identity_gone',
        502: 'unreachable',
      },
    },
  },
};

/** The OpenAPI 3.1 document of the HTTP API, with schemas from `schemas.ts`. */
export function openApiDocument(publicBaseUrl: URL): OpenAPIV3_1.Document {
  const url = (path: string): string => new URL(path, publicBaseUrl).href;
  const document = {
    openapi: '3.1.0',
    info: {
      title: 'Improvemess Habits shares',
      version: '1',
      description:
        'What the MCP tools do, as JSON. Access tokens come from the OAuth 2.1 flow of this ' +
        'server (authorization code with PKCE, dynamic client registration) and are the same as ' +
        'for MCP: their resource is the MCP endpoint.',
    },
    servers: [{ url: url('/api/v1') }],
    paths: Object.fromEntries(
      Object.entries(OPERATIONS).map(([path, methods]) => [
        path,
        Object.fromEntries(
          Object.entries(methods).map(([method, op]) => [method, operation(path, op)]),
        ),
      ]),
    ),
    components: {
      securitySchemes: {
        oauth: {
          type: 'oauth2',
          flows: {
            authorizationCode: {
              authorizationUrl: url('/authorize'),
              tokenUrl: url('/token'),
              scopes: {
                [SCOPE_READ]: 'Read shared habits and accept newly shared ones',
                [SCOPE_MANAGE]: 'Remove shared habits',
                [SCOPE_WRITE]: 'Record entries where the owner allows it',
              },
            },
          },
        },
      },
    },
  };
  // openapi-types mixes 3.0 and 3.1 schema types here; the contract test validates the document.
  return document as unknown as OpenAPIV3_1.Document;
}
