import type { SearchJob } from '@mapcentia/gc2-sdk';

export const SEARCH_JOBS_KEY = ['search-jobs'] as const;

export const isActive = (job: SearchJob) => job.status === 'pending' || job.status === 'running';

/** A job that has ended, however it ended, can be queued again. */
export const canRepeat = (job: SearchJob) => !isActive(job);

/** The relation's queued or running job; the server allows one at a time. */
export function activeJobFor(
  jobs: SearchJob[] | undefined,
  schema: string | null | undefined,
  table: string | null | undefined,
): SearchJob | undefined {
  if (!schema || !table) return undefined;
  return (jobs ?? []).find((j) => j.schema === schema && j.table === table && isActive(j));
}

/** Whether the job has a failure text or rejected documents to unfold. */
export const hasDetails = (job: SearchJob) => !!job.error || job.errors_in.length > 0;

/** Jobs that were queued or running in `before` and have succeeded in `now`. */
export function justSucceeded(before: SearchJob[] | undefined, now: SearchJob[] | undefined): SearchJob[] {
  const wasActive = new Set((before ?? []).filter(isActive).map((j) => j.uuid));
  return (now ?? []).filter((j) => j.status === 'succeeded' && wasActive.has(j.uuid));
}

/** An older server answers the job list with 404; any other failure is a failure. */
export function serverHasJobs(error: unknown): boolean {
  return (error as { status?: unknown } | null)?.status !== 404;
}
