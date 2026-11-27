// The workflow log (GET /api/v4/workflow-log): every logged step of every
// workflow table the caller may see, and which of them the caller can move on.
import type { WorkflowLogEntry } from '@mapcentia/gc2-sdk';

export type { WorkflowLogEntry };

/** The entries in a response body; anything that is not a list gives none. */
export function parseLog(body: unknown): WorkflowLogEntry[] {
  if (!Array.isArray(body)) return [];
  return body.filter(
    (e): e is WorkflowLogEntry => e !== null && typeof e === 'object' && typeof (e as WorkflowLogEntry).id === 'number',
  );
}

/** The status a role sets when it approves; 0 for no role. The database owner counts as publisher. */
export function roleLevel(role: string | undefined): number {
  return role === 'publisher' ? 3 : role === 'reviewer' ? 2 : role === 'author' ? 1 : 0;
}

/**
 * The ids of the entries whose feature the caller can still move on: the newest
 * entry of each feature, when its status is below the caller's level on that
 * table and the feature was not deleted. `levelOf` gives the caller's level per table.
 */
export function approvableIds(
  entries: WorkflowLogEntry[],
  levelOf: (schema: string, table: string) => number,
): Set<number> {
  const newest = new Map<string, WorkflowLogEntry>();
  for (const e of entries) {
    const feature = JSON.stringify([e.schema, e.table, e.version_gid]);
    const seen = newest.get(feature);
    if (!seen || e.id > seen.id) newest.set(feature, e);
  }
  const ids = new Set<number>();
  for (const e of entries) {
    const feature = JSON.stringify([e.schema, e.table, e.version_gid]);
    if (newest.get(feature) === e && e.operation !== 'delete' && e.status < levelOf(e.schema, e.table)) ids.add(e.id);
  }
  return ids;
}

/** Who has signed the feature after this step, in workflow order. */
export function signatures(entry: WorkflowLogEntry): [role: string, user: string][] {
  return (['author', 'reviewer', 'publisher'] as const)
    .map((role): [string, string | null] => [role, entry[role]])
    .filter((s): s is [string, string] => !!s[1]);
}
