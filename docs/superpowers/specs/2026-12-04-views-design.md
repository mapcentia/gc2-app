# Views and materialized view refreshes — Design

Date: 2026-12-04
Status: Approved by the user and built.

## Goal

The v4 API can create views and materialized views, replace a plain view's SELECT, and
refresh a materialized view as a background job. Bring this into the app, where views
are listed today but can be neither created nor refreshed.

## Decided with the user

- **Create view** from a schema's table list: name, a SELECT, and a tick for
  materialized. A faulty SELECT shows PostgreSQL's own message.
- **Definition** on the view's page: editable for a plain view, shown only for a
  materialized view, whose definition cannot be replaced.
- **Refresh** on a materialized view, with the choice "concurrently". A new
  materialized view is empty, so the page says it has not been refreshed yet.
- **Refresh jobs** are listed on the view's own page (that view's jobs only), with
  status, stop and run again, modelled on Search jobs.
- Database owner only; hidden on servers without the routes.

## Approaches

- **Jobs on the view's page** — chosen by the user: next to the view they belong to.
- **One list for the whole database under Tools** — overview across views, but an extra
  page.

## Contract (backend)

- `GET/POST /api/v4/schemas/{schema}/views[/{view}]`, `PATCH .../views/{view}` with
  `{ definition }` (303; a materialized view answers 409).
- `POST/GET /api/v4/views/refreshes`, `GET/DELETE /api/v4/views/refreshes/{uuid}`.
- Drop, rename, columns and privileges stay on the table routes.
- The SDK has no methods for these yet; the app calls the paths directly from
  `src/features/tables/views.ts`.

## Builder's calls

- The page gets a "View" tab; after creating a view the app opens that tab.
- Feature detection is the read itself: the "New view" button shows when the schema's
  view list answers, the tab when the single view answers. 403 and 404 both hide them.
- "concurrently" is locked until the view holds data, since the server fails the job
  otherwise. Whether the view has a unique index is not checked; the job's error says so.
- When a refresh succeeds, a message says so and the page reads the view again.
- Pure logic and the calls in `views.ts` with unit tests; `ViewManager.tsx` and
  `CreateViewDrawer.tsx` for the screens.

## Verification

- `npm test`, `npm run typecheck`, `npm run build`.
- In the browser on throwaway views in `claude_probe`: create (also with a faulty
  SELECT), replace a plain view's definition (also a refused change), queue a refresh,
  stop a queued refresh.
