# Views and widgets

Active contributors: Umberto Nocelli, REVANTH MEDA, Veikko Jääskeläinen

A view is one HMI page: an SVG drawing plus a dictionary of widget settings that tie parts of the drawing to tags, events and actions. Engineers draw views in the editor; at runtime the view renderer loads the SVG, attaches each widget, subscribes to its tags and animates it as values arrive over socket.io. This page traces that path; the component internals are in [Gauges](../client/gauges.md), [View renderer](../client/fuxa-view.md) and [Editor](../client/editor.md).

## Purpose

Views and widgets are how FUXA turns device data into screens. A widget (called a gauge in the code) can show a value, change color or visibility on ranges, move or rotate, write a value on click, open another view or dialog, or run a script. Larger controls (chart, graph, table, recipe, scheduler, video, iframe) are Angular components placed inside the SVG. For how operators move between views, see [Operator screens](operator-screens.md).

## Directory layout

```
client/src/app/_models/hmi.ts            # Hmi, View, GaugeSettings, GaugeProperty, GaugeEvent, GaugeAction
client/src/app/editor/                   # SVG editor page (route /editor), view and layout dialogs
client/src/assets/lib/svgeditor/         # bundled svg-edit based drawing engine and shape libraries
client/src/app/gauges/
  gauges.component.ts                    # GaugesManager: registry, init, bind, processValue dispatch
  gauge-base/                            # GaugeBaseComponent shared by all gauges
  gauge-property/                        # property dialogs: tag binding, ranges, events, actions, permissions
  controls/                              # value, html-input, html-button, html-select, html-switch, slider,
                                         # gauge-progress, gauge-semaphore, html-bag, pipe, panel, html-image,
                                         # html-iframe, html-video, html-chart, html-graph, html-table,
                                         # html-scheduler, html-recipe
  shapes/                                # generic shapes, proc-eng and ape-shapes libraries
client/src/app/fuxa-view/                # FuxaViewComponent: renders a view and handles widget events
client/src/app/home/                     # runtime shell (routes /, /home, /home/:viewName)
client/src/app/view/                     # standalone view page (route /view?name=...)
client/src/app/cards-view/               # views of type "cards"
server/runtime/index.js                  # device-values and device-tags-subscribe socket handling
```

## Key abstractions

| Name | File | Description |
|---|---|---|
| `View` | `client/src/app/_models/hmi.ts` | `id`, `name`, `profile` (size, background), `items` (widget settings by id), `variables`, `svgcontent`, `type` (`svg`, `cards`, `maps`), `property.events` (on open, on close). |
| `GaugeSettings` | `client/src/app/_models/hmi.ts` | One widget instance: `id`, `type` (for example `svg-ext-value`), `name`, `property`, `hide`, `lock`. |
| `GaugeProperty` | `client/src/app/_models/hmi.ts` | Tag binding (`variableId`, `bitmask`), `ranges`, `events`, `actions`, `permission`/`permissionRoles`, `options`, optional `buttonAction` (toggle, press, set). |
| `GaugeEventType`, `GaugeEventActionType` | `client/src/app/_models/hmi.ts` | Triggers (click, mousedown, enter, onLoad...) and what they do (open page, dialog, card, iframe, set or toggle a value, run a script, close). |
| `GaugeActionsType` | `client/src/app/_models/hmi.ts` | Value-driven animations: hide, show, blink, color, rotate, move, move by tags, load image, and more. |
| `GaugesManager` | `client/src/app/gauges/gauges.component.ts` | `static Gauges` lists every widget class. `initElementAdded` creates Angular controls, `bindGauge` wires events and signals, `processValue` dispatches a new value to the right class. |
| Widget classes | `client/src/app/gauges/controls/*/` | Each has a `TypeTag`, `getSignals`, `getActions` and a static `processValue(ga, svgele, sig, gaugeStatus)`. |
| `FuxaViewComponent` | `client/src/app/fuxa-view/fuxa-view.component.ts` | Injects `svgcontent` into the DOM, initializes each item, subscribes to its tags, runs event actions. |
| `HmiService` | `client/src/app/_services/hmi.service.ts` | Socket.io client: `viewsTagsSubscribe`, `putSignalValue`, `onVariableChanged`. |

## How it works

```mermaid
sequenceDiagram
    participant ED as Editor (/editor)
    participant PRJ as Project (server)
    participant FV as FuxaViewComponent
    participant GM as GaugesManager
    participant HMI as HmiService
    participant RT as server/runtime/index.js
    participant DEV as runtime.devices
    ED->>PRJ: save view (svgcontent + items)
    FV->>FV: load view, set innerHTML = svgcontent
    FV->>GM: initElementAdded + bindGauge per item
    FV->>HMI: viewsTagsSubscribe(bound tag ids, sendLastValue)
    HMI->>RT: device-tags-subscribe
    DEV-->>RT: device-value:changed
    RT-->>HMI: device-values (only subscribed, readable tags)
    HMI-->>GM: onVariableChanged
    GM->>GM: processValue for each widget bound to the tag
    FV->>HMI: putSignalValue on click / input
    HMI->>RT: device-values {cmd: 'set'}
    RT->>DEV: setDeviceValue after write checks
```

### Design time

The editor page (`client/src/app/editor/editor.component.ts`) hosts the bundled svg-edit engine (`mysvgeditor` from `client/src/assets/lib/svgeditor/`). Placing a widget creates a `GaugeSettings` via `GaugesManager.createSettings`; its property dialog under `client/src/app/gauges/gauge-property/` edits tag binding, ranges, events and actions. Saving stores the view (SVG markup and items) in the project; see [Project store](../server/project.md).

### Runtime

1. `client/src/app/home/home.component.ts` (or `client/src/app/view/view.component.ts` for `/view?name=...`) picks a view. Views can be loaded on demand when the project marks them lazy (`client/src/app/_services/project.service.ts`).
2. `FuxaViewComponent` replaces its container's HTML with `view.svgcontent`, then for each item calls `gaugesManager.initElementAdded(...)` (creating Angular components for charts, tables, sliders and the like) and `bindGauge(...)` (mouse and HTML event handlers).
3. It calls `hmiService.viewsTagsSubscribe(gaugesManager.getBindedSignalsId(), true)`. The server stores the list on the socket and, with `sendLastValue`, sends current values right away.
4. When a driver reports changes, the runtime's `updateDeviceValues` sends each socket only the tags it subscribed to (or all tags when `settings.broadcastAll` is true), filtered by tag read permission when that is active.
5. `HmiService` updates its variable map and emits `onVariableChanged`; `GaugesManager` forwards it and each bound widget's `processValue` updates the SVG element (text, color, visibility, transform) or the Angular control.
6. Writes go the other way: `putSignalValue` emits `device-values` with `cmd: 'set'`. The server rejects the write with `set-unauthorized` when the socket is not write-authorized or the tag permission denies it, otherwise calls `devices.setDeviceValue`. Tags of devices with type `internal` are the exception: `putSignalValue` sets them in the browser only and sends nothing to the server.

Event actions such as open page, dialog, card or iframe are handled in `FuxaViewComponent` (`onOpenTab`, `openIframe`, `openWindow`, `onSetValue`, `onSetInput`, `onRunScript`, `onSetViewToPanel`).

## Integration points

- **Live data and writes**: [Socket.IO events](../api/socket-events.md) and [Device drivers](../server/devices/index.md).
- **History widgets**: chart, graph and history table query DAQ data; see [Historical data and charts](historical-data.md).
- **Scripts**: `onRunScript` events and view open or close events run scripts; see [Scripts](scripts.md).
- **Feature widgets**: the recipe widget ([Recipes](recipes.md)), the alarm table ([Alarms and notifications](alarms-and-notifications.md)) and the scheduler widget ([Scheduler](scheduler.md)).
- **Permissions**: widget `permission` and `permissionRoles` decide show and enable; see [Users and permissions](users-and-permissions.md).

## Entry points for modification

- New widget: create a component under `client/src/app/gauges/controls/<name>/` with `TypeTag`, `getSignals`, `getActions` and `processValue`, add it to `GaugesManager.Gauges` in `client/src/app/gauges/gauges.component.ts` (and to `initElementAdded` if it is an Angular control), declare it in `client/src/app/app.module.ts`, and add it to the editor toolbox.
- New event action: extend `GaugeEventActionType` in `client/src/app/_models/hmi.ts`, the event editor in `client/src/app/gauges/gauge-property/flex-event/`, and the handler in `client/src/app/fuxa-view/fuxa-view.component.ts`.
- Tag subscription or write rules: `DEVICE_TAGS_SUBSCRIBE`, `DEVICE_VALUES` and `updateDeviceValues` in `server/runtime/index.js`.
- Tests: client tests such as `client/test/html-switch-actions.test.cjs`, `client/test/widget-shared-tag-bindings.test.cjs`, `client/test/shape-rotate.test.cjs` and `client/test/input-confirm.test.cjs`.

## Key source files

| File | Role |
|---|---|
| `client/src/app/_models/hmi.ts` | View, widget, event and action models |
| `client/src/app/gauges/gauges.component.ts` | Widget registry and value dispatch |
| `client/src/app/gauges/gauge-base/gauge-base.component.ts` | Base class for widgets |
| `client/src/app/gauges/controls/value/value.component.ts` | Simple example of a widget class |
| `client/src/app/fuxa-view/fuxa-view.component.ts` | View renderer and event handling |
| `client/src/app/editor/editor.component.ts` | Drawing editor |
| `client/src/app/home/home.component.ts` | Runtime shell and navigation |
| `client/src/app/_services/hmi.service.ts` | Socket subscriptions, value updates, writes |
| `server/runtime/index.js` | Server side of `device-values` and `device-tags-subscribe` |
