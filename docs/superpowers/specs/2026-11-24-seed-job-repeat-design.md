# Repeat a seed job — Design

Date: 2026-11-24
Status: Awaiting user approval

## Goal

Under Tile Seeder > Seed jobs, a user who runs the same seeding again and again has to
pick tileset, grid, zoom range and extent layer from scratch every time. Let them start
a new job from an earlier one.

## Decided with the user

1. Two actions on a job: **run again at once**, and **copy to the form** so values can be
   adjusted first.
2. Both are offered on jobs that are succeeded, cancelled **or failed**.

## Approaches

- **Run at once** — one click plus a confirmation. Fastest for a pure repeat; no way to
  adjust.
- **Fill the "New seed job" form** — the values can be changed, but every repeat costs an
  extra click and a scroll.
- **Both** — chosen by the user. Costs one more button per row.

## Behaviour

- **Where:** the Actions column of the Seed jobs table and the top of the job detail
  drawer, next to Details/Stop.
- **Which jobs:** status `succeeded`, `failed` or `cancelled`, and the job has tileset,
  grid and zoom range stored. Pending/running jobs (also stale ones) and legacy jobs
  without stored parameters get neither action.
- **Run again ("Gentag" / "Run again"):** a confirmation that names tileset, grid, zoom
  range and extent layer. On confirm, queue a new job with the old job's tileset, grid,
  zoom_start, zoom_end, extent_layer, threads and name. The old job stays in the list.
  Success: the existing "seed job queued" message and a refreshed list. Failure: the
  server's code and message as an error toast (e.g. too many pending jobs, tileset gone).
- **Copy to form ("Kopier til formular" / "Copy to form"):** fill the "New seed job" form
  with the same seven values, close the drawer if open, and scroll the form into view.
  Nothing is queued until the user presses the existing queue button.
  - If the tileset's tile type (raster/MVT/JSON) is not ticked, tick it so the tileset can
    be shown.
  - If the tileset no longer exists, fill nothing and show a warning that says so.
  - If the grid is no longer offered for the tileset, fill the rest and leave grid and
    zoom empty.

## Non-goals

- No saved templates or favourites, no scheduled repeats.
- No backend or SDK changes; a job as returned today holds everything needed.
- No change to how jobs are stopped or listed.

## Anti-goals

- A repeat that silently differs from the original (e.g. zoom reset to the form default).
- A copied form that looks filled in but fails on submit because a hidden field is empty.

## Builder's calls (not the user's)

- The two new actions are icon buttons with tooltips, so the Actions column stays narrow.
- The form has effects that reset grid when the tileset changes and zoom when the grid
  changes. How the copied grid and zoom survive them is up to the builder; the result
  must match the first anti-goal.
- Mapping a job to a request body and to form values goes in pure helpers with unit
  tests (tileset id ↔ schema + layer, incl. the schema's own tileset and its
  `.mvt`/`.json` variants; extent `schema.table`).
- New texts go in `en.json` and `da.json` under `tileseeder.*`, following the existing
  Danish rules (tileset, grid, layer stay English).

## Verification

- `npm test`, `npm run typecheck`, `npm run build` pass.
- In the browser against the dev backend: run a finished job again and see a new job with
  the same parameters; copy a job to the form, change the zoom, queue it; check a
  raster and an MVT tileset, and a job with an extent layer.
