import { getAdminClient } from '../../baas/adminClient';

/** A view of a schema, as `/api/v4/schemas/{schema}/views` gives it. */
export interface ViewInfo {
  name: string;
  /** The view's SELECT. */
  definition: string;
  materialized: boolean;
  /** Null for a plain view; false for a materialized view that has not been refreshed yet. */
  populated: boolean | null;
}

export type RefreshStatus = 'pending' | 'running' | 'succeeded' | 'failed' | 'cancelled';

/** A queued refresh of a materialized view. */
export interface RefreshJob {
  uuid: string;
  schema: string;
  view: string;
  concurrently: boolean;
  status: RefreshStatus;
  /** Running, but silent for 5 minutes. */
  stale: boolean;
  error: string | null;
  username: string | null;
  created: string;
  started: string | null;
  finished: string | null;
  cancel_requested: string | null;
}

export const isActive = (job: Pick<RefreshJob, 'status'>) => job.status === 'pending' || job.status === 'running';

/** Jobs that were queued or running in `before` and have succeeded in `now`. */
export function justSucceeded(before: RefreshJob[] | undefined, now: RefreshJob[] | undefined): RefreshJob[] {
  const wasActive = new Set((before ?? []).filter(isActive).map((j) => j.uuid));
  return (now ?? []).filter((j) => j.status === 'succeeded' && wasActive.has(j.uuid));
}

/**
 * Whether the server has the view routes for this caller: an older server
 * answers 404, and anyone but the database owner gets 403.
 */
export function viewsAvailable(error: unknown): boolean {
  const status = (error as { status?: unknown } | null)?.status;
  return status !== 404 && status !== 403;
}

/** A materialized view holds no rows, and cannot be read, until its first refresh has succeeded. */
export const needsFirstRefresh = (view: ViewInfo | undefined) => view?.materialized === true && view.populated === false;

/** Concurrent refresh needs data in the view already; the server fails the job otherwise. */
export const canRefreshConcurrently = (view: ViewInfo | undefined) => view?.materialized === true && view.populated === true;

const enc = encodeURIComponent;
const viewsPath = (schema: string) => `api/v4/schemas/${enc(schema)}/views`;
const REFRESHES = 'api/v4/views/refreshes';
const http = () => getAdminClient().http;

export const viewsKey = (schema: string | undefined) => ['views', schema] as const;
export const viewKey = (schema: string | undefined, view: string | undefined) => ['view', schema, view] as const;
export const refreshesKey = (schema: string | undefined, view: string | undefined) => ['view-refreshes', schema, view] as const;

export function getViews(schema: string): Promise<ViewInfo[]> {
  return http().request({ path: viewsPath(schema), method: 'GET' });
}

export function getView(schema: string, view: string): Promise<ViewInfo> {
  return http().request({ path: `${viewsPath(schema)}/${enc(view)}`, method: 'GET' });
}

export async function createView(schema: string, body: { name: string; definition: string; materialized: boolean }): Promise<void> {
  await http().request({ path: viewsPath(schema), method: 'POST', body, expectedStatus: 201 });
}

/** Replaces a plain view's SELECT; a materialized view is refused by the server. */
export async function replaceViewDefinition(schema: string, view: string, definition: string): Promise<void> {
  await http().request({ path: `${viewsPath(schema)}/${enc(view)}`, method: 'PATCH', body: { definition }, expectedStatus: 303 });
}

export function getRefreshes(schema: string, view: string): Promise<RefreshJob[]> {
  return http().request({ path: REFRESHES, method: 'GET', query: { schema, view } });
}

export function queueRefresh(schema: string, view: string, concurrently: boolean): Promise<RefreshJob> {
  return http().request({ path: REFRESHES, method: 'POST', body: { schema, view, concurrently }, expectedStatus: 202 });
}

/** Resolves to true when a running refresh is being stopped (202), false when the job was cancelled outright (204). */
export async function cancelRefresh(uuid: string): Promise<boolean> {
  const res = await http().request<unknown>({ path: `${REFRESHES}/${enc(uuid)}`, method: 'DELETE', expectedStatus: [202, 204] });
  return !!res;
}
