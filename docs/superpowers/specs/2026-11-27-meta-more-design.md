# More metadata settings on tables and columns — Design

Date: 2026-11-27
Status: Approved by the user

## Goal

SDK 0.3.13 can set more metadata on relations and on columns. Bring the settings into
the app without making the table and column rows wider, and make them settable on many
rows at once like the existing ones.

## Decided with the user

**Tables (the list under a schema)**

- In the row: title, abstract, group, sort_id and **authentication** (Write, Read/write,
  None), saved with the row's save button as before.
- Behind a **"More"** button: **tags first**, then enable_ows, editable, base_layer,
  tile_cache, not_queryable, skip_conflict, enable_sql_filter, then note, meta_url,
  legend_url, feature_id, wms_source, wms_client_epsgs, bitmap_source, trigger_table.
- Bulk edit: title, abstract, group, sort_id and authentication at the top; the rest in a
  folded "More" section, tags first. Only ticked settings are applied.

**Columns (the Columns tab of a table)**

- In the row: alias, queryable, sort_id as before.
- Behind "More": mouseover, searchable, filter, not_exportable, autocomplete, conflict,
  link, ignore, image, then desc, content, link_prefix, link_suffix, template.
- Bulk edit: the new settings in a folded "More" section.

**Both**

- Settings are named as in the API, each with a line of help in the UI language.
- wms_source carries a warning: the QML switch under Map > Style sets the same field.
- The four settings the server sends to the owner only (wms_source, wms_client_epsgs,
  bitmap_source, trigger_table) are hidden for sub-users.

## Approaches

One sensible way: a drawer per row and a section in the existing bulk drawers, both
drawn from one list of setting definitions. More columns in the rows was ruled out by
the user; a separate page would split the settings of one table over two places.

## Builder's calls

- The "More" drawer sends only the settings that were changed; an empty text and an
  empty tag list are sent as null.
- On a server without the settings (no `authentication` on relations, no `searchable`
  on columns) neither the authentication column nor "More" is shown.
- The definitions and the read/patch logic are in `src/features/tables/metaExtras.ts`
  with unit tests; the form and drawer in `MetaExtras.tsx`.

## Verification

- `npm test`, `npm run typecheck`, `npm run build`.
- In the browser on throwaway tables: "More" on a table and on a column saves a switch
  and a text; authentication is saved from the row; bulk edit sets a ticked setting on
  two tables and on two columns; each read back from the server.
