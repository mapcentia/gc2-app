# Style editor: number-or-field and label text fields — Design

Date: 2026-11-27
Status: Approved by the user

## Goal

In Map > Style several properties take either a number or the name of a field in the
table. Today they are plain text boxes, so the user must know the field names by heart.
Make them combination fields as in the old GUI (`geocloud2/public/js/admin/editwmsclass.js`).

## Decided with the user

- **Number or field** — Style: Size, Line width, Angle, Offset X, Offset Y, Polar offset
  radius, Polar offset angle. Label: Size, Angle. The box lists the table's numeric
  fields (integers and decimals) and narrows the list while typing; a number can still
  be typed. A chosen field is stored as its name without brackets, as before.
- **Label > Text** takes brackets and mixes free text with several fields, e.g.
  `Plan: [plannr] [plannavn]`. A field is inserted as `[name]` at the cursor; the rest of
  the text stays.
- **Nothing is rejected.** Any text is accepted, so stored values are shown and saved
  unchanged.
- Line width changes from a number-only box, so it can take a field name like in the
  old GUI.

## Approaches for Label > Text

- **Insert at the cursor** — chosen: fits text with more than one field.
- **Replace the whole text with one `[field]`** (the old GUI) — every further field would
  have to be typed by hand.

## Builder's calls

- The list for Label > Text opens from a small "insert field" button and when `[` is
  typed. Geometry columns are left out. Lists are sorted alphabetically.
- Columns come from the table's metadata when the style drawer opens. If they cannot be
  read, the fields act as plain text boxes.
- Label Offset X/Y stay as they are (spinners in the old GUI, not combos).
- Pure logic in `src/features/map/fieldNames.ts` with unit tests; the inputs in
  `fieldDefs.tsx`; the field names reach them through `LayerFieldsContext`.

## Verification

- `npm test`, `npm run typecheck`, `npm run build`.
- In the browser: Size lists the numeric fields and takes one; Angle filters while typing
  and takes a number; Label > Text completes `[` and inserts from the button.
