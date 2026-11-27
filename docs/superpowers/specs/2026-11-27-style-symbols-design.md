# Style editor: symbols in the Symbol field — Design

Date: 2026-11-27
Status: Approved by the user (app side). The backend endpoint is specified and approved
separately in the geocloud2 repo.

## Goal

Map > Style > Symbol is a plain text box, so the user must know the symbol names by
heart. Offer the symbols the server's mapfile defines, with a small drawing.

## Decided with the user

- The list comes from the backend, not from a list written into the app.
- Drawings are shown where the shape is recognisable: triangle, circle, square, star,
  arrow, arrow2, hatch1. The line symbols (dashed1, continue, dashed-line-short,
  dashed-line-long, dash-dot, dash-dot-dot, dot-dot) show the name only: their shape is
  a dot or a bar and the dashes come from the style's pattern and gap.
- The field stays free text; the backend also takes an image URL and `[column]`.
- On a server without the endpoint the field is a plain text box, so app and backend can
  be rolled out in any order.

## Approaches

- **Endpoint in the backend, drawings in the app** — chosen.
- **The 14 names written into the app** (as the old GUI) — no backend work, but the list
  must be edited by hand when the mapfile changes, and no drawings.

## Contract agreed with the backend session

`GET /api/v4/symbols` with Bearer token, sub-users allowed. 200 body: a bare array in
mapfile order of

    { name, type: "vector" | "ellipse", filled: boolean,
      points: [[x, y], ...], anchorpoint: [x, y] | null | absent }

The app uses only the bare list. Any other answer (an older server answers 400), or a
body that is not an array, means "no list".

## Builder's calls

- Called through the admin client's `http.request` until the SDK has a method.
- Drawings are inline SVG made from the points, in the text colour (works in dark theme).
- Which ellipses are drawn is decided by name: only `circle`. The data cannot tell
  `circle` from `dashed1`; both are an ellipse of 1 × 1.
- A symbol whose shape cannot be read is still offered by name.
- Pure logic in `src/features/map/symbols.ts` with unit tests; fetching in
  `useMapSymbols.ts`; the input in `fieldDefs.tsx`.

## Verification

- `npm test`, `npm run typecheck`, `npm run build`.
- In the browser: without the endpoint the field takes free text and offers nothing;
  with it, the list shows drawings, narrows while typing and sets the chosen name.
