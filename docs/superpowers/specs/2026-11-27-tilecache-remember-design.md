# Tile Cache remembers its selection — Design

Date: 2026-11-27
Status: Approved by the user

## Goal

On the Tile Cache page the user picks schema, table and grid to get the tile URLs. The
choices are lost when they go to another page and come back. Keep them.

## Decided with the user

- **Remembered:** schema, table and grid.
- **Not remembered:** the zoom fields under "Clear cache"; they belong to a deletion, and
  old values should not be ready to run.
- **How long:** as long as the tab is open, also across a page reload. Stored per
  database, so another database's login does not get this one's choices.
- **A remembered schema or table that no longer exists** is shown as not chosen.
- **Only Tile Cache.** OGC Services, Search and Snapshots have the same kind of pickers
  and are left as they are.

## Approaches

- **Session storage, per database** — chosen. Survives navigation and reload, ends with
  the tab.
- **In memory only** — lost on reload.
- **Local storage** — the user would meet last week's choice, which is rarely wanted.

## Builder's calls

- Reading and writing the storage lives in `src/features/ogc/tileCacheSelection.ts` with
  unit tests; a blocked or broken storage makes the page behave as before.
- A remembered name is shown until the list of existing names has loaded, then only if
  it is in the list. The stored value itself is replaced the next time the user picks.

## Verification

- `npm test`, `npm run typecheck`, `npm run build`.
- In the browser: pick schema, table and grid, go to another menu item and back, and
  reload; the three choices are still there.
