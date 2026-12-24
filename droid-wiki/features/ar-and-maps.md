# AR markers and maps

Active contributors: Umberto Nocelli, Geovanny Basantes

Two client-side ways to reach a view from the physical world. AR markers are QR codes printed and stuck on equipment: the `/ar` page scans them with the device camera and overlays the linked view. Maps views place locations on an OpenStreetMap map; clicking a location opens a card view, a page or a URL.

## Purpose

- AR: map a marker id to a view, print the QR code, and show the live view over the camera image while the code is in sight.
- Maps: a view type (`ViewType.maps`) with pins at latitude and longitude, optional live tag value on the pin, and actions per location.

Both features are client-only. The server stores the definitions in the project and the rendered views get live data the normal way through socket.io.

## Directory layout

| Path | What it holds |
|---|---|
| `client/src/app/ar/ar-marker-list/` | Editor page `arMarkers`: list, add, edit, delete, download QR SVGs |
| `client/src/app/ar/ar-marker-property/` | Marker dialog and `client/src/app/ar/ar-marker-property/qr-code-generator.ts` (SVG from the `qrcode` package) |
| `client/src/app/ar/ar-view/` | Runtime page `ar`: camera, scanner service, marker visibility service |
| `client/src/app/maps/maps-view/` | Leaflet map component used in the editor and in card views, plus the floating action menu |
| `client/src/app/maps/maps-location-list/`, `client/src/app/maps/maps-location-property/`, `client/src/app/maps/maps-location-import/` | Editor page `mapsLocations`, location dialog, import of existing locations into a map view |
| `client/src/app/_models/ar.ts`, `client/src/app/_models/maps.ts` | Data models |

## Key abstractions

| Name | File | Description |
|---|---|---|
| `ArSettings` / `ArMarker` | `client/src/app/_models/ar.ts` | `{ enabled, markers }`; a marker is `{ id, label, viewId, ttlMs }`, ids start with `ar_` |
| `ArMarkerScannerService` | `client/src/app/ar/ar-view/ar-marker-scanner.service.ts` | Uses the browser `BarcodeDetector` when present, else `html5-qrcode` on a downscaled canvas frame |
| `ArViewService` | `client/src/app/ar/ar-view/ar-view.service.ts` | Marker id to view map; a detected marker stays visible for `ttlMs` (default 3,000 ms) |
| `MapsLocation` | `client/src/app/_models/maps.ts` | `latitude`, `longitude`, `viewId`, `pageId`, `url`, marker style, `markerTagValueId`, `actions`, `variablesMapping`; ids start with `l_` |
| `MapsViewComponent` | `client/src/app/maps/maps-view/maps-view.component.ts` | Leaflet map; reads location ids from the view's `svgcontent` and resolves them with `ProjectService.getMapsLocations` |

## How it works

```mermaid
graph LR
    CAM[getUserMedia camera] --> SCAN[ArMarkerScannerService]
    SCAN -->|QR rawValue| SVC[ArViewService.detectMarker]
    SVC -->|viewId| FV[app-fuxa-view overlay]
    PRJ[ProjectService.getArSettings] --> SVC
    MAPV[maps view svgcontent] --> MV[MapsViewComponent]
    LOC[ProjectService.getMapsLocations] --> MV
    MV -->|click| CARD[card popup with app-fuxa-view]
```

AR flow:

1. The engineer adds markers on the AR markers page. `ProjectService.setArMarker` sets `ar.enabled = true` and sends `SetArMarker` to the server, which writes the `arMarkers` project table. The page can download one QR SVG per marker or a sheet of all of them.
2. On `/ar` (no `AuthGuard`), `ArViewComponent` asks for the rear camera. It needs HTTPS or localhost; otherwise it shows an error.
3. Every 700 ms it scans a frame. A decoded value is looked up in `ArViewService`; an unknown value triggers a project refresh and one retry.
4. Each visible marker renders `app-fuxa-view` with the linked view as a child view, so gauges bind to live tags as on any screen. Markers not seen for `ttlMs` are hidden. Add `?debug=true` to the URL for a log of scanner mode and detections.

Maps flow:

1. Locations are defined on the maps locations page and saved with `SetMapsLocation` into the `locations` project table.
2. A view of type maps stores its location ids in `svgcontent`. `MapsViewComponent` creates the Leaflet map at the view's `startLocation` and `startZoom` (default Bern, zoom 13) with OpenStreetMap tiles, and adds a pin per location.
3. Clicking a pin opens a popup or a floating action menu. A location with `viewId` opens that view in a card popup; several cards can be open and can map placeholders to tags through `variablesMapping`. Other actions go to a page (`onGoTo`) or a URL.
4. In the editor, right-clicking the map opens a menu to add, import, edit or remove a location at that point, or to set the start position.

## Integration points

- Views shown in AR overlays and map cards are rendered by the [View renderer](../client/fuxa-view.md).
- The maps view type is chosen in the [Editor](../client/editor.md) and is also rendered by `client/src/app/cards-view/cards-view.component.html`; see [Operator screens](operator-screens.md).
- Project commands `SetArMarker`, `DelArMarker`, `SetMapsLocation`, `DelMapsLocation` are handled in `server/runtime/project/index.js`; see [Project store](../server/project.md).
- Permissions on the linked views apply as usual ([Users and permissions](users-and-permissions.md)).

## Entry points for modification

- Marker behaviour (time to live, scan rate): `markerTtlMs` in `client/src/app/ar/ar-view/ar-view.service.ts` and `scanIntervalMs` in `client/src/app/ar/ar-view/ar-view.component.ts`.
- QR format: `client/src/app/ar/ar-marker-property/qr-code-generator.ts`.
- Map tiles, default position, pin rendering: `client/src/app/maps/maps-view/maps-view.component.ts`.
- New location field: `client/src/app/_models/maps.ts` and `client/src/app/maps/maps-location-property/maps-location-property.component.ts`.
- `client/src/app/_services/maps-locations.service.ts` is an empty service; location data goes through `ProjectService`.

## Key source files

| File | Role |
|---|---|
| `client/src/app/ar/ar-view/ar-view.component.ts` | Camera, scan loop, overlays |
| `client/src/app/ar/ar-view/ar-view.service.ts` | Marker to view mapping and visibility |
| `client/src/app/ar/ar-view/ar-marker-scanner.service.ts` | QR decoding |
| `client/src/app/ar/ar-marker-list/ar-marker-list.component.ts` | Marker list and QR downloads |
| `client/src/app/ar/ar-marker-property/ar-marker-property.component.ts` | Marker dialog |
| `client/src/app/maps/maps-view/maps-view.component.ts` | Leaflet map, pins, card popups |
| `client/src/app/maps/maps-location-list/maps-location-list.component.ts` | Location list page |
| `client/src/app/maps/maps-location-property/maps-location-property.component.ts` | Location dialog |
| `client/src/app/_services/project.service.ts` | `getArSettings`, `setArMarker`, `getMapsLocations`, `setMapsLocation` |
| `server/runtime/project/index.js` | Server side of the project commands |
