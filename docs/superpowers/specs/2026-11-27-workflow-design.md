# Versioning and workflow — Design

Date: 2026-11-27
Status: Approved by the user and built, in two parts.

## Goal

SDK 0.3.10 and the v4 API have versioning and workflow: a table can be versioned, a
versioned table can have workflow, sub-users get a workflow role per table, and edits
then move through drafted → reviewed → published. Bring this into the app.

## Part 1: the Workflow tab on the table page (built)

Decided with the user:

- Two switches, **Versioning** and **Workflow**, for the database owner only; others see
  them locked.
- Workflow can only be switched on when versioning is on. Switching versioning off asks
  for confirmation, because all ended versions are deleted.
- **Roles:** one row per sub-user with none / author / reviewer / publisher.

Builder's calls:

- Versioning cannot be switched off while workflow is on; the switch says "turn workflow
  off first".
- The tab is shown for tables only (not views) and only when the server sends
  `versioning`, so an older server shows no tab.
- The role list is shown when workflow is on. A sub-user may not list the users, so
  they see only the users that have a role.
- Role names are shown as the server gives them.
- Pure logic in `src/features/tables/workflowRoles.ts` with unit tests; the tab in
  `WorkflowManager.tsx`.

## Part 2: the Workflow page (built)

The user wants one combined list across tables, showing the content of the workflow log;
touching an entry sends its feature on. The backend session has built
`GET /api/v4/workflow-log` for it (bare array, newest first, every logged step with
schema and table; `schema`, `limit`, `offset` query parameters; the owner gets all, a
sub-user the tables where they have a role, no role gives an empty array).

As built:

- A menu item "Workflow" under Tools, shown to all users.
- A table of the log: time, table, feature, operation, status, who, signatures. Filter
  on schema; 100 entries at a time with "load more".
- An approve button only on the latest entry of a feature the caller can still move on
  (status below the caller's level on that table, not a delete). It calls the existing
  per-table approval; the new step appears at the top. A refusal shows the server's
  message.
- Read with the SDK's `Workflow.getWorkflowLog` (SDK 0.3.11).

## Not in scope

- Viewing a feature's earlier versions or the map at a date: the API has nothing for it.

## Verification

- `npm test`, `npm run typecheck`, `npm run build`.
- Part 1 in the browser on a throwaway table: versioning on, workflow on, a role set and
  read back from the server, workflow off, versioning off with confirmation.
- Part 2 in the browser: the log's entries are listed, with an approve button on drafted
  entries and none on published ones.
