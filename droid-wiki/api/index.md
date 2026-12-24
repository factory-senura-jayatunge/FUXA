# API

FUXA exposes one HTTP API under `/api` (Express) and one Socket.IO channel at `/socket.io`. The Angular client uses REST for configuration, project data, users, recipes, reports and other request-response work, and Socket.IO for live tag values, device status, alarm status, DAQ chart queries and recipe progress.

This page covers how the API is mounted, authenticated and rate limited. The full route table is in [REST endpoints](rest-endpoints.md) and the event catalogue in [Socket.IO events](socket-events.md). For the security model behind the checks, see [Security](../security.md).

## Where the API lives

| Piece | File | Role |
|---|---|---|
| API bootstrap | `server/api/index.js` | Builds the Express sub-app, body parsers, rate limiters, auth middleware, mounts every router, and defines `/api/version`, `/api/settings` and `/api/heartbeat` |
| JWT helper | `server/api/jwt-helper.js` | Holds the signing secret and expiry, issues guest tokens, verifies `x-access-token`, defines the admin groups `[-1, 255]` |
| JWT or API key middleware | `server/api/apikeys/verify-api-or-token.js` | Accepts `x-api-key` or falls through to the JWT check; does nothing when security is off |
| Path guard | `server/api/path-helper.js` | `normalizeRelativePath` and `resolveWithin`, used to keep file paths inside a base folder |
| Routers | `server/api/*/index.js` | One Express app per area: projects, auth, users, apikeys, alarms, plugins, diagnose, daq, scheduler, recipes, scripts, resources, command |
| Reports router | `server/api/reports/reports.service.ts` | TypeScript; compiled by `npx tsc` into `server/dist/reports.service.js`, which `server/api/index.js` requires |
| OpenAPI document | `server/docs/openapi.yaml` | Served by Swagger UI when enabled |
| Socket.IO handlers | `server/runtime/index.js` | `io.on('connection', ...)` and all per-socket handlers |
| Event names | `server/runtime/events.js` | `IoEventTypes` enum shared by the server code |

`server/main.js` creates the HTTP (or HTTPS) server, the Socket.IO server and the main Express app. After `FUXA.start()` resolves, it mounts the API sub-app with `app.use(BASE_PATH + '/', FUXA.httpApi)`, where `server/fuxa.js` exposes `api.apiApp` as `httpApi`. The API is only created when `settings.disableServer !== false`.

## Request pipeline

```mermaid
graph LR
    C[Client or script] --> CORS[allowCrossDomain in server/main.js]
    CORS --> BP[body-parser json and urlencoded]
    BP --> AL[authLimiter: signin and refresh]
    AL --> GL[limiter: all other /api routes]
    GL --> R[Router route]
    R --> MW[verifyApiOrToken]
    MW --> VG[verifyGroups permission]
    VG --> RT[runtime service]
```

1. `allowCrossDomain` in `server/main.js` echoes the `Origin` header when it matches `settings.allowedOrigins` (wildcards such as `http://192.168.*` are turned into regular expressions) and allows the headers `x-access-token`, `x-auth-user`, `Origin`, `Content-Type`, `Accept`, `Skip-Auth` and `Skip-Error`. `Access-Control-Allow-Credentials` is only sent when `enableRefreshCookieAuth` or `nodeRedEnabled` is on.
2. Body size is capped by `settings.apiMaxLength` (default `100mb`). Oversized bodies get a 413 JSON error from the error handler in `server/api/index.js`.
3. Each protected route passes through `authMiddleware` (`verifyApiOrToken(runtime)`), then calls `verifyGroups(req)` to turn the request identity into a permission value, and finally calls a runtime service such as `runtime.project`, `runtime.alarmsMgr` or `runtime.recipeService`.
4. HTTP request logging uses morgan at `settings.logApiLevel` (`tiny` in `server/settings.default.js`; `none` disables it). `server/main.js` also appends 4xx/5xx requests to `_logs/api.log`.

## Authentication

Authentication only applies when `secureEnabled` is true. With security off, `verifyApiOrToken` calls `next()` immediately and `verifyGroups` returns `-1` (admin) for every request, so every route behaves as if called by an administrator.

With security on, a request is identified in this order:

| Credential | Header | Result |
|---|---|---|
| API key | `x-api-key` | Looked up in `runtime.apiKeys.getApiKeys()`; must match `key`, not have `enabled === false`, and not be past `expires`. A match sets `req.apiKey` and grants admin (`verifyGroups` returns `-1`). A non-matching key returns 401 `Invalid API Key` |
| JWT | `x-access-token` | Verified with the server secret. On success `req.userId`, `req.userGroups` and `req.isAuthenticated = true` are set from the token |
| None or invalid JWT | (none) | `verifyToken` signs a guest token internally; an invalid or expired token also becomes `userId = "guest"`, `userGroups = ["guest"]`, `isAuthenticated = false` |

The important consequence is that an expired token does not produce a 401 at the middleware. The request continues as guest and each route decides whether a guest may proceed. The `res.statusCode === 403` checks that many routers start with are therefore never hit by the middleware itself.

Tokens are issued by `POST /api/signin` (bcrypt password check against the users store) and contain `{ id: username, groups }`. They are renewed by `POST /api/heartbeat` with `{ params: true }`, or by `POST /api/refresh` when the refresh cookie flow is enabled. Details are on the [Security](../security.md) page.

### Permission values

`verifyGroups(req)` in `server/api/index.js` returns:

- `-1` when security is off, or when the request used a valid API key.
- The user record from `runtime.users.getUserCache()` when `settings.userRole` is on (role mode) and the user is not `admin`.
- The cached user's `groups` bitmask, or the token's groups for guests, otherwise.
- `null` when an authenticated token names a user that no longer exists.

`authJwt.haveAdminPermission(permission)` is true for `-1` and `255`. Most configuration routes require it. Operator routes (alarms, DAQ, recipes, scheduler, run script) instead pass the permission value to the runtime, which filters by per-item permission through `runtime.checkPermission` and `server/runtime/devices/tag-permission.js`.

## Rate limits

`server/api/index.js` installs two `express-rate-limit` instances before any router:

| Limiter | Applies to | Window setting (default) | Max setting (default) |
|---|---|---|---|
| `authLimiter` | only `/api/signin` and `/api/refresh` | `authRateLimitWindowMs` (5 min) | `authRateLimitMax` (100) |
| `limiter` | every API path except `/api/version` | `apiRateLimitWindowMs` (5 min) | `apiRateLimitMax` (1000) |

Both are keyed by client IP (the library default). The comment in `server/settings.default.js` explains the API limit is "intentionally generous for HMI/SCADA workloads and clients behind the same proxy/NAT". The four settings can be changed through `POST /api/settings`; the limiter objects are created once in `init`, so new values take effect after a server restart.

## Base path and reverse proxies

Set the `BASE_PATH` environment variable (for example `/fuxa`) to run behind a reverse proxy under a sub-path. `server/main.js` then:

- mounts the API at `BASE_PATH + '/'` and Socket.IO at `BASE_PATH + '/socket.io'`;
- rewrites `<base href>` in the served `index.html` in memory and injects `window.__BASE_PATH__`;
- rewrites `/assets/` URLs in served files.

`server/api/auth/index.js` reads the same variable to scope the refresh cookie path to `BASE_PATH + '/api/refresh'`. On the client, `client/src/app/_helpers/endpointapi.ts` derives the base path from `<base href>`, and `client/src/app/_services/hmi.service.ts` builds the Socket.IO path from the same endpoint.

## Swagger

Swagger UI is mounted at `/api-docs` by `mountSwaggerIfEnabled()` in `server/main.js` when `settings.swaggerEnabled` (or the older `settings.swagger`) is true. It loads `server/docs/openapi.yaml` with `yamljs` and serves it with `swagger-ui-express`; if those modules are missing it logs a warning and skips. Note that `/api-docs` is mounted without `BASE_PATH`.

The OpenAPI file declares two security schemes, `AccessToken` (`x-access-token` header) and `ApiKey` (`x-api-key` header). It does not cover every route: the `/api/recipes/*`, `/api/refresh`, `/api/signout`, `/api/project/view/{id}` and `/api/iothttp/test` routes are absent, so treat [REST endpoints](rest-endpoints.md) as the complete list.

## Calling the API from outside

```bash
# Sign in (security enabled)
curl -s -X POST http://localhost:1881/api/signin \
  -H 'Content-Type: application/json' \
  -d '{"username":"admin","password":"<password>"}'

# Read a tag value with an API key created in the editor (API keys page)
curl -s "http://localhost:1881/api/getTagValue?ids=%5B%22<tagId>%22%5D" \
  -H 'x-api-key: <key>'
```

API keys are created in the client under the `apikeys` route (`client/src/app/apikeys/`), which generates a 40-character random key in the browser and stores it through `POST /api/apikeys`.

## Key source files

| File | Why open it |
|---|---|
| `server/api/index.js` | Router order, rate limiters, `verifyGroups`, settings sanitizing |
| `server/api/jwt-helper.js` | Token issue and verification, guest token, admin groups |
| `server/api/apikeys/verify-api-or-token.js` | API key acceptance rules |
| `server/api/auth/index.js` | Sign in, refresh cookie, sign out |
| `server/main.js` | CORS, Socket.IO server options, `BASE_PATH`, Swagger mount |
| `server/docs/openapi.yaml` | Published OpenAPI description |
| `server/runtime/index.js` | Socket.IO connection authentication and handlers |
| `client/src/app/_helpers/auth-interceptor.ts` | Adds `x-access-token` to client HTTP requests |

See also: [Architecture](../overview/architecture.md), [Client services](../client/services.md), [Runtime core](../server/runtime-core.md).
