import { useQuery } from '@tanstack/react-query';
import { getAdminClient } from '../../baas/adminClient';
import { parseSymbols, type MapSymbol } from './symbols';

const NONE: MapSymbol[] = [];

/**
 * The symbols the server's mapfile defines. Empty while loading, and on a server
 * that does not list them (it answers with an error), so callers fall back to a
 * plain text box.
 */
export function useMapSymbols(): MapSymbol[] {
  const { data } = useQuery({
    queryKey: ['map-symbols'],
    queryFn: async () => {
      try {
        return parseSymbols(await getAdminClient().http.request({ path: 'api/v4/symbols', method: 'GET' }));
      } catch {
        return NONE;
      }
    },
    // The list only changes with a server upgrade.
    staleTime: Infinity,
    retry: false,
  });
  return data ?? NONE;
}
