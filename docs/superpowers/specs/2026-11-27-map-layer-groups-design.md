# Map layer tree grouped like the old GUI — Design

Date: 2026-11-27
Status: Approved by the user

## Goal

The layer list on the Map page is flat and shows table names only. Make it read like the
old admin GUI's tree: layers gathered under their Meta > group, with title and geometry
type, and shown as WMS when switched on.

## Decided with the user

- **Groups** from Meta > group. Layers without a group go in an "Ungrouped" group
  ("Uden gruppe") at the bottom. Groups alphabetically; layers within a group by sort_id
  as before.
- **Folding:** groups are folded from the start, as in the old GUI. A group holding a
  layer that is on is unfolded. The group shows its number of layers.
- **Title and geometry type:** a layer shows its title, or the table name when it has no
  title. Below, in small type: the table name (only when a title is shown) and the
  geometry type.
- **WMS by default** when a layer is switched on. The GeoJSON / WMS / Tiles / MVT
  selector stays.

## Approaches

One sensible way: group in the page from the metadata it already loads for sort_id. An
antd Tree was considered and dropped; each row carries buttons, a switch and the mode
selector, which the existing row layout already handles.

## Builder's calls

- A schema with a single group shows it unfolded.
- What the user folds or unfolds is remembered while on the page, not across reloads,
  and wins over the rules above. Switching a layer on or off keeps its group unfolded.
- Group names are sorted in the UI language (Danish puts Æ, Ø, Å last) and trimmed, so
  " Veje" and "Veje" are one group.
- The geometry type is shown as the server gives it (e.g. MULTIPOLYGON).
- Switching a layer on no longer zooms to it; that only happened for GeoJSON, which is
  no longer the default. Choosing GeoJSON afterwards does not zoom either, as before.
- Pure logic in `src/features/map/layerGroups.ts` with unit tests.

## Verification

- `npm test`, `npm run typecheck`, `npm run build`.
- In the browser: a schema with grouped and ungrouped layers shows both groups folded;
  switching a layer on draws it as WMS; switching it off leaves the group unfolded.
