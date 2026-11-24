# Repeat a seed job — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On Tile Seeder > Seed jobs, a finished, failed or cancelled job can be run again at once or copied into the "New seed job" form.

**Architecture:** Pure helpers in a new `repeatJob.ts` turn a `SeedJob` into a request body and into form values; `TileSeederPage.tsx` gets two icon buttons that call them. The form's two reset effects are made conditional so copied grid and zoom survive.

**Tech Stack:** React 19, Ant Design 6, TanStack Query, `@mapcentia/gc2-sdk` (`Tileseeder`, `SeedJob`, `SeedJobInput`), react-i18next, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-24-seed-job-repeat-design.md`

## Global Constraints

- Work on branch `feat/seed-job-repeat` (from `main`). Commit per task; never push.
- No backend or SDK changes.
- Every UI text goes through `t()` with keys in both `src/i18n/locales/en.json` and `da.json` (`src/i18n/hardcoded.test.ts` and `locales.test.ts` enforce this).
- Danish texts: "tileset", "grid", "layer", "seed job", "zoom" stay English, lowercase inside sentences; imperatives without accent ("Kopier"); comma before subordinate clauses.
- Actions are offered only when status is `succeeded`, `failed` or `cancelled` and tileset, grid, zoom_start and zoom_end are non-null.
- A repeat must carry tileset, grid, zoom_start, zoom_end, extent_layer, threads and name unchanged.

## Review Focus

1. Copying a job whose tileset equals the one already in the form: grid and zoom must still become the job's, not stay as they were.
2. Copying an MVT/JSON job while only "Raster" is ticked: the layer must not be dropped by the "layer no longer offered" effect in the same render.
3. Copying a job without extent layer / threads over a form that has them filled: those fields must end up empty.
4. Double click on "Run again" must not queue two jobs (button shows loading / confirm closes).
5. Capabilities still loading or failed: "Copy to form" is disabled rather than reporting the tileset as gone.

Items 1 and 3 are pinned by Task 1 tests (values are always explicit, including `undefined`); 2, 4 and 5 by the browser steps in Task 2.

---

### Task 1: Helpers

**Files:**
- Create: `src/features/tileseeder/repeatJob.ts`
- Test: `src/features/tileseeder/repeatJob.test.ts`
- Modify: `src/features/tileseeder/TileSeederPage.tsx` (move `SCHEMA_TILESET` and `toTilesetId` out; import them)

**Interfaces — Produces:**

```ts
export const SCHEMA_TILESET = '*';
export function toTilesetId(schema: string, layer: string): string;      // moved unchanged
/** "s.t.mvt" -> ["s","t.mvt"]; "s.mvt" -> ["s","mvt"]; "s" -> ["s","*"]. Split at the first dot. */
export function splitTilesetId(id: string): [schema: string, layer: string];
export function canRepeat(job: SeedJob): boolean;
export function jobToInput(job: SeedJob): SeedJobInput;                   // call only when canRepeat
export interface SeedFormValues {
  tileset_schema: string; tileset_layer: string;
  grid: string | undefined; zoom: [number, number] | undefined;
  extent_schema: string | undefined; extent_table: string | undefined;
  threads: number | undefined; name: string;
}
export type CopyResult =
  | { ok: false }                                                          // tileset not in capabilities
  | { ok: true; kind: TileKind; gridGone: boolean; values: SeedFormValues };
export function jobToFormValues(job: SeedJob, caps: SeedCapabilities): CopyResult;
```

Rules: `jobToInput` includes `extent_layer` and `threads` only when non-null, and always `name`. In `jobToFormValues`, every key of `values` is present (explicit `undefined` clears a field). `gridGone` is true when the job's grid is not in the tileset's `grids`, or the zoom range is not inside that grid's `levels`; then `grid` and `zoom` are `undefined`. Extent `"s.t"` splits at the first dot.

- [ ] **Step 1: Branch and commit the spec and plan**

```bash
git checkout -b feat/seed-job-repeat
git add docs/superpowers/specs/2026-11-24-seed-job-repeat-design.md docs/superpowers/plans/2026-11-24-seed-job-repeat.md
git commit -m "docs: design and plan for repeating a seed job"
```

- [ ] **Step 2: Write the failing tests** in `repeatJob.test.ts`

Fixtures: `job(over)` builds a full `SeedJob` (`uuid:'u'`, `name:'roads'`, `status:'succeeded'`, `tileset:'public.roads'`, `grid:'g20'`, `zoom_start:3`, `zoom_end:9`, `extent_layer:null`, `threads:null`, the rest null/false/''); `caps` has tilesets `public.roads` (raster, grids `['g20']`), `public.roads.mvt` (mvt, `['g20']`), `public` (raster, `['g20','dk']`) and grids `g20` (levels 0–20) and `dk` (levels 0–5).

```ts
test.each([['succeeded', true], ['failed', true], ['cancelled', true], ['pending', false], ['running', false], [null, false]])
  ('canRepeat for status %s is %s', (status, want) => expect(canRepeat(job({ status }))).toBe(want));
test('canRepeat is false for a legacy job without parameters', () =>
  expect(canRepeat(job({ tileset: null, grid: null, zoom_start: null, zoom_end: null }))).toBe(false));

test('jobToInput carries the seven values', () =>
  expect(jobToInput(job({ extent_layer: 'public.area', threads: 4 }))).toEqual(
    { tileset: 'public.roads', grid: 'g20', zoom_start: 3, zoom_end: 9, name: 'roads', extent_layer: 'public.area', threads: 4 }));
test('jobToInput omits extent_layer and threads when null', () =>
  expect(jobToInput(job({}))).toEqual({ tileset: 'public.roads', grid: 'g20', zoom_start: 3, zoom_end: 9, name: 'roads' }));

test.each([['public.roads', ['public', 'roads']], ['public.roads.mvt', ['public', 'roads.mvt']],
           ['public.mvt', ['public', 'mvt']], ['public', ['public', '*']]])
  ('splitTilesetId(%s)', (id, want) => {
    expect(splitTilesetId(id)).toEqual(want);
    expect(toTilesetId(...splitTilesetId(id))).toBe(id);
  });

test('jobToFormValues fills every field, clearing the optional ones', () =>
  expect(jobToFormValues(job({}), caps)).toEqual({ ok: true, kind: 'raster', gridGone: false, values: {
    tileset_schema: 'public', tileset_layer: 'roads', grid: 'g20', zoom: [3, 9],
    extent_schema: undefined, extent_table: undefined, threads: undefined, name: 'roads' } }));
test('jobToFormValues: extent, threads and an mvt tileset', () => {
  const r = jobToFormValues(job({ tileset: 'public.roads.mvt', extent_layer: 'geo.area', threads: 2 }), caps);
  expect(r).toMatchObject({ ok: true, kind: 'mvt',
    values: { tileset_layer: 'roads.mvt', extent_schema: 'geo', extent_table: 'area', threads: 2 } });
});
test('jobToFormValues: schema tileset', () =>
  expect(jobToFormValues(job({ tileset: 'public' }), caps)).toMatchObject({ ok: true, values: { tileset_layer: '*' } }));
test('jobToFormValues: tileset gone', () =>
  expect(jobToFormValues(job({ tileset: 'public.gone' }), caps)).toEqual({ ok: false }));
test.each([[{ grid: 'old' }], [{ tileset: 'public', grid: 'dk', zoom_end: 9 }]])
  ('jobToFormValues: grid or zoom no longer valid %j', (over) =>
    expect(jobToFormValues(job(over), caps)).toMatchObject({ ok: true, gridGone: true, values: { grid: undefined, zoom: undefined } }));
```

- [ ] **Step 3: Run** `npx vitest run src/features/tileseeder` — expected: FAIL, module not found.
- [ ] **Step 4: Implement `repeatJob.ts`** per the Interfaces block; move `SCHEMA_TILESET`/`toTilesetId` from the page and import them there.
- [ ] **Step 5: Run** `npm test && npm run typecheck` — expected: all pass.
- [ ] **Step 6: Commit** `git commit -m "feat(tileseeder): helpers for repeating a seed job"` (the two new files and the page).

### Task 2: Buttons on the page

**Files:**
- Modify: `src/features/tileseeder/TileSeederPage.tsx`
- Modify: `src/i18n/locales/en.json`, `src/i18n/locales/da.json` (group `tileseeder`)

**Interfaces — Consumes:** everything Task 1 produces.

- [ ] **Step 1: Add the texts** (same keys in both files)

| key | en | da |
|---|---|---|
| `repeat` | Run again | Gentag |
| `repeatConfirm` | Run this seed job again? | Kør dette seed job igen? |
| `repeatSummary` | {{tileset}}, grid {{grid}}, zoom {{from}}–{{to}}, extent: {{extent}} | {{tileset}}, grid {{grid}}, zoom {{from}}–{{to}}, extent: {{extent}} |
| `copyToForm` | Copy to form | Kopier til formular |
| `copiedToForm` | Form filled in from {{name}}. Nothing is queued yet. | Formularen er udfyldt fra {{name}}. Intet er sat i kø endnu. |
| `tilesetGone` | The tileset {{tileset}} no longer exists, so the job cannot be copied. | Tilesettet {{tileset}} findes ikke længere, så jobbet kan ikke kopieres. |
| `gridGone` | Grid {{grid}} or the zoom range is no longer valid for this tileset. Check grid and zoom. | Grid {{grid}} eller zoom-intervallet er ikke længere gyldigt for dette tileset. Tjek grid og zoom. |

`extent` in `repeatSummary` is the job's `extent_layer`, or the existing `tileseeder.wholeGrid`.

- [ ] **Step 2: Make the two reset effects conditional** (`TileSeederPage.tsx:119-124`)

Tileset effect: keep the current grid when the tileset declares it; otherwise set the single grid or `undefined` as today. Grid effect: keep the current zoom when both ends lie within `minZoom..maxZoom`; otherwise set the default as today. (Side effect: switching between tilesets that share a grid keeps grid and zoom.)

- [ ] **Step 3: `handleRepeat(job)`** — `postSeedJob(jobToInput(job))`; success: `message.success(t('tileseeder.seedJobQueued'))` and invalidate `['seed-jobs']`; failure: `message.error(errorText(e))`. Track the repeating uuid in state so the button shows `loading`.

- [ ] **Step 4: `handleCopy(job)`** — `jobToFormValues(job, caps.data)`. `ok: false` → `message.warning(tilesetGone)`, nothing else. Otherwise: add `kind` to `tileKinds` if missing, `form.setFieldsValue(values)`, `setSubmitError(null)`, `setDetailUuid(null)`, scroll the "New seed job" card into view (ref + `scrollIntoView({ behavior: 'smooth', block: 'start' })`), then `message.warning(gridGone)` when `gridGone`, else `message.info(copiedToForm)`.

- [ ] **Step 5: `repeatButtons(job)`** — returns `null` unless `canRepeat(job)`. Two small icon buttons with `Tooltip`: `RedoOutlined` inside a `Popconfirm` (`title` = `repeatConfirm`, `description` = `repeatSummary`, `okText` = `repeat`, `onConfirm` = `handleRepeat`), and `CopyOutlined` (`onClick` = `handleCopy`, `disabled` when `!caps.data`). Render it after `stopButton(j)` in the table's Actions column (widen the column to 230) and in the drawer's `extra` next to `stopButton(detail)`.

- [ ] **Step 6: Run** `npm test && npm run typecheck && npm run build` — expected: all pass.

- [ ] **Step 7: Browser check** against the dev backend (`npx vite --force`, port 4000, backend `http://localhost:8080`), Danish and English browser language:
  - Run a finished job again → a new row with identical tileset, grid, zoom, extent, name.
  - Copy a job whose tileset is already selected in the form with another zoom → form shows the job's grid and zoom (Review Focus 1).
  - With only "Raster" ticked, copy an MVT job → MVT gets ticked and the layer stays selected (Review Focus 2).
  - Copy a job with extent layer, then one without → extent fields empty (Review Focus 3).
  - Change zoom after copying and queue → new job has the changed zoom.
  - Pending/running rows show neither button; both buttons also work from the detail drawer.
  If a case cannot be produced with the data at hand, report it as not verified.

- [ ] **Step 8: Commit** `git commit -m "feat(tileseeder): run a seed job again or copy it to the form"`.
