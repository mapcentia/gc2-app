// Versioning and workflow of one table, as the table page's Workflow tab shows them.
import type { WorkflowRole, WorkflowRoleName } from '@mapcentia/gc2-sdk';

export const WORKFLOW_ROLES: WorkflowRoleName[] = ['none', 'author', 'reviewer', 'publisher'];

/**
 * One row per sub-user, by name: their role, or "none". A role held by someone
 * who is not in the user list is still shown. `subusers` is null when the list
 * could not be read (a sub-user may not read it); then only the roles are shown.
 */
export function roleRows(subusers: string[] | null, roles: WorkflowRole[]): WorkflowRole[] {
  const byUser = new Map<string, WorkflowRoleName>();
  for (const name of subusers ?? []) byUser.set(name, 'none');
  for (const r of roles) byUser.set(r.subuser, r.role);
  return [...byUser]
    .map(([subuser, role]) => ({ subuser, role }))
    .sort((a, b) => a.subuser.localeCompare(b.subuser));
}

/**
 * Whether the table is versioned and has workflow, or null when that cannot be
 * set here: the server does not have it (it sends no `versioning`), or the
 * relation is a view.
 */
export function tableWorkflowState(
  table: Record<string, unknown> | undefined,
): { versioning: boolean; workflow: boolean } | null {
  if (!table || table._type !== 'TABLE' || typeof table.versioning !== 'boolean') return null;
  return { versioning: table.versioning, workflow: table.workflow === true };
}
