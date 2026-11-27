# Layer legend on the Map page — Design

Date: 2026-11-27
Status: Approved by the user

## Goal

Show a layer's legend on the Map page: the classes of its saved style, each with the
small picture MapServer draws, read through the SDK's Legend API
(`Legends.getLegend`, `@mapcentia/gc2-sdk` 0.3.8).

## Decided with the user

- **Where:** under a switched-on layer in the layer tree, below the render-mode
  selector, when the layer is shown as WMS or Tiles. It disappears when the layer is
  switched off or shown as GeoJSON or MVT, which the app draws in its own colours.
- **Content:** one line per class with picture and class name. A layer with an external
  legend (e.g. from QGIS) shows just the picture.
- **Refresh:** saving a style in the style drawer reads the legend again, together with
  the map image.
- **Nothing to show:** a layer without named classes, or a server that does not answer
  (older server), shows nothing; the rest works as before.

## Approaches

- **Under the layer in the tree** — chosen: visible next to the layer it explains,
  no extra click.
- **Behind a button on the layer** (popover) — keeps the tree short, but hides the
  legend until asked for.

## Builder's calls

- A long legend is capped at 180 px and scrolls.
- One request per switched-on layer, cached per layer.
- The Symbol field in the style editor now uses the SDK's `Symbols.getSymbol()` instead
  of calling the path directly.
- Pure logic in `src/features/map/legend.ts` with unit tests; the component in
  `LayerLegend.tsx`.

## Verification

- `npm test`, `npm run typecheck`, `npm run build`.
- In the browser: a layer with classes shows them with pictures as WMS and Tiles, and
  not as GeoJSON.
