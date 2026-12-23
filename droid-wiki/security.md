# Security

How FUXA authenticates users, authorizes REST calls, socket messages and tag access, and which settings change that behaviour. Security is off by default (`secureEnabled` is not set in `server/settings.default.js`); in that mode every caller is treated as an administrator, and `SECURITY.md` declares such deployments out of scope for vulnerability reports.

For the API surface see [API](api/index.md), [REST endpoints](api/rest-endpoints.md) and [Socket.IO events](api/socket-events.md). For how operators see groups and roles in the UI, see [Users and permissions](features/users-and-permissions.md).

## Security settings

Settings come from `_appdata/settings.js` (copied from `server/settings.default.js` on first start) and are overridden by `_appdata/mysettings.json`, which the editor writes through `POST /api/settings`. See [Configuration](reference/configuration.md).

| Setting | Default | Effect |
|---|---|---|
| `secureEnabled` | unset (off) | Turns on JWT authentication, guest handling and all permission checks |
| `secretCode` | unset | JWT signing secret. If security is on and it is empty, `server/main.js` generates a random 32-byte hex secret in memory and warns; tokens then stop working after a restart |
| `tokenExpiresIn` | `'1h'` when security is enabled from `mysettings.json` | Access token lifetime (seconds or `'1h'`, `'1d'` style) |
| `enableRefreshCookieAuth` | `false` | Issues an HttpOnly refresh cookie at sign in |
| `refreshTokenExpiresIn` | `'7d'` | Refresh cookie and token lifetime |
| `secureOnlyEditor` | `false` | With security on, lets unauthenticated sockets write tag values, enable devices and cancel recipes (`isSocketWriteAuthorized` in `server/runtime/index.js`). Editor and admin checks still apply |
| `userRole` | unset | Switches from group bitmasks to named roles for permission checks |
| `allowedOrigins` | localhost, 127.0.0.1, `192.168.*`, `10.*`, `localhost:4200` | CORS allow list for HTTP (Socket.IO itself uses `origin: '*'`) |
| `apiRateLimit*`, `authRateLimit*` | 1000 and 100 requests per 5 minutes | Rate limits, see [API](api/index.md#rate-limits) |
| `nodeRedAuthMode` | `'secure'` | Node-RED editor access, see below |
| `nodeRedUnsafeModules` | `false` | Exposes `child_process` and `net` to Node-RED flows when true |
| `https` | unset | TLS options passed to `https.createServer` |
| `swaggerEnabled` | `false` | Mounts Swagger UI at `/api-docs` |

## Authentication flow

```mermaid
sequenceDiagram
    participant U as Browser
    participant A as /api/signin
    participant M as verifyApiOrToken
    participant H as /api/heartbeat or /api/refresh
    U->>A: username, password
    A->>A: users.findOne, bcrypt.compareSync
    A-->>U: JWT {id, groups} (+ fuxa_refresh cookie)
    U->>M: request with x-access-token
    M->>M: jwt.verify; invalid or missing becomes guest
    U->>H: renew before expiry
    H-->>U: new JWT
```

- **Sign in.** `POST /api/signin` in `server/api/auth/index.js` requires a non-empty `username` (without it, the storage lookup would match every user), compares the password with bcrypt and signs `{ id: username, groups }` with `secretCode`. It emits `access:login` on the runtime event bus.
- **Token transport.** The client's `client/src/app/_helpers/auth-interceptor.ts` adds `x-access-token` to HTTP requests; the socket sends the token in the handshake query.
- **Renewal.** `POST /api/heartbeat` with `params` returns a new token for an authenticated user after re-reading the user from the store (so changed groups take effect). Guests receive `message: 'guest'` and cannot renew.
- **Refresh cookie.** With `enableRefreshCookieAuth`, sign in sets `fuxa_refresh` (HttpOnly, `SameSite=Lax`, `Secure` when `https` is configured, path `BASE_PATH/api/refresh`). `POST /api/refresh` verifies it has `type: 'refresh'`, checks the user still exists, and rotates both tokens. Invalid cookies are cleared.
- **Sign out.** `POST /api/signout` clears `fuxa_refresh` and `nodered_auth` and emits `access:logout`. JWTs are stateless, so an access token stays valid until it expires.
- **Secret changes.** `POST /api/settings` re-initialises `server/api/jwt-helper.js` and the auth router when `secureEnabled`, `secretCode`, `tokenExpiresIn` or the refresh settings change. Enabling security without a secret generates and persists a random one.

The users store (`server/runtime/users/usrstorage.js`, protected) seeds an `admin` account with groups `-1` and the password `123456`. Change it after enabling security.

## Guest access

A request without a token, or with an invalid or expired one, becomes the guest user (`id: 'guest'`, `groups: ['guest']`, `isAuthenticated: false`). `authJwt.getGuestToken()` signs such a token with the same secret. What a guest can do:

- Load the project (`GET /api/project`), sanitized for viewers: recipes and scripts are filtered by permission.
- Read alarms, DAQ history and live values, filtered by per-item permission and tag permission.
- Run scripts whose permission allows the guest's groups.
- Not call any admin route, scheduler write, or recipe route (recipe routes reject guests explicitly).
- Not write tag values over the socket unless `secureOnlyEditor` is on.

Sockets differ from REST here: a bad token on the socket handshake disconnects the socket rather than falling back to guest.

## Groups, roles and permission checks

Two permission models exist, chosen by `settings.userRole`:

| Mode | User carries | Item carries | Check |
|---|---|---|---|
| Groups (default) | `groups` bitmask. Bits from `UserGroups` in `client/src/app/_models/user.ts`: 1 Viewer, 2 Operator, 4 Engineer, 8 Supervisor, 16 Manager, 32 F, 64 G, 128 Administrator | `permission`: 16-bit mask, bits 0-7 enabled (write), bits 8-15 show (read) | `runtime.checkPermission` masks the user groups against the item |
| Roles (`userRole: true`) | `info.roles` list of role ids | `permissionRoles: { show: [], enabled: [] }` | role lists intersect |

Groups `-1` and `255` are administrators (`adminGroups` in `server/api/jwt-helper.js`). The user named `admin` is treated as admin in role mode too. `verifyGroups` in `server/api/index.js` turns a request into one of these values; a valid API key maps to `-1`.

`runtime.checkPermission(userPermission, context, forceUndefined, onlyWithPermission)` in `server/runtime/index.js` returns `{ show, enabled }` and is used by the project sanitizer, scheduler, recipes and alarms. Scripts use `runtime.scriptsMgr.isAuthorised` in `server/runtime/scripts/index.js`, which applies the same rules to a script's `permission` or `permissionRoles`.

## Tag and device permissions

`server/runtime/devices/tag-permission.js` (protected path) adds read and write authorization per tag and per device, using the same `permission` and `permissionRoles` fields as gauges and scripts. Empty values mean full access.

- Device permission applies to device operations (enable, properties). With `device.permissionTags = true` it is also inherited by all tags of the device, and both device and tag rules must pass.
- The module is inactive (every check returns immediately) when security is off or no tag is restricted.
- Reads: on `device-tags-subscribe` the socket gets a read filter (denied set computed once per permission and cached, invalidated by `getVersion()`). Denied values are never sent. REST and `daq-query` return empty arrays for denied tags and report them in the `x-fuxa-unauthorized` header or an `unauthorized` field, which the client shows through `client/src/app/_services/tag-unauthorized-notifier.service.ts`.
- Writes: socket `device-values` `set` calls `canWrite`; failures reply `set-unauthorized`.
- User context: scripts started from `/api/runscript` and recipe download or upload run inside `tagPermission.runAsUser(permission, fn)` (AsyncLocalStorage), so `$getTag`/`$setTag` and the device API check the caller. Code with no user context (scheduler, alarm actions, Node-RED, timers) runs as system and is not limited.

## API keys

API keys (`server/runtime/apikeys/`, stored in `_appdata/apikeys.fuxap.db` by the protected `server/runtime/apikeys/apiKeysStorage.js`) are managed by admins in the API keys page (`client/src/app/apikeys/`). The client generates a 40-character key with `window.crypto.getRandomValues`.

`server/api/apikeys/verify-api-or-token.js` accepts a key from the `x-api-key` header when it matches exactly, is not disabled, and has not passed `expires`. A valid key gets admin rights on every REST route. Keys are compared and stored as plain values, so anyone with read access to the database file can use them. The Node-RED middleware accepts the same keys for the Node-RED editor.

## Rate limiting and input limits

- Two `express-rate-limit` limiters run before all routers (`server/api/index.js`); the order is covered by `server/test/authorization/rateLimiterOrderSecurity.test.js`.
- JSON and form bodies are capped at `apiMaxLength` (default `100mb`).
- DAQ queries are limited to 100 tags and 186 days, on both REST and socket.
- File paths from clients (uploads, log download, report download and removal, widget removal) go through `normalizeRelativePath` and `resolveWithin` in `server/api/path-helper.js`, which reject absolute paths, `..` segments and null bytes.

## Settings disclosure

`GET /api/settings` never returns `secretCode`, `https` (key and certificate material), `smtp.password` or `daqstore.credentials` (`getSanitizedSettings`). Non-admins also lose `smtp.host`, `smtp.port`, `smtp.username`, `daqstore.url`, `daqstore.host` and `daqstore.configurationString` (`getPublicSettings`). On `POST /api/settings`, an empty SMTP password, empty DAQ credentials or a missing `secretCode` keep the stored values, so the editor can save settings it never received in full. Covered by `server/test/authorization/settingsDisclosure.test.js`.

## Scripts

Server scripts are not sandboxed. `server/runtime/scripts/msm.js` concatenates each script's code into a function body and loads it with `Module._compile`, in the server process, with `require('path')` available and system functions (`$getTag`, `$setTag`, `$sendMessage` and others) installed on `global`. Anyone who can save a project (admin) can run arbitrary Node.js code on the server, which `SECURITY.md` lists as an intended capability.

Controls on who may trigger scripts:

- `POST /api/runscript` checks `isAuthorised(script, permission)`; test runs of unsaved code require an authenticated admin when security is on.
- `POST /api/runSysFunction` lets non-admins call only the system functions listed in the project's `clientAccess.scriptSystemFunctions`.
- `GET /api/getTagValue` accepts non-admins only when `sourceScriptName` names a script they may run.

See [Scripts](features/scripts.md).

## Node-RED

When `nodeRedEnabled` is true, `server/integrations/node-red/index.js` mounts Node-RED under `/nodered` and its dashboard under `/dashboard`.

| `nodeRedAuthMode` | Behaviour with `secureEnabled` |
|---|---|
| `secure` (default for new installs; `POST /api/settings` sets it when Node-RED is first enabled) | Editor HTTP routes and the `/nodered/` WebSocket upgrade need an admin JWT (header, `token` query or `nodered_auth` cookie) or a valid API key. Guests and refresh tokens are refused. A `token` query is converted to an HttpOnly `nodered_auth` cookie and stripped from the URL |
| `legacy-open` (applied when an older `mysettings.json` enables Node-RED without a mode) | No authentication on the editor |

The dashboard path is always public. Flows get FUXA helpers through `functionGlobalContext.fuxa` (tags, DAQ, alarms with admin permission `-1`, mail) and common Node.js modules; `child_process` and `net` only with `nodeRedUnsafeModules`. See [Integrations](features/integrations.md).

## Other protections

- `/snapshots` (webcam images) require a non-guest JWT from the `token` query, `x-access-token` header or `fuxa_access` cookie when security is on (`snapshotAuth` in `server/main.js`).
- Users returned by `GET /api/users` have `password` removed.
- Non-admin project responses are sanitized by `_sanitizeProjectForViewer` in `server/api/projects/index.js`; see `server/test/api/projectSensitiveData.test.js` and `server/test/api/projectViewerSanitize.test.js`.

## HTTPS

Set `https` in `_appdata/settings.js` to an options object for `https.createServer` (for example `key` and `cert` read with `fs.readFileSync`). The comment in `server/settings.default.js` still says "NOT SUPPORTED NOW", but `server/main.js` does create an HTTPS server when the option is present, and the refresh and Node-RED cookies are marked `Secure` in that case. Many deployments terminate TLS at a reverse proxy instead and use `BASE_PATH`; see [Deployment](deployment.md).

## Reporting vulnerabilities

`SECURITY.md` asks for private reports to dev@frangoteam.org, supports only the latest stable release, and treats features such as server-side scripting as intended. Reports should target unintended access, privilege escalation, authentication bypass or data exposure with security enabled.

## Tests

Security behaviour is covered by mocha suites in `server/test/authorization/` (JWT lifecycle, heartbeat, run script, scheduler, settings disclosure, socket response scope, path normalization, Node-RED security) and `server/test/api/tagPermissionApi.test.js`. See [Testing](how-to-contribute/testing.md).

## Key source files

| File | Role |
|---|---|
| `server/api/jwt-helper.js` | Secret, token signing, guest token, admin groups |
| `server/api/auth/index.js` | Sign in, refresh cookie, sign out |
| `server/api/apikeys/verify-api-or-token.js` | API key or JWT middleware |
| `server/api/index.js` | `verifyGroups`, rate limits, settings sanitizing |
| `server/runtime/index.js` | Socket authentication, `checkPermission` |
| `server/runtime/devices/tag-permission.js` | Tag and device read and write rules (protected) |
| `server/runtime/scripts/msm.js` | Script loading in process |
| `server/integrations/node-red/index.js` | Node-RED auth middleware and WebSocket guard |
| `server/main.js` | Secret fallback, CORS, HTTPS, snapshot auth |
| `SECURITY.md` | Disclosure policy and scope |
