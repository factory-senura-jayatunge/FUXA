# Editor

Active contributors: Umberto Nocelli, Mauro Alexandre, Veikko Jääskeläinen

The editor (`client/src/app/editor/`, route `/editor`) is where an engineer draws views and binds widgets to tags. SVG views are drawn with a prebuilt, minified svg-edit fork that runs as global scripts; card and map views use Angular components. Every change is saved per view to the server through `ProjectService.setView`.

## Purpose

- Create, clone, import, rename and delete views of three types (`ViewType` in `client/src/app/_models/hmi.ts`: `svg`, `cards`, `maps`).
- Place shapes and controls, then open a property dialog to bind tags, events and actions for each one ([Gauges](gauges.md)).
- Edit project-wide settings: layout and navigation (`layout-property/`), charts (`chart-config/`), graphs (`graph-config/`), app settings (`app-settings/`), client script access (`client-script-access/`).
- Launch a test run in the lab (`/lab`) with the tester panel.

What the operator later sees is covered in [Views and widgets](../features/views-and-widgets.md) and [View renderer](fuxa-view.md).

## Directory layout

| Path | Contents |
|---|---|
| `client/src/app/editor/editor.component.ts` | `EditorComponent` (about 1,800 lines): svg-edit bootstrap, view list, selection, colors, gauge dialogs, save. |
| `client/src/app/editor/editor.component.html` | Left panels (views, general controls, shapes groups), SVG work area, cards and maps editors, side panel for chart/graph/iframe properties. |
| `client/src/app/editor/editor-views-list/` | View list with add, clone, rename, export and delete. |
| `client/src/app/editor/view-property/` | View size, background, type and view events dialog. |
| `client/src/app/editor/layout-property/` | Navigation menu and header layout dialog, with menu and header item sub-dialogs. |
| `client/src/app/editor/card-config/` | Card properties for card views. |
| `client/src/app/editor/chart-config/`, `client/src/app/editor/graph-config/` | Chart line and graph source definitions shared by chart and graph widgets. |
| `client/src/app/editor/svg-selector/` | Searchable list of named SVG elements in the current view. |
| `client/src/app/editor/tags-ids-config/` | Dialog to remap tag ids of selected widgets. |
| `client/src/app/editor/setup/`, `client/src/app/editor/app-settings/` | Setup menu and server settings dialog. |
| `client/src/app/editor/onboarding-wizard/` | First-run wizard opened when settings are loaded. |
| `client/src/assets/lib/svgeditor/` | svg-edit build: `fuxa-editor.min.js`, `extensions/ext-bundle.min.js`, `shapes/*.js`, jQuery and jQuery UI. |
| `client/src/app/resources/lib-widgets/`, `client/src/app/resources/lib-images/` | SVG widget and image libraries offered in the editor. |

## Key abstractions

| Name | File | Description |
|---|---|---|
| `EditorComponent` | `client/src/app/editor/editor.component.ts` | Hosts the work area, owns `currentView`, `hmi`, `editorMode` and `gaugesRef`. |
| `EditorModeType` | `client/src/app/editor/editor.component.ts` | `SVG`, `CARDS` or `MAPS`, derived from the selected view's type. |
| `window.svgEditor` | `client/src/assets/lib/svgeditor/fuxa-editor.min.js` | Global editor API: `setSvgString`, `getSvgString`, `setDocProperty`, `getSelectedElements`, `clickToSetMode`, `renameSvgExtensionId`, `getShapes`. |
| `mysvgeditor.initSvgEditor` | `client/src/assets/lib/svgeditor/fuxa-editor.min.js` | Initializer that takes jQuery and callbacks for selection, extension load, color change and more. |
| Shape libraries | `client/src/assets/lib/svgeditor/shapes/` | `shapes.js`, `proc-shapes.js`, `proc-pumps-shapes.js`, `ape-shapes.js` and others, grouped in the left panel. |
| `View` | `client/src/app/_models/hmi.ts` | `id`, `name`, `profile`, `items` (gauge settings by element id), `variables`, `svgcontent`, `type`, `property`. |
| `GaugesManager` | `client/src/app/gauges/gauges.component.ts` | Creates settings for a new element and initializes controls in the work area. |
| `SaveMode` | `client/src/app/_services/project.service.ts` | `Current`, `Save`, `SaveAs`; emitted by `ProjectService.saveProject` and handled in `EditorComponent.ngOnInit`. |

## How it works

### Loading svg-edit

`client/src/index.html` loads jQuery, jQuery UI, `ext-bundle.min.js`, `fuxa-editor.min.js` and `shapes/shapes.js` as plain scripts, so they exist before Angular starts. `EditorComponent` declares the globals (`mysvgeditor`, `mysvgcanvas`, `mydraw`, `myselect`, `mysvgutils`, `mybrowser`, `mypathseg`) and in `myInit()` calls each `init...` function, then `mysvgeditor.initSvgEditor($, ...callbacks)`, then `svgEditor.init()`. The callbacks bring selection changes, color changes, copy and paste, removed elements and added gauges back into Angular. There is no unminified svg-edit source in this repository; changes to editor internals mean replacing the minified bundle.

### Editing and saving a view

```mermaid
sequenceDiagram
    participant U as Engineer
    participant E as EditorComponent
    participant S as window.svgEditor
    participant G as GaugesManager
    participant P as ProjectService
    U->>E: select view
    E->>P: setView(previous view)
    E->>S: setDocProperty + setSvgString(view.svgcontent)
    E->>G: initElementAdded for each item
    U->>S: draw control (mode svg-ext-...)
    S-->>E: selection callback
    U->>E: double-click to edit
    E->>E: openEditGauge (property dialog)
    E->>E: currentView.items[id] = settings
    E->>P: setView(currentView)
    P->>P: POST /api/projectData {cmd: set-view}
```

1. On `ngAfterViewInit` the editor reads the HMI from `ProjectService`. If any view is still lazy, it calls `projectService.reload(true)` to fetch the full project first; `loadHmi()` then selects the last edited view (remembered in `localStorage` key `@frango.webeditor.currentview`) or the first one.
2. `onSelectView(view)` stores the outgoing view's content, saves it, sets `editorMode` from the view type and calls `loadView`. For SVG views `loadView` calls `svgEditor.setDocProperty` and `setSvgString`, creating an empty `<svg>` with a `Layer 1` group when `svgcontent` is empty. After 500 ms it re-initializes every gauge in `view.items` with `checkGaugeAdded`, then resets the undo stack. Card views are handed to `app-cards-view` and map views to the maps view.
3. Selecting a tool calls `svgEditor.clickToSetMode(mode)`. Controls are svg-edit extensions whose element ids and types start with the gauge `TypeTag` (for example `svg-ext-value`). When an element is selected, `getGaugeSettings` returns the existing entry in `currentView.items` or asks `GaugesManager.createSettings` for a new one.
4. `openEditGauge(settings, callback)` picks the dialog from `GaugesManager.getEditDialogTypeToUse(type)`. Charts, graphs and iframes open in the side panel; other types open a Material dialog (`GaugePropertyComponent`, `BagPropertyComponent`, and the per-control property dialogs). On OK the settings are written to `currentView.items[id]` and the view is saved.
5. `onSaveProject()` sets `currentView.svgcontent` from `getContent()` (`svgEditor.getSvgString()` for SVG views, `cardsview.getContent()` for card views) and calls `projectService.setView`. It runs on view switch, on dialog close, on `ngOnDestroy`, on the save menu (`SaveMode`), and before opening the lab.
6. `ProjectService.setView` posts `{cmd: 'set-view', data: view}` to `/api/projectData`; the server stores it in the project database ([Project store](../server/project.md)).

Cloning a view uses `svgEditor.renameSvgExtensionId` and `renameAllSvgExtensionId` so the copy gets new element ids; importing reads a view JSON file, checks it with `projectService.verifyView`, and renames it if the name exists.

## Integration points

- [Client services](services.md): `ProjectService` for views, devices, charts, graphs, scripts and texts; `HmiService` for device browsing in property dialogs.
- [Gauges](gauges.md): every control and shape on the canvas is a gauge type with its own property dialog.
- `client/src/app/lab/lab.component.ts`: opened by `onStartCurrent()` in a new window, renders the saved views and lets the tester force tag values.
- `client/src/app/resources/lib-widgets/lib-widgets.service.ts`: emits the selected SVG widget; the editor fetches it, caches it in `localStorage` and switches to `own_ctrl-image` mode.

## Entry points for modification

- New view-level setting: `client/src/app/editor/view-property/` and the `View`/`DocProfile` classes in `client/src/app/_models/hmi.ts`.
- New control in the toolbar: add the gauge component (see [Gauges](gauges.md)), then the button in `client/src/app/editor/editor.component.html` that calls `setMode('<TypeTag suffix>')`.
- Navigation and header options: `client/src/app/editor/layout-property/` and `LayoutSettings` in `client/src/app/_models/hmi.ts`.
- New shape group: add a shapes file under `client/src/assets/lib/svgeditor/shapes/` and load it from `client/src/index.html`.

## Key source files

| File | Role |
|---|---|
| `client/src/app/editor/editor.component.ts` | Editor logic and save path. |
| `client/src/app/editor/editor.component.html` | Editor layout and toolbars. |
| `client/src/index.html` | Loads svg-edit and shape scripts. |
| `client/src/assets/lib/svgeditor/fuxa-editor.min.js` | Minified svg-edit fork (about 290 KB). |
| `client/src/assets/lib/svgeditor/extensions/ext-bundle.min.js` | svg-edit extensions registered with `svgEditor.addExtension`: FUXA controls (`value`, `html_button`, `html_chart`, `pipe`, `own_ctrl` and more) plus Connector, Markers and eyedropper. |
| `client/src/app/editor/layout-property/layout-property.component.ts` | Layout and navigation dialog. |
| `client/src/app/editor/view-property/view-property.component.ts` | View property dialog. |
| `client/src/app/_services/project.service.ts` | `setView`, `removeView`, `saveProject`. |
