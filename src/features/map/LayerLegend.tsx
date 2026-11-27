import { useQuery } from '@tanstack/react-query';
import { Typography } from 'antd';
import { Legends } from '@mapcentia/gc2-sdk';
import type { Legend } from '@mapcentia/gc2-sdk';
import { getAdminClient } from '../../baas/adminClient';
import { legendRows } from './legend';
import type { GeoTable } from './mapStore';

const NONE: Legend[] = [];

/**
 * The legend of one layer, under it in the layer tree. Shows nothing while
 * loading, for a layer without named classes, and on a server without the
 * legend endpoint.
 */
export default function LayerLegend({
  database,
  layer,
  refresh,
}: {
  database: string;
  layer: GeoTable;
  /** Changes when the layer's style has been saved, so the legend is read again. */
  refresh: number;
}) {
  const layerId = [layer.schema, layer.table].join('.');
  const { data } = useQuery({
    queryKey: ['legend', database, layerId, refresh],
    queryFn: async () => {
      try {
        return await new Legends(getAdminClient().http).getLegend(database, layerId);
      } catch {
        return NONE;
      }
    },
    enabled: !!database,
    staleTime: 30_000,
    retry: false,
  });
  const rows = legendRows(data, layerId);
  if (rows.length === 0) return null;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2, maxHeight: 180, overflowY: 'auto', paddingLeft: 4 }}>
      {rows.map((row) => (
        <div key={row.key} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 16 }}>
          {row.image ? (
            <img src={row.image} alt="" style={{ flex: 'none', maxWidth: '100%' }} />
          ) : (
            <span style={{ flex: 'none', width: 18 }} />
          )}
          {row.name && (
            <Typography.Text ellipsis title={row.name} style={{ fontSize: 12 }}>
              {row.name}
            </Typography.Text>
          )}
        </div>
      ))}
    </div>
  );
}
