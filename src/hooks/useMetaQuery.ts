import { useQuery } from '@tanstack/react-query';
import { getMeta } from '../baas/client';
import { queryClient } from '../data/queryClient';

/** The HTTP status of a failed request, if the error carries one. */
function statusOf(error: unknown): number | undefined {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === 'number' ? status : undefined;
}

/**
 * Whether to ask again after a failure. A 4xx answer is the server's final word (the
 * metadata of the schema cannot be read, e.g. it points at a relation that is gone), so
 * asking again only keeps the reader waiting. Anything else gets the usual three retries.
 */
export function retryMeta(failureCount: number, error: Error): boolean {
  const status = statusOf(error);
  if (status !== undefined && status >= 400 && status < 500) return false;
  return failureCount < 3;
}

export function useMetaQuery(rel: string, enabled = true) {
  return useQuery({
    queryKey: ['metadata', rel],
    queryFn: () => getMeta().query(rel),
    enabled,
    staleTime: 30_000,
    retry: retryMeta,
  });
}

export function invalidateMeta(rel: string) {
  return queryClient.invalidateQueries({ queryKey: ['metadata', rel] });
}
