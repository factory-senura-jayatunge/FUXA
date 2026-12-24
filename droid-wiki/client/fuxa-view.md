# View renderer

Active contributors: Umberto Nocelli, Mauro Alexandre, Veikko Jääskeläinen

`FuxaViewComponent` (`client/src/app/fuxa-view/fuxa-view.component.ts`, selector `app-fuxa-view`) renders one saved view at runtime. It injects the view's SVG into the page, creates and binds every gauge through `GaugesManager`, subscribes the view's tags on the server, and runs the events the engineer configured (page changes, popups, value writes, scripts). The home screen, the single-view page, card views, panels, cards and dialogs all reuse it.

## Purpose

- Turn a `View` (SVG text plus `items`) into live, animated DOM.
- Keep gauges in step with tag values from [Client services](services.md).
- Run gauge and view events: navigation, cards, dialogs, iframes, value writes and scripts.
- Support views reused with different tags (variable mapping and device placeholders).

For what operators see, read [Operator screens](../features/operator-screens.md) and [Views and widgets](../features/views-and-widgets.md).

## Directory layout

| Path | Contents |
|---|---|
| `client/src/app/fuxa-view/fuxa-view.component.ts` | Renderer (about 1,400 lines), plus `CardModel` and `PageNavigationRequest`. |
| `client/src/app/fuxa-view/fuxa-view.component.html` | View container, floating cards (each a nested `app-fuxa-view`), iframes, the input dialog. |
| `client/src/app/fuxa-view/fuxa-view-dialog/` | `FuxaViewDialogComponent`: a Material dialog that hosts a view. |
| `client/src/app/view/view.component.ts` | `ViewComponent` for route `/view?name=<view name>`: renders one view full page with optional panzoom. |
| `client/src/app/home/home.component.ts` | Operator home: chooses the start view, navigation, header items, and hosts `app-fuxa-view` or `app-cards-view`. |
| `client/src/app/cards-view/cards-view.component.ts` | Card view: a gridster dashboard whose `view` cards each contain an `app-fuxa-view`. |
| `client/src/app/lab/lab.component.ts` | Lab page used from the editor to test views with the tester panel. |

## Key abstractions

| Name | File | Description |
|---|---|---|
| `FuxaViewComponent` | `client/src/app/fuxa-view/fuxa-view.component.ts` | Inputs: `view`, `hmi`, `gaugesManager`, `variablesMapping`, `sourceDeviceId`, `child`, `parentcards`, `viewIdPrefix`. Outputs: `onclose`, `ongoto`, `onpage`. |
| `CardModel` | `client/src/app/fuxa-view/fuxa-view.component.ts` | A floating card or iframe: position, size, z-index, view, mapping. |
| `PageNavigationRequest` | `client/src/app/fuxa-view/fuxa-view.component.ts` | Page-change request passed up from child views and dialogs. |
| `FuxaViewDialogData` | `client/src/app/fuxa-view/fuxa-view-dialog/fuxa-view-dialog.component.ts` | Data for a view dialog: view, mapping, source device, id prefix, `onPage` callback. |
| `GaugeEventType` | `client/src/app/_models/hmi.ts` | Triggers: click, dblclick, mousedown, mouseup, mouseover, mouseout, enter, select, onLoad. |
| `GaugeEventActionType` | `client/src/app/_models/hmi.ts` | Actions: onpage, onwindow, onOpenTab, ondialog, oniframe, oncard, onSetValue, onToggleValue, onSetInput, onclose, onRunScript, onViewToPanel, onMonitor. |
| `ViewEventType` | `client/src/app/_models/hmi.ts` | View-level `onopen` and `onclose`, both used to run scripts. |
| `CardWidgetType` | `client/src/app/_models/hmi.ts` | Card contents in card views: `view`, `alarms`, `iframe`, `table`. |

## How it works

### Loading a view

```mermaid
sequenceDiagram
    participant Ho as HomeComponent
    participant P as ProjectService
    participant F as FuxaViewComponent
    participant G as GaugesManager
    participant H as HmiService
    Ho->>P: ensureViewLoaded(viewId)
    Ho->>F: loadHmi(view)
    F->>G: unbindGauge(previous id)
    F->>F: innerHTML = view.svgcontent
    loop each item in view.items
        F->>G: initElementAdded(item, isview=true)
        F->>G: bindGauge(item, mouse and html event callbacks)
        F->>G: processValue(last known values)
    end
    F->>G: subscribe onchange (handleSignal)
    F->>H: viewsTagsSubscribe(bound tag ids, sendLastValue=true)
    H-->>F: device-values via onchange
```

1. A host decides which view to show. `HomeComponent.loadHmi()` picks, in this order, the view named by the `viewName` query parameter, the signed-in user's start view, `layout.start`, or the first view, then calls `ProjectService.ensureViewLoaded` (views may arrive without content, see [Client services](services.md)) and calls `fuxaview.loadHmi(view)`. Card and map views are shown by `app-cards-view` or the maps view instead.
2. `loadHmi(view)` resolves lazy views, then `loadResolvedHmi`. If the view is bound with variable mapping and a `viewIdPrefix` is set, `scopeView` copies the view and prefixes every gauge id so two instances of the same view do not collide. It unbinds the previous view, clears the container and sets `innerHTML` to `view.svgcontent` (minus the `Layer 1` title). Background color and alignment come from `view.profile`.
3. `loadWatch(view)` applies the variable mapping and device placeholders to `view.items`, then for each item: translates its text with `LanguageService`, calls `GaugesManager.initElementAdded(..., isview=true)`, calls `bindGauge` with callbacks for mouse and HTML events, feeds the last known values through `processValue`, and runs `onLoad` events.
4. It subscribes once to `GaugesManager.onchange` (`handleSignal`) and to `HmiService.onGaugeEvent` (scheduler-triggered actions), then calls `hmiService.viewsTagsSubscribe(gaugesManager.getBindedSignalsId(), true)`, which sends `device-tags-subscribe` so the server pushes values for these tags.
5. View `onopen` scripts run; after `profile.viewRenderDelay` the view is marked loaded. On destroy the component unbinds gauges, clears timers and runs the view's `onclose` scripts.

`handleSignal(sig)` gets the gauges bound to `sig.id` in this view, skips unchanged values for gauges whose `GaugeStatus.onlyChange` is set, and calls `processValue` on each matching SVG element. Value processing itself is described in [Gauges](gauges.md).

### Events and actions

`onBindMouseEvents` attaches svg.js handlers for click (delayed 200 ms when a double-click event also exists), dblclick, mousedown, mouseup, mouseover and mouseout, with touch equivalents. `runEvents` maps each configured `GaugeEvent` to an action:

| Action | Method | Effect |
|---|---|---|
| `onpage` | `onPageRequest` / `loadPage` | Replace the current view; a child view emits `onpage` up to its host. |
| `onwindow` | `onOpenCard` | Open the view as a floating card (`CardModel`) at a fixed or pointer-relative position. |
| `ondialog` | `openDialog` | Open the view in `FuxaViewDialogComponent` with its own id prefix. |
| `oniframe` | `openIframe` | Open a URL in a floating iframe card. |
| `oncard` | `openWindow` | Open a URL in a new browser window (the enum comment notes `oncard` and `onwindow` names are swapped). |
| `onOpenTab` | `onOpenTab` | Open a URL or server resource in a tab. |
| `onSetValue` | `onSetValue` | Write a fixed value, optionally with an add or remove function. |
| `onToggleValue` | `onToggleValue` | Toggle a tag or bit. |
| `onSetInput` | `onSetInput` | Write the value of an input or select element to a tag. |
| `onRunScript` | `onRunScript` | Run a project script with parameters, resolving device placeholders, through `ScriptService.runScript`. |
| `onViewToPanel` | `onSetViewToPanel` | Load another view into a Panel control. |
| `onMonitor` | `onMonitor` | Open a webcam player dialog. |
| `onclose` | `onClose` | Close the enclosing card or dialog. |

Inputs and selects bound through `onBindHtmlEvent` write on Enter or change, and can show an on-screen input dialog. Server scripts can also drive navigation: `script-command` messages `SETVIEW` and `OPENCARD` become `HmiService.onGoTo` and `onOpen`, which `HomeComponent` turns into `onGoToPage` and `fuxaview.onOpenCard` ([Scripts](../features/scripts.md)).

### Dialogs, cards and the cards view

- Cards opened with `onwindow` are nested `app-fuxa-view` instances with `child` set; a child forwards page requests and shares the parent's `cards` array through `parentcards` so z-ordering works across levels.
- Dialogs use `FuxaViewDialogComponent`, which hosts its own `app-fuxa-view` and closes itself before forwarding a page request.
- Card views (`ViewType.cards`) are rendered by `CardsViewComponent`. Their `svgcontent` is JSON describing gridster items; each item of type `view` embeds an `app-fuxa-view` for the referenced view. The same component is used in edit mode by the [Editor](editor.md).
- Panels (`svg-ext-own_ctrl-panel`) create a `FuxaViewComponent` inside the parent view through `PanelComponent.initElement`.

## Integration points

- [Gauges](gauges.md): all gauge creation, binding and value processing.
- [Client services](services.md): `HmiService` for subscriptions and writes, `ProjectService` for views and scripts, `ScriptService` for script actions, `LanguageService` for texts.
- `client/src/app/home/home.component.ts`: navigation, header items (subscribed with `homeTagsSubscribe`), login overlay.
- `client/src/app/view/view.component.ts`: full-page single view used by the `view` route.

## Entry points for modification

- New event action: add a value to `GaugeEventActionType` in `client/src/app/_models/hmi.ts`, a branch in `FuxaViewComponent.runEvents`, and the option in `client/src/app/gauges/gauge-property/flex-event/`.
- Change how a view is mounted or scoped: `loadResolvedHmi`, `scopeView` and `loadWatch` in `client/src/app/fuxa-view/fuxa-view.component.ts`.
- Change start-view or navigation logic: `client/src/app/home/home.component.ts`.

## Key source files

| File | Role |
|---|---|
| `client/src/app/fuxa-view/fuxa-view.component.ts` | Renderer, events, cards, dialogs. |
| `client/src/app/fuxa-view/fuxa-view.component.html` | Template for view, cards, iframes, input dialog. |
| `client/src/app/fuxa-view/fuxa-view-dialog/fuxa-view-dialog.component.ts` | View-in-dialog host. |
| `client/src/app/home/home.component.ts` | Operator home and start view. |
| `client/src/app/view/view.component.ts` | Single-view route. |
| `client/src/app/cards-view/cards-view.component.ts` | Card dashboard. |
| `client/src/app/gauges/controls/panel/panel.component.ts` | Nested view in a panel. |
| `client/src/app/_models/hmi.ts` | Event, action and view models. |
