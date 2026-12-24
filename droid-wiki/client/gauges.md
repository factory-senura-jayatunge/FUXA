# Gauges

Active contributors: Umberto Nocelli, REVANTH MEDA, Nikolay Murga

"Gauge" is the client's name for anything on a view that reacts to tag values or user input: shapes, controls and SVG widgets. All gauge code lives in `client/src/app/gauges/` (181 tracked files). `GaugesManager` in `client/src/app/gauges/gauges.component.ts` is the registry and dispatcher: it knows every gauge type, works out which tags a gauge needs, and forwards each new tag value to the gauge type's static `processValue`.

## Purpose

- Define the gauge types offered by the editor and drawn by the view renderer.
- Bind each placed gauge to tags (`GaugeProperty.variableId`, actions, and type-specific sources such as chart lines).
- Turn a tag value into a visual change (text, fill or stroke color, blink, hide, rotate, move) and turn user input back into a tag write.

The user-facing catalogue is in [Views and widgets](../features/views-and-widgets.md). The editor side is in [Editor](editor.md) and the runtime side in [View renderer](fuxa-view.md).

## Directory layout

```
client/src/app/gauges/
  gauges.component.ts        GaugesManager (Angular service, ~1,070 lines)
  gauge-base/                GaugeBaseComponent: shared static helpers
  gauge-property/            generic property dialog and its flex-* editors
    flex-head/ flex-variable/ flex-device-tag/ flex-event/ flex-action/
    flex-auth/ flex-input/ flex-variable-map/ flex-variables-mapping/
    flex-widget-property/ flex-actions-standalone/ action-properties-dialog/ permission-dialog/
  controls/                  one folder per control type, many with a *-property dialog
  shapes/                    shapes.component.ts, proc-eng/, ape-shapes/
```

### Gauge types

Every type is a component class with static `TypeTag` and `LabelTag`. An element's id and type in the SVG start with the `TypeTag`, which is how `GaugesManager` recognizes it. Registered in `GaugesManager.Gauges`:

| Folder | TypeTag | Label |
|---|---|---|
| `client/src/app/gauges/controls/value/` | `svg-ext-value` | Value |
| `client/src/app/gauges/controls/html-input/` | `svg-ext-html_input` | HtmlInput |
| `client/src/app/gauges/controls/html-button/` | `svg-ext-html_button` | HtmlButton |
| `client/src/app/gauges/controls/html-select/` | `svg-ext-html_select` | HtmlSelect |
| `client/src/app/gauges/controls/html-switch/` | `svg-ext-html_switch` | HtmlSwitch |
| `client/src/app/gauges/controls/slider/` | `svg-ext-html_slider` | HtmlSlider |
| `client/src/app/gauges/controls/html-bag/` | `svg-ext-html_bag` | HtmlBag (dial gauge, ngx-gauge) |
| `client/src/app/gauges/controls/gauge-progress/` | `svg-ext-gauge_progress` | HtmlProgress |
| `client/src/app/gauges/controls/gauge-semaphore/` | `svg-ext-gauge_semaphore` | HtmlSemaphore |
| `client/src/app/gauges/controls/html-chart/` | `svg-ext-html_chart` | HtmlChart (uPlot) |
| `client/src/app/gauges/controls/html-graph/` | `svg-ext-html_graph` | HtmlGraph (bar, pie) |
| `client/src/app/gauges/controls/html-table/` | `svg-ext-own_ctrl-table` | HtmlTable (data, alarms, reports) |
| `client/src/app/gauges/controls/html-scheduler/` | `svg-ext-own_ctrl-scheduler` | HtmlScheduler |
| `client/src/app/gauges/controls/html-recipe/` | `svg-ext-own_ctrl-recipe` | HtmlRecipe |
| `client/src/app/gauges/controls/html-iframe/` | `svg-ext-own_ctrl-iframe` | HtmlIframe |
| `client/src/app/gauges/controls/html-image/` | `svg-ext-own_ctrl-image` | HtmlImage (images and SVG widgets) |
| `client/src/app/gauges/controls/html-video/` | `svg-ext-own_ctrl-video` | HtmlVideo |
| `client/src/app/gauges/controls/panel/` | `svg-ext-own_ctrl-panel` | Panel (embeds another view) |
| `client/src/app/gauges/controls/pipe/` | `svg-ext-pipe` | Pipe (animated flow) |
| `client/src/app/gauges/shapes/` | `svg-ext-shapes` | Shapes |
| `client/src/app/gauges/shapes/proc-eng/` | `svg-ext-proceng` | Proc-Eng |
| `client/src/app/gauges/shapes/ape-shapes/` | `svg-ext-ape` | AnimProcEng |

### Shapes, controls and widgets

- Shapes are plain SVG drawn from the shape libraries in `client/src/assets/lib/svgeditor/shapes/`. They have no Angular component at runtime; their static `processValue` changes fill and stroke from `ranges` and runs actions.
- Controls are HTML or Angular components created inside the SVG (for example the chart, switch, slider, table and recipe controls). `initElementAdded` creates them with a `ComponentFactoryResolver` and stores the instance in `mapGauges`.
- SVG widgets are SVG files from the widget library (`client/src/app/resources/lib-widgets/`) placed as `svg-ext-own_ctrl-image`. `HtmlImageComponent.initElement` pulls the `<script>` blocks out of the SVG, runs them through `SvgUtils.processWidget` (`client/src/app/_helpers/svg-utils.ts`) and records the widget variables in `property.varsToBind`; `getSignals` returns the tag ids bound to those variables.

## Key abstractions

| Name | File | Description |
|---|---|---|
| `GaugesManager` | `client/src/app/gauges/gauges.component.ts` | Registry (`Gauges`, `GaugeWithEvents`, `GaugeWithActions`, `GaugeWithProperty`), binding, value dispatch, event and write helpers. |
| `GaugeBaseComponent` | `client/src/app/gauges/gauge-base/gauge-base.component.ts` | Base class (19 gauge classes extend it) with static helpers: `getEvents`, `getUnit`, `getDigits`, `runActionHide`/`Show`, `checkActionBlink`, bitmask helpers, `setLanguageText`. |
| `GaugeSettings` | `client/src/app/_models/hmi.ts` | Stored per element in `View.items`: `id`, `type`, `name`, `property`, `label`, `hide`, `lock`. |
| `GaugeProperty` | `client/src/app/_models/hmi.ts` | `variableId`, `bitmask`, `permission`, `permissionRoles`, `ranges`, `events`, `actions`, `options`, `readonly`, `text`. |
| `GaugeStatus` | `client/src/app/_models/hmi.ts` | Per-gauge runtime state: last values (`variablesValue`), `onlyChange`, `takeValue`, running action (`actionRef`). |
| `GaugeAction`, `GaugeRangeProperty` | `client/src/app/_models/hmi.ts` | Value-driven animations and value-to-color ranges. |
| `GaugeEvent` | `client/src/app/_models/hmi.ts` | User event (`type` from `GaugeEventType`) with an `action` from `GaugeEventActionType`. |
| `GaugePropertyComponent` | `client/src/app/gauges/gauge-property/gauge-property.component.ts` | Generic property dialog built from the `flex-*` editors (head, events, actions, permissions). |

## How it works

```mermaid
graph TD
    E[Editor openEditGauge] -->|settings| V[View.items]
    V --> F[FuxaViewComponent.loadWatch]
    F -->|initElementAdded| GM[GaugesManager]
    F -->|bindGauge| GM
    GM -->|getBindSignals| T[tag ids]
    GM -->|addSignalGaugeToMap| H[HmiService]
    F -->|viewsTagsSubscribe| H
    H -->|device-values| H2[onVariableChanged]
    H2 --> GM2[GaugesManager.onchange]
    GM2 --> F2[FuxaViewComponent.handleSignal]
    F2 -->|processValue| C[Gauge class static processValue]
    C --> D[SVG / HTML element]
```

### Binding to tags

`getBindSignals(gaugeSettings)` finds the gauge class by `TypeTag` and returns tag ids. Chart and graph gauges ask `HmiService.getChartSignal`/`getGraphSignal` for the lines or sources of the chart or graph referenced by `property.id`; all other types call their static `getSignals(property)`, which typically returns `variableId`, the alarm id, and every action's `variableId`. When a view is opened with a device placeholder (`sourceDeviceTags`), placeholder ids are replaced by real tag ids through `DevicesUtils.placeholderToTag`.

`bindGauge(gauge, domViewId, ga, ...)` then:
1. Registers each tag with `HmiService.addSignalGaugeToMap(domViewId, tagId, ga)` and keeps component instances in `memorySigGauges`.
2. If the gauge has mouse events (`getBindMouseEvent`) or a button action, calls back into the renderer to bind click, double-click, mouse down and up, over and out, and sets a pointer cursor.
3. For inputs and selects, binds the HTML events from `getHtmlEvents`.
4. For sliders, switches and images, wires the component's change events to `putEvent`.

`unbindGauge(domViewId)` reverses this and destroys component references when a view closes.

### Processing values

`HmiService` emits `onVariableChanged` for each incoming value; `GaugesManager` re-emits it as `onchange`. The renderer looks up the gauges bound to that tag in its view and, unless `GaugeStatus.onlyChange` filters an unchanged value, calls `GaugesManager.processValue(ga, svgElement, sig, gaugeStatus)`. That method stores the value in `gaugeStatus.variablesValue` and dispatches by type:

- Chart (realtime mode), graph (non-history), bag, slider, switch, table (data or realtime), scheduler and panel forward to the component instance kept in `mapGauges`.
- Every other type calls the class's static `processValue`. For example `ValueComponent.processValue` (`client/src/app/gauges/controls/value/value.component.ts`) formats the number with the configured digits and unit and writes it into the text node, and `ShapesComponent.processValue` (`client/src/app/gauges/shapes/shapes.component.ts`) applies the matching range color after `checkBitmask`, then runs actions bound to that tag.

Charts and tables that need history do not use live values: they emit a `DaqQuery`, `GaugesManager` sends it with `HmiService.queryDaqValues`, and the `daq-result` reply is routed back by gauge id through `mapChart` and `mapTable` ([Historical data and charts](../features/historical-data.md)).

### Writing values

- `putEvent(event)` (inputs, selects, sliders, switches, widgets) applies `GaugeBaseComponent.valueBitmask` and calls `HmiService.putSignalValue`.
- `putSignalValue(tagId, value, fnc)` is used by set-value events and button actions.
- `toggleSignalValue(tagId, bitmask)` flips 0/1, true/false or a masked bit from the cached value.

The write then follows the socket path in [Client services](services.md).

## Integration points

- `HmiService` (`client/src/app/_services/hmi.service.ts`) for subscriptions, cached values and writes; it calls back into `GaugesManager.getGaugeFromName` through `hmiService.getGaugeMapped` for scripts.
- `AuthService.checkPermission` is passed to the switch control so it can disable itself for users without permission ([Users and permissions](../features/users-and-permissions.md)).
- `EditorComponent` uses `createSettings`, `initElementAdded(..., isview=false)`, `initInEditor`, `getEditDialogTypeToUse`, `isBitmaskSupported` and `getDefaultValue`.
- `FuxaViewComponent` uses `initElementAdded(..., isview=true)`, `bindGauge`, `unbindGauge`, `processValue`, `getBindSignalsValue` and `emitBindedSignals`.

## Entry points for modification

To add a gauge type:
1. Create a folder under `client/src/app/gauges/controls/` with a class extending `GaugeBaseComponent` and static `TypeTag`, `LabelTag`, `getSignals`, `processValue` and, if needed, `getEvents`, `getActions`, `initElement`.
2. Add it to `GaugesManager.Gauges` (and `GaugeWithEvents`/`GaugeWithActions` if it supports them) and handle it in `initElementAdded` if it creates a component.
3. Map it to a dialog in `GaugesManager.getEditDialogTypeToUse` and give it a name prefix in `getPrefixGaugeName`.
4. Declare it in `client/src/app/app.module.ts` and add the matching svg-edit extension and toolbar button ([Editor](editor.md)).

To change how an existing type reacts to values, edit that class's static `processValue`; to change bindings, edit its `getSignals`.

## Key source files

| File | Role |
|---|---|
| `client/src/app/gauges/gauges.component.ts` | `GaugesManager`. |
| `client/src/app/gauges/gauge-base/gauge-base.component.ts` | Shared helpers and base class. |
| `client/src/app/gauges/gauge-property/gauge-property.component.ts` | Generic property dialog. |
| `client/src/app/gauges/controls/value/value.component.ts` | Simplest value display, good reference. |
| `client/src/app/gauges/shapes/shapes.component.ts` | Range colors and actions for shapes. |
| `client/src/app/gauges/controls/html-image/html-image.component.ts` | Images and SVG widgets with scripts. |
| `client/src/app/gauges/controls/html-chart/html-chart.component.ts` | Chart control and DAQ queries. |
| `client/src/app/gauges/controls/panel/panel.component.ts` | Panel control that renders a nested view. |
| `client/src/app/_models/hmi.ts` | Gauge, event and action models. |
