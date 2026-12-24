# Users and permissions

Active contributors: Umberto Nocelli, ABykiev, dongxuelian2

FUXA has optional security. With `secureEnabled` off, everyone is treated as an administrator. With it on, users sign in for a JSON Web Token (JWT), anonymous visitors get a guest token, and every view item, device, tag, script and scheduler can be limited by user group bits or by named roles.

## Purpose

- Store users (username, full name, bcrypt password, group mask, JSON `info` with roles) and roles.
- Issue and verify JWTs for REST (`x-access-token` header) and socket.io (handshake `token` query).
- Decide for each request or socket which items the user may see (`show`) and use (`enabled`), and which tags they may read and write.
- Accept API keys (`x-api-key`) as an admin credential for machine clients.

[Security](../security.md) covers threats and hardening; this page covers the feature and its code path.

## Directory layout

| Path | What it holds |
|---|---|
| `server/api/jwt-helper.js` | JWT sign and verify, guest token, admin group list `[-1, 255]` |
| `server/api/auth/index.js` | `/api/signin`, `/api/refresh`, `/api/signout` |
| `server/api/users/index.js` | `/api/users` and `/api/roles` (admin only) |
| `server/api/apikeys/verify-api-or-token.js` | Auth middleware used by all routers |
| `server/api/index.js` | `verifyGroups`, `/api/settings`, `/api/heartbeat` |
| `server/runtime/users/index.js`, `server/runtime/users/usrstorage.js` | User manager with in-memory cache; SQLite store (protected path) |
| `server/runtime/index.js` | Socket auth, `getSocketPermission`, `checkPermission` |
| `server/runtime/devices/tag-permission.js` | Tag and device read/write rules (protected path) |
| `client/src/app/users/` | Users list, user edit, roles list, role edit |
| `client/src/app/_services/auth.service.ts`, `client/src/app/auth.guard.ts`, `client/src/app/_helpers/auth-interceptor.ts` | Client session, route guard, token header |

## Key abstractions

| Name | File | Description |
|---|---|---|
| `UserGroups` | `client/src/app/_models/user.ts` | Eight group bits: Viewer 1, Operator 2, Engineer 4, Supervisor 8, Manager 16, F 32, G 64, Administrator 128; `ADMINMASK = [-1, 255]` |
| `Role` | `client/src/app/_models/user.ts` | `id`, `name`, `index`, `description`; a user's role ids sit in `info.roles` |
| Item `permission` | `server/runtime/index.js` (`checkPermission`) | 16-bit mask: bits 0 to 7 grant `enabled`, bits 8 to 15 grant `show`; 0 or empty means everyone |
| Item `permissionRoles` | `server/runtime/index.js` (`checkPermission`) | `{ show: [roleId], enabled: [roleId] }`, used instead of the mask when `settings.userRole` is true |
| `verifyGroups` | `server/api/index.js` | Turns a request into a permission value: admin for API keys or when security is off; the cached user (roles mode) or group mask otherwise |
| `verifyApiOrToken` | `server/api/apikeys/verify-api-or-token.js` | Accepts a valid, enabled, unexpired API key or falls through to `authJwt.verifyToken` |
| `tagPermission` | `server/runtime/devices/tag-permission.js` | `check(userPermission, tagId)` returns `{ read, write }`; device rules can be inherited by tags with `device.permissionTags` |

## How it works

```mermaid
graph TD
    LOGIN[Login dialog] -->|POST /api/signin| AUTH[api/auth]
    AUTH -->|bcrypt compare| USR[runtime.users]
    AUTH -->|JWT id, groups| CLIENT[AuthService sessionStorage]
    CLIENT -->|x-access-token| MW[verifyApiOrToken]
    MW --> VG[verifyGroups]
    VG --> CP[runtime.checkPermission]
    CLIENT -->|socket token query| SOCK[runtime socket handler]
    SOCK --> TP[tag-permission]
    HB[heartbeat] -->|POST /api/heartbeat| API[api/index.js]
```

1. Sign in. `POST /api/signin` looks the user up with `runtime.users.findOne`, compares the bcrypt hash, and returns a token signed with `{ id: username, groups }`. Default lifetime is 60 minutes (`tokenExpiresIn` in `server/api/jwt-helper.js`, overridable in settings). With `enableRefreshCookieAuth`, it also sets an HttpOnly `fuxa_refresh` cookie scoped to `/api/refresh`.
2. Client session. `client/src/app/_services/auth.service.ts` keeps the profile in `sessionStorage` under `currentUser`. `AuthInterceptor` adds `x-access-token` to each request and signs out on HTTP 401 (not 403). `HmiService.initSocket` passes the token in the socket.io query.
3. Guests. A request or socket without a token gets a guest token (`id: "guest"`). A guest can view but `isSocketWriteAuthorized` blocks socket writes unless `secureOnlyEditor` is set.
4. Token renewal. `client/src/app/_services/heartbeat.service.ts` posts to `/api/heartbeat` every 5 minutes; for an authenticated user the server re-reads the user and returns a fresh token, and for a guest it returns a new guest token.
5. Permission checks. Each router calls `verifyGroups(req)` and either `authJwt.haveAdminPermission` (admin-only routes such as users, roles, API keys, plugins, settings) or `runtime.checkPermission(permission, item)` for per-item checks. Socket handlers use `getSocketPermission(socket)` with the same rules.
6. Tags. On `device-values` set, the runtime calls `tagPermission.canWrite`; on subscribe it filters unreadable tags with `getDeniedRead`. REST responses list blocked tags in the `x-fuxa-unauthorized` header, which `client/src/app/_helpers/tag-unauthorized-interceptor.ts` passes to `TagUnauthorizedNotifierService`.
7. Editor routes. `AuthGuard` protects editor routes in `client/src/app/app.routing.ts` (editor, device, users, scripts, reports, and so on). When security is on and the user is not an admin, it opens the login dialog and allows the route only for an admin.

### Groups mode and roles mode

`settings.userRole` switches the model. In groups mode a user has a `groups` mask and items use `permission`. In roles mode the cache entry `{ info: { roles }, groups }` from `runtime.users.getUserCache` is the permission value and items use `permissionRoles`. The `admin` user is always treated by its groups (`-1`). An empty role list on an item means open to all.

### Default account

When the users table is empty, `server/runtime/users/usrstorage.js` creates `admin` with password `123456` and groups `-1`. Change it before enabling security on a reachable host.

## Integration points

- Gauges, scripts, alarms, recipes, scheduler and Node-RED all call `runtime.checkPermission` or `tagPermission`; see [Scheduler](scheduler.md), [Scripts](scripts.md), [Recipes](recipes.md).
- Server code that runs on behalf of a user runs inside `tagPermission.runAsUser`; code without a user context (scheduler jobs, alarm actions, Node-RED) is treated as system and is not limited.
- API keys are managed on [Integrations](integrations.md).
- Settings fields (`secureEnabled`, `secretCode`, `tokenExpiresIn`, `userRole`, `secureOnlyEditor`, `enableRefreshCookieAuth`) are listed on [Configuration](../reference/configuration.md).

## Entry points for modification

- New admin-only route: copy the `verifyGroups` plus `haveAdminPermission` pattern from `server/api/users/index.js`.
- New permission on a view item: store `permission` and `permissionRoles` on the item and check with `runtime.checkPermission(permission, item)` on the server and `AuthService.checkPermission` on the client.
- `checkPermissionEnabled` in `server/runtime/index.js` is exported but not called inside `server/`, and its non-admin, non-role branch reads an undeclared variable `st`; fix it before using it.

## Key source files

| File | Role |
|---|---|
| `server/api/jwt-helper.js` | Token helpers and admin groups |
| `server/api/auth/index.js` | Sign in, refresh, sign out |
| `server/api/users/index.js` | Users and roles REST |
| `server/api/index.js` | `verifyGroups`, heartbeat, settings |
| `server/api/apikeys/verify-api-or-token.js` | API key or JWT middleware |
| `server/runtime/users/index.js` | User manager and cache |
| `server/runtime/index.js` | Socket auth, `checkPermission` |
| `server/runtime/devices/tag-permission.js` | Tag read and write authorization |
| `client/src/app/_services/auth.service.ts` | Client session and permission check |
| `client/src/app/auth.guard.ts` | Editor route guard |
| `client/src/app/_services/heartbeat.service.ts` | Periodic token renewal |
| `client/src/app/users/users.component.ts` | Users page |
| `client/src/app/users/users-roles/users-roles.component.ts` | Roles page |
