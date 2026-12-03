# Search jobs — Design

Date: 2026-12-03
Status: Approved by the user and built.

## Goal

The Search API has queued index builds (`/api/v4/search/jobs`, SDK 0.3.14:
`postSearchJob`, `getSearchJobs`, `getSearchJob`, `deleteSearchJob`). A build no longer
has to finish inside one request: it shows progress, can be stopped, and the existing
index answers searches meanwhile. Bring this to the Search page.

## Decided with the user

- Every build goes through a job: "Build index", the build button in the "no index"
  message, and "Save and rebuild" in the mapping drawer.
- A "Search jobs" list on the Search page, modelled on Seed jobs under Tile Seeder:
  status, table, indexed rows, user, created, finished. It polls while a job is queued
  or running. Stop on queued and running jobs; run again on ended ones. A failure text
  and rejected documents unfold on the row.
- Owner only, as the other build controls.
- A server without the job routes (404 on the list) shows no list and builds as before.

## Approaches

- **Always a job** — chosen: one way to build, and the synchronous build is refused
  anyway while a job is active.
- **Job only for large relations** — rejected: the app cannot tell size cheaply, and two
  ways to build is harder to explain.

## Builder's calls

- The build button spins and "Drop index" is locked while the chosen relation has a
  queued or running job (the server allows one per relation).
- When a job succeeds, a message says so; results on screen for that relation are cleared,
  as they came from the replaced index.
- Several relations in one request is not built: the page has no multi-select.
- No status filter on the list; ten rows per page.
- Pure logic in `src/features/search/searchJobs.ts` with unit tests; the list and the
  hook in `SearchJobs.tsx`.

## Verification

- `npm test`, `npm run typecheck`, `npm run build`.
- In the browser against the dev backend: run again on an ended job, progress while it
  runs, stop of a running job, a build from the button to success with the message, and
  "Save and rebuild" in the mapping drawer queueing a job.
- Not tried: a failed job with rejected documents, and a server without the routes.
