# Recipes

Active contributors: Umberto Nocelli, REVANTH MEDA, Jordi

A recipe is a named list of tag values that FUXA writes to the PLC in one step (download) or reads back from the PLC and saves (upload). Plant staff use it for product changeovers: pick the recipe for the next product, download it, watch each tag succeed or fail.

## Purpose

Recipes let an engineer define, once, which tags make up a machine setup, and let operators keep many value sets for that setup. FUXA splits the two:

- A **recipe type** (template) is project data: name, description, permissions and the list of entries (`tagId`, `tagName`, `tagType`, default `value`). Only administrators can create, import or delete types when security is on.
- A **recipe instance** has a `typeId` that points at its type and stores its own values. Instances live in a separate runtime SQLite database, so operators can add and change them without editing the project.

The screen-level walkthrough (recipe list page and the recipe widget on a view) is in [Operator screens](operator-screens.md).

## Directory layout

```
client/src/app/recipes/
  recipe-list/        # /recipes page: list types, download, upload, import, export
  recipe-editor/      # dialog to edit a recipe type and pick tags
  recipe-progress/    # per-entry progress dialog with cancel
client/src/app/gauges/controls/html-recipe/
  html-recipe.component.ts      # recipe widget placed on a view (instances)
  html-recipe-new-dialog/       # "new instance" dialog
  recipe-property/              # editor property panel for the widget
client/src/app/_services/recipe.service.ts   # REST client for /api/recipes
client/src/app/_models/recipe.ts             # Recipe, RecipeEntry, progress event types
server/api/recipes/index.js                  # REST router, validation, auth, import/export
server/runtime/recipes/
  recipe-service.js   # download/upload/cancel with type coercion and progress events
  recipe-utils.js     # merge an instance with its type, list types
  recipe-storage.js   # SQLite store for instances (protected)
```

## Key abstractions

| Name | File | Description |
|---|---|---|
| `Recipe`, `RecipeEntry` | `client/src/app/_models/recipe.ts` | Shape of a type or instance. Ids are `r_` plus 12 hex chars, entry ids `e_` plus 8 hex chars; 1 to 1000 entries. |
| `RecipeProgressEvent`, `RecipeCompleteEvent` | `client/src/app/_models/recipe.ts` | Payloads of the `recipe:*` socket events. |
| `RecipeService` (client) | `client/src/app/_services/recipe.service.ts` | HTTP calls to `/api/recipes/*`; adds a `_ts` query parameter so the browser never gets a 304 that Angular would treat as an error. |
| `downloadRecipe`, `uploadRecipe`, `cancelRecipe` | `server/runtime/recipes/recipe-service.js` | Walk the entries one by one, write or read each tag through `runtime.devices`, emit progress. |
| `coerceValue` | `server/runtime/recipes/recipe-service.js` | Converts a stored value to the tag type (bool, integer family, float family, byte clamped 0..255, string). Empty string becomes `0` or `false` for numeric and bool tags. |
| `mergeInstanceWithTemplate` | `server/runtime/recipes/recipe-utils.js` | Returns the type's entries with the instance's values laid over them by `tagId`, so an instance always follows the current type layout. |
| `_validateRecipeData` | `server/api/recipes/index.js` | Server-side validation of name (max 128), description (max 512), entries and tag types. |

## How it works

### Data storage

Recipe types are saved with `runtime.project.setProjectData(ProjectDataCmdType.SetRecipe, ...)` and end up in the project's recipes table (see [Project store](../server/project.md)). Instances are saved with `runtime.recipeStorage.setRecipeData(id, data)` into `recipes.db` in the server work directory, created by `server/runtime/recipes/recipe-storage.js`. Deleting a type also deletes all its instances (`deleteAllRecipesByType`).

### Download (write values to the PLC)

```mermaid
sequenceDiagram
    participant UI as Recipe list or recipe widget
    participant API as server/api/recipes
    participant SVC as recipe-service.js
    participant DEV as runtime.devices
    participant IO as socket.io
    UI->>API: POST /api/recipes/download {id}
    API->>API: check guest/admin and recipe type permission
    API->>SVC: tagPermission.runAsUser(perm, downloadRecipe(id))
    API-->>UI: 202 started (or 409 if already running)
    loop each entry
        SVC->>IO: recipe:download-progress (writing)
        SVC->>DEV: setTagValue(tagId, coerced value)
        SVC->>IO: recipe:download-progress (success or error)
    end
    SVC->>IO: recipe:download-complete {successCount, errorCount, errors}
    IO-->>UI: hmi.service emits onRecipeDownload* to the progress dialog
```

1. The client calls `RecipeService.downloadRecipe(id)`, which posts to `/api/recipes/download`.
2. The router loads the instance, rejects guests, checks the recipe type's permission for non-admin users (`_authorizeRecipeTypeForData`), refuses empty recipes and recipes already running.
3. It starts `runtime.recipeService.downloadRecipe(id)` inside `tagPermission.runAsUser(...)`, so per-tag write rights from `server/runtime/devices/tag-permission.js` apply to the caller. It waits one microtask so a lost race answers 409 instead of 202.
4. The service merges the instance with its type, then for each entry checks `tagPermission.canWriteInContext`, coerces the value and calls `runtime.devices.setTagValue`. A `null` result counts as a failed write. Failures do not stop the loop; they are collected into `errors`.
5. Each step is broadcast with `runtime.io.emit`. The client side `client/src/app/_services/hmi.service.ts` re-emits the socket events as Angular `EventEmitter`s that `client/src/app/recipes/recipe-progress/recipe-progress.component.ts` and the recipe widget subscribe to.

### Upload (read values from the PLC)

`POST /api/recipes/upload` follows the same path with `uploadRecipe`. Each entry is read with `runtime.devices.getTagValue` after a `tagPermission.canReadInContext` check. The new values are saved with `recipeStorage.setRecipeData` only if the loop finished without a cancel and at least one entry succeeded, so a canceled upload never saves a half-updated recipe.

### Cancel and run ownership

`recipe-service.js` keeps a `runningRecipes` map from recipe id to a generation number. The client sends `recipe:cancel-execution` with `{ recipeId }` (`HmiService.cancelRecipeExecution`); `server/runtime/index.js` checks socket write authorization and calls `cancelRecipe`, which deletes the map entry. The running loop notices before and after each device operation, stops and emits `recipe:cancel-confirmed`. Progress events from an old generation are dropped when a newer run owns the same recipe, so a late event cannot take over a new progress dialog.

### Import and export

`POST /api/recipes/export` (admin only when security is on) returns JSON or CSV with the header `tagId,tagName,tagType,value`. CSV fields starting with `=`, `+`, `-` or `@` get a leading `'` to block spreadsheet formula injection, and `POST /api/recipes/types/import` strips that prefix again. Import accepts JSON or CSV, auto-detects the format, removes a UTF-8 BOM and always creates a new recipe type.

## Integration points

- **Devices**: all PLC access goes through `runtime.devices.setTagValue` and `getTagValue`; see [Device drivers](../server/devices/index.md).
- **Permissions**: recipe types carry `permission` and `permissionRoles` checked with `runtime.checkPermission`; tag-level rights come from `server/runtime/devices/tag-permission.js`. See [Users and permissions](users-and-permissions.md).
- **Views**: the recipe widget (`client/src/app/gauges/controls/html-recipe/html-recipe.component.ts`) is a gauge like any other; see [Views and widgets](views-and-widgets.md).
- **API reference**: endpoints in [REST endpoints](../api/rest-endpoints.md), events in [Socket.IO events](../api/socket-events.md).

## Entry points for modification

- New screen behavior: `client/src/app/recipes/recipe-list/recipe-list.component.ts` or the widget in `client/src/app/gauges/controls/html-recipe/html-recipe.component.ts`.
- New validation or endpoint: `server/api/recipes/index.js`. Accepted tag types come from `INT_TAG_TYPES` and `FLOAT_TAG_TYPES` in `server/runtime/recipes/recipe-service.js`.
- Download or upload behavior: `server/runtime/recipes/recipe-service.js`. The repository's `AGENTS.md` allows changes there but prefers using it as is; `server/runtime/recipes/recipe-storage.js` is a protected path.
- Tests: `server/test/recipes/` (`recipeService.test.js`, `recipesApi.test.js`, `recipeProgressOwnership.test.js`, `recipeTagPermission.test.js`, `recipeStorage.test.js`).

## Key source files

| File | Role |
|---|---|
| `server/runtime/recipes/recipe-service.js` | Download, upload, cancel, value coercion, progress events |
| `server/runtime/recipes/recipe-utils.js` | Instance and type merge, type listing |
| `server/runtime/recipes/recipe-storage.js` | `recipes.db` instance store (protected) |
| `server/api/recipes/index.js` | REST router for types, instances, download, upload, import, export |
| `server/runtime/index.js` | Initializes recipe storage and service; handles `recipe:cancel-execution` |
| `server/runtime/events.js` | `recipe:*` event names |
| `client/src/app/_services/recipe.service.ts` | Client REST wrapper |
| `client/src/app/_services/hmi.service.ts` | Socket listeners for recipe progress and cancel |
| `client/src/app/recipes/recipe-list/recipe-list.component.ts` | `/recipes` page |
| `client/src/app/recipes/recipe-progress/recipe-progress.component.ts` | Progress dialog |
| `client/src/app/gauges/controls/html-recipe/html-recipe.component.ts` | Recipe widget for views |
