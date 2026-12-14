import { useCallback, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { MetaValues } from '@mapcentia/gc2-sdk';
import { getAdminClient } from '../baas/adminClient';
import { queryClient } from '../data/queryClient';

export interface ValueOption {
  value: string;
}

const KEY = ['meta-values'];

/**
 * A list of values as the options of an AutoComplete or a Select, sorted as a reader
 * expects: the server sorts by character code, which puts "Zoner" before "anlæg".
 */
export function toOptions(values: string[] | undefined): ValueOption[] {
  return [...(values ?? [])]
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
    .map((value) => ({ value }));
}

/**
 * The groups and tags in use. A failure is passed on, so it is not kept as an answer and
 * the next mount or focus asks again; the hook gives no suggestions meanwhile.
 */
export async function readMetaValues(read: () => Promise<MetaValues>): Promise<MetaValues> {
  const values = await read();
  return {
    groups: Array.isArray(values?.groups) ? values.groups : [],
    tags: Array.isArray(values?.tags) ? values.tags : [],
  };
}

/**
 * The groups and tags already set on relations in any schema of the database, as
 * suggestions for the group and tags inputs. Call `refresh` after saving metadata.
 * They are only suggestions: if they cannot be read (an older server has no such
 * endpoint) both lists are empty and the inputs take free text as before.
 */
export function useMetaValues() {
  const { data } = useQuery({
    queryKey: KEY,
    queryFn: () => readMetaValues(() => getAdminClient().provisioning.metadata.getMetaValues()),
    retry: false,
    staleTime: 60_000,
  });
  const groups = useMemo(() => toOptions(data?.groups), [data?.groups]);
  const tags = useMemo(() => toOptions(data?.tags), [data?.tags]);
  const refresh = useCallback(() => { void queryClient.invalidateQueries({ queryKey: KEY }); }, []);
  return { groups, tags, refresh };
}

/** Case-insensitive "contains", for the suggestions of a group input. */
export function matchesOption(input: string, option?: ValueOption): boolean {
  return !!option && option.value.toLowerCase().includes(input.toLowerCase());
}
