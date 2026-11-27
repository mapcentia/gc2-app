import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isCentiaApiError } from '@mapcentia/gc2-sdk';
import type { Layer } from '@mapcentia/gc2-sdk';
import { getAdminClient } from '../../baas/adminClient';
import type { GeoTable } from './mapStore';
import { qmlPatch, withoutQml } from './layerQml';

export function layerKeyOf(gt: GeoTable): string {
  return `${gt.schema}.${gt.table}.${gt.geomColumn}`;
}

export function useLayer(key: string | null) {
  return useQuery<Layer>({
    queryKey: ['layer', key],
    enabled: !!key,
    staleTime: 30_000,
    queryFn: async () => {
      try {
        return await getAdminClient().provisioning.layers.getLayer(key!);
      } catch (e) {
        if (isCentiaApiError(e) && e.status === 404) {
          return { name: key!, properties: {}, classes: [] };
        }
        throw e;
      }
    },
  });
}

export function useSaveLayer() {
  const queryClient = useQueryClient();
  return useMutation({
    /**
     * Saves properties and classes, then the QGIS style if it changed: postLayer
     * does not take qml / use_qml, patchLayer does. `saved` is the layer as last read.
     */
    mutationFn: async ({ layer, saved }: { layer: Layer; saved: Layer }) => {
      const layers = getAdminClient().provisioning.layers;
      await layers.postLayer(withoutQml(layer));
      const patch = qmlPatch(saved, layer);
      // The SDK types the body as a whole Layer; a patch carries only the changed fields.
      if (patch) await layers.patchLayer(layer.name!, patch as Layer);
    },
    // Also after a failure: the first of the two requests may have gone through.
    onSettled: (_res, _err, { layer }) => {
      queryClient.invalidateQueries({ queryKey: ['layer', layer.name] });
      queryClient.invalidateQueries({ queryKey: ['legend'] });
    },
  });
}
