# habits-connect

Multi-tenant service (OAuth) that connects AI assistants over MCP, and other programs over an
HTTP API, to end-to-end encrypted [Improvemess Habits](https://github.com/improvemess/habits)
shares and, if the owner of a habit allows it, asks to record entries in it.

A user connects Claude.ai (or any MCP client) to one public instance via OAuth and adds this
server as a friend in the Habits app. Friends' shares arrive as grants; each user sees only what
was shared with them. Invite links are not supported.

## Documentation

- [User guide](docs/user-guide.md): connect Claude.ai or Claude Code, the connect code, the friends
  link and removing shares.
- [Privacy statement](docs/privacy.md): what is stored, retention and deletion.
- [Deployment](docs/deployment.md): Docker with a persistent volume, reverse proxy, backups,
  secret rotation.
- [Threat model](docs/threat-model.md).
- [The MCP server as a friend](docs/mcp-as-friend.md): link-less sharing with a friends link.

## Architecture and trust model

- `habits-server` stays end-to-end encrypted and blind: it only ever sees ciphertext.
- This server acts like a **friend** of the sharer. It holds the share keys and decrypts a share
  while a request is processed, using
  [`@improvemess/lib-habits-share`](https://github.com/improvemess/lib-habits-share). The operator
  of an instance can therefore read your habits during a request; `habits-server` cannot.
- There is **no user database.** A random 128-bit _connect code_ (shown once) is turned via HKDF
  into a `blobId` and a `blobKey`. The server stores only the `blobId` and the ciphertext of the
  user's share list; the `blobKey` lives only inside the user's OAuth tokens.

## Tools

| Tool                        | Scope                               | Purpose                                                  |
| --------------------------- | ----------------------------------- | -------------------------------------------------------- |
| `habits_share_list`         | `habits-share:read` or `...:manage` | The habits friends share with you, with a status summary |
| `habits_share_get_entries`  | `habits-share:read`                 | The days of one shared habit                             |
| `habits_share_set_entry`    | `habits-share:read` and `...:write` | Ask the owner's phone to record a day of a shared habit  |
| `habits_share_write_status` | `habits-share:read` and `...:write` | Say what became of the entries sent to a shared habit    |
| `habits_share_remove`       | `habits-share:manage`               | Remove a shared habit by share id or exact label         |
| `habits_share_delete_all`   | `habits-share:manage`               | Delete everything shared with you (`confirm: true`)      |

Every tool has a title and `readOnlyHint` / `destructiveHint` annotations, and the server sends
instructions that explain the domain and the usual flow.
There is no tool that adds shares. Open `<PUBLIC_BASE_URL>/friend`, connect the Habits app once
with a friends link and share habits to this server; the grants are redeemed at the start of the
next tool call that reads or manages shares (see [The MCP server as a friend](docs/mcp-as-friend.md)). Keys and reader tokens
are never returned or logged.

### Read tools

Both read tools answer as TSV with a header row and take an optional `fields` array; without it
only a small default set of columns is returned.

- `habits_share_list`: one row per shared habit (default `shareId,label,sharedBy,status,name,currentStatus,currentStreakDays`;
  also `serverHost`, `addedAt` and more). A habit that is revoked or unreachable does not fail the
  list; the text below the table says what to do, naming the friend. With nothing shared the answer
  says how to set it up, with the link to `/friend`. A token with `habits-share:manage` only gets
  what is stored (`shareId,label,sharedBy,serverHost,addedAt`), nothing is decrypted.
- `habits_share_get_entries`: the days of one habit, for questions like "How did Anna do with
  running this week?". `habit` is the habit's name (or part of it), share id or label, `friend`
  narrows it to one friend, `from` / `to` (`YYYY-MM-DD`, inclusive) to a period. If several habits
  match, the candidates are returned; if none, what there is. The answer is a one-row summary with
  `unit`, `target`, `targetType`, `targetUpper` and `frequency` to read the values, plus a table of
  entries (`date,state,value`). Streak and completion rate describe today, not the period. The
  period is applied after decryption; the habits-server does not learn it.

#### Joint habits

A joint habit is done together and only counts as done when every member did it. Both read tools and
both `GET` requests for habits say this about the unit (day, week, month or year) containing today:

| Field              | Type    | Meaning                                                             |
| ------------------ | ------- | ------------------------------------------------------------------- |
| `joint`            | boolean | Done together (`yes` / `no` in the tools).                          |
| `jointlyDoneToday` | boolean | Every member did it. Members with a skip or pause are not expected. |
| `missingMembers`   | integer | Members who have not (yet) done it.                                 |

The last two are absent if the sharer's phone has sent no result, which does not mean that it was
missed. The result is what that phone knows; for goals over a rolling period it is only current after
the phone published it today. `currentStatus`, `todayState` and the entries stay what the sharer
recorded themselves; a day with state `UNKNOWN` has no entry. Member names and fingerprints are never
given out. In the tools the list shows the three columns by default if a habit is a joint one.

### Recording entries

`habits_share_set_entry` works on habits whose owner allows it (column `writable` of the read
tools). Input: `habit`, optional `friend`, `date`, and what fits the habit's `kind`: `done`,
`amount`, `durationMinutes` or `timeOfDay`; `mode` `set` (default) or `add`. The entry is sealed,
signed with the identity of the vault and sent to the habits-server. The answer is `pending`, never
done: the owner's phone decides and applies it at its next sync, usually within 15 minutes. To
retry, pass the `requestId` of the answer again, so nothing is recorded twice. The server cannot
tell what the user asked for; the tool description tells the assistant to act only on the user's
own request.

### Habit card (MCP Apps)

In clients that support [MCP Apps](https://modelcontextprotocol.io/extensions/apps/overview),
`habits_share_get_entries` also shows a card: habit name in its colour, "From &lt;friend>", the
streak and the last five weeks, light and dark. The official list names Claude (web and Desktop),
VS Code GitHub Copilot, Microsoft 365 Copilot, Goose, Postman, MCPJam and Archestra.AI; see the
[client matrix](https://modelcontextprotocol.io/extensions/client-matrix). All other clients get the
same text answer and ignore the card. The card gets names, colour, streak and days, no ids, keys,
tokens or fingerprints, and loads nothing from the network.

## HTTP API

Everything the tools do is also available as JSON below `<PUBLIC_BASE_URL>/api/v1`, for clients
that do not speak MCP. The OpenAPI 3.1 document is served at `/api/v1/openapi.json` (no token
needed).

| Request                                 | Tool                        | Scope              |
| --------------------------------------- | --------------------------- | ------------------ |
| `GET /api/v1/me`                        | (none)                      | any                |
| `GET /api/v1/habits`                    | `habits_share_list`         | `read` or `manage` |
| `GET /api/v1/habits/{shareId}/entries`  | `habits_share_get_entries`  | `read`             |
| `POST /api/v1/habits/{shareId}/entries` | `habits_share_set_entry`    | `read` and `write` |
| `GET /api/v1/habits/{shareId}/writes`   | `habits_share_write_status` | `read` and `write` |
| `DELETE /api/v1/habits/{shareId}`       | `habits_share_remove`       | `manage`           |
| `DELETE /api/v1/habits`                 | `habits_share_delete_all`   | `manage`           |

Both `GET` requests for habits take `today=YYYY-MM-DD`, the caller's current day, for streak and
completion rate (default: the UTC date). The list also has `target`, `targetType`, `targetUpper`,
`todayState` and `todayValue`.

Scopes are written without their prefix `habits-share:`. Habits are addressed by `shareId` only.

```bash
curl -H "Authorization: Bearer $ACCESS_TOKEN" https://habits-connect.example.com/api/v1/habits
```

- **Account:** `/me` answers `{"accountId": "..."}`, the same for every token of one connect code, so
  that a client can tell accounts apart.
- **Tokens** are those of the [OAuth flow](#oauth-flow) below, the same as for MCP (their resource
  is `<PUBLIC_BASE_URL>/mcp`). There are no API keys.
- **Errors** are `{"error": "<code>", "message": "<text>"}`; the codes are in the OpenAPI document.
- **Writing** answers `202` with `status: "pending"`: the owner's phone decides later. After
  `not_confirmed`, retry with the returned `requestId`.
- **Limit:** 300 requests per 15 minutes and IP. Every list call asks the habits-servers.

## Security

Outbound requests to share servers are guarded against SSRF (https only, no private or metadata
addresses, validated redirects, pinned connections, timeout and size cap). Set
`ALLOWED_SHARE_HOSTS` (comma-separated host names, `*.example.com` allowed; empty = any public
host) to restrict an instance to known habits-servers. See the
[threat model](docs/threat-model.md) for assets, actors, mitigations and residual risks.

### Limits, privacy and data deletion

- A vault holds at most `MAX_SHARES_PER_BLOB` shares (default 50) and `MAX_BLOB_BYTES` bytes
  (default 131072). Caps are checked before a grant is redeemed.
- **Delete your data:** call the `habits_share_delete_all` tool with `confirm: true`, or sign in on
  `/friend` and use "Delete all my data" (a warning and a confirmation checkbox guard it).
  The vault file with all share keys and reader tokens is removed; existing tokens then simply see
  an empty list. This cannot be undone. If this server is registered as a friend on a
  habits-server, the friendships and the device key are removed there first (best effort; the
  response says what is left).
- **Retention:** a vault that has not been used (listing, reading, adding or removing shares) for
  `BLOB_RETENTION_DAYS` days (default 365; `0` disables) is deleted automatically. The cleanup runs
  at startup and every `CLEANUP_INTERVAL_HOURS` hours (default 24) and logs only a count. It
  cannot deregister a friend identity (it has no key); habits-server expires unused identities
  after 12 months, which is why the default is 365 days.
- OAuth clients are not capped: registration is stateless (the `client_id` is an encrypted token),
  so it stores nothing; `/register` is rate limited per IP. See the
  [threat model](docs/threat-model.md).

## OAuth flow

The MCP endpoint `/mcp` (Streamable HTTP, stateless) is protected by OAuth 2.1 with PKCE (S256
only):

1. An MCP client discovers `/.well-known/oauth-protected-resource/mcp` and
   `/.well-known/oauth-authorization-server`, and registers itself at `/register` (Dynamic Client
   Registration).
2. It sends the user to `/authorize`. The consent page lets the user _create a new connect code_
   (shown once, with a required "I stored it" confirmation) or _enter an existing one_. The code is
   never stored, logged or put into a URL; it is turned via HKDF into `blobId` + `blobKey`.
3. The client exchanges the authorization code at `/token` and later refreshes tokens
   (`refresh_token` grant; every exchange issues a new pair).

Scopes: `habits-share:read`, `habits-share:manage` and `habits-share:write` (recording entries).
When none is requested, `read` and `manage` are granted. `write` is never part of that default: a
client has to request it (next to another scope) and the user has to tick its own box on the
consent page. A refresh cannot add it, so existing connections have to connect again. Only
`habits_share_set_entry` uses it.

Design notes:

- **Home Assistant.** It cannot register itself, so there is one fixed public client:
  `client_id=home-assistant`, PKCE (S256), no secret, and only the redirect URI
  `https://my.home-assistant.io/redirect/oauth`.
- **Stateless clients.** The `client_id` is an encrypted token carrying the registered redirect URIs
  and name, so there is no client table. Redirect URIs must be `https` or `http` on a loopback host,
  at most 5 per client. All clients are public (PKCE, no secret).
- **Tokens.** Access (1 hour) and refresh (30 days) tokens are encrypted JWTs (JWE `dir`/`A256GCM`,
  key derived from `JWT_SECRET` via HKDF, one key per token kind) carrying `blobId`, `blobKey`,
  client id and scopes. There is no server-side token state, hence no revocation list: a refresh
  token stays valid until it expires; rotating `JWT_SECRET` invalidates everything.
- **Authorization codes** live in memory only (5 minutes, single use, bound to client, redirect URI
  and PKCE challenge) because they carry the `blobKey`. A restart drops pending logins.
- **Consent page.** Server-rendered HTML with one small script (the copy button), a per-response
  CSP nonce, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, and CSRF protection (double
  submit: a `SameSite=Strict` cookie must match the nonce inside the encrypted request token;
  submits from another origin are refused). Allowing also starts the web session of `/friend` (see
  the [threat model](docs/threat-model.md)). `/authorize`,
  `/authorize/consent`, `/token` and `/register` are rate limited. Access logs omit query strings.
- A wrong or malformed connect code always yields the same generic error; the vault is not
  consulted, so the page never reveals whether a vault exists.

## The web page

All pages share one design (light and dark after the system setting, usable from 320 px) and come
in English or German, chosen from `Accept-Language`. They load nothing external; styles and
scripts carry the CSP nonce.

`<PUBLIC_BASE_URL>/friend` is the only web page besides the OAuth consent page. It leads a new user
through adding the assistant in the app (friend link and QR code), comparing emojis and
sharing a habit; later it shows friends with the habits they share, removes them and deletes all
your data. It checks for new requests and habits while it is visible.

- **Sign in** with the connect code. The server derives the vault and sets a session: an encrypted
  JWE (own HKDF key) with `blobId` and `blobKey` in an `HttpOnly`, `SameSite=Strict` cookie (over
  https `Secure` and `__Host-` prefixed), valid 15 minutes and renewed while the page is used, for
  at most one hour. Wrong or malformed codes give the identical
  generic error; the vault is not consulted.
- **CSRF.** `SameSite=Strict` cookie, JSON-only bodies (no CORS headers are sent, so cross-site
  pages cannot send them) and a double-submit `X-CSRF-Token` header that must equal the nonce
  inside the session.
- **Headers.** CSP with nonce and no `unsafe-inline` (`default-src 'none'`, `connect-src 'self'`,
  `frame-ancestors 'none'`), `Referrer-Policy: no-referrer`, `Cache-Control: no-store`,
  `X-Frame-Options: DENY`. Login (10 per 15 minutes), write requests (30), the
  inbox check (30) and reads (120) are rate limited.
- **API** (`/shares/api/*`): `POST login`, `POST logout`, `GET session`,
  `POST session/extend`, `POST inbox` (fetches newly shared habits, throttled per vault like the
  tools), `GET shares`, `DELETE shares/:shareId`, `DELETE blob` (body `{"confirm": true}`; deletes the whole vault and
  ends the session) and the `friend/*` endpoints. The list shows habit name, friend,
  server host and date, never keys or tokens. Habit names are encrypted, so they are read from the
  habits-server while the list is requested.

## Configuration

Copy `.env.example` to `.env`.

| Variable                 | Required | Description                                                                            |
| ------------------------ | -------- | -------------------------------------------------------------------------------------- |
| `JWT_SECRET`             | yes      | Source of the key that encrypts all tokens (HKDF)                                      |
| `PUBLIC_BASE_URL`        | yes      | Public origin, e.g. `https://habits-connect.example.com` (https, or http on localhost) |
| `DATA_DIR`               | no       | Directory for the encrypted vault files (default `./data`)                             |
| `PORT`                   | no       | Listen port (default `3000`)                                                           |
| `TRUST_PROXY`            | no       | Number of reverse proxies in front (default `0`), for per-client rate limits           |
| `ALLOWED_SHARE_HOSTS`    | no       | Comma-separated habits-server hosts that may be contacted (empty = any public host)    |
| `MAX_SHARES_PER_BLOB`    | no       | Most shares per vault (default `50`)                                                   |
| `MAX_BLOB_BYTES`         | no       | Largest sealed vault in bytes (default `131072`)                                       |
| `BLOB_RETENTION_DAYS`    | no       | Delete vaults unused this many days (default `365`, `0` disables)                      |
| `CLEANUP_INTERVAL_HOURS` | no       | Hours between cleanup runs (default `24`)                                              |
| `INBOX_THROTTLE_SECONDS` | no       | Minimum seconds between two inbox runs per vault (default `60`)                        |
| `DEFAULT_HABITS_SERVER`  | no       | habits-server pre-filled on `/friend` (default `https://share.habits.improvemess.com`) |

The Docker image sets `DATA_DIR=/data` and declares it a volume; see [Deployment](docs/deployment.md).

## Development

```bash
npm ci
npm run dev    # run with tsx
npm test       # build + tests with coverage (80% threshold)
npm run lint
```

Requires Node 22 or newer. `@improvemess/lib-habits-share` is published to GitHub Packages, so
`npm ci` needs `NODE_AUTH_TOKEN` set to a token with `read:packages`.

Pull request titles follow [Conventional Commits](https://www.conventionalcommits.org/) and drive
`semantic-release` on `main`; never bump versions by hand. A release builds and pushes
`ghcr.io/improvemess/habits-connect`.
